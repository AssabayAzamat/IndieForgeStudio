import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Full path a user takes on this OS: open the editor → new project from a template → "Download the game to my PC"
// → start the exported game and reach its title screen. Runs against a throw-away profile (INDIEFORGE_USER_DATA).

const ROOT = path.resolve(__dirname, '../..');
const tmp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `indieforge-${name}-`));

/** EDITOR_EXE=auto tests the packaged editor from release/ (what users install); otherwise the built sources. */
function packagedEditor(): string | null {
  if (!process.env.EDITOR_EXE) return null;
  if (process.env.EDITOR_EXE !== 'auto') return process.env.EDITOR_EXE;
  const rel = path.join(ROOT, 'release');
  for (const d of fs.readdirSync(rel)) {
    const dir = path.join(rel, d);
    if (!fs.statSync(dir).isDirectory()) continue;
    const found = gameExecutable(dir);
    if (found) return found;
  }
  throw new Error('EDITOR_EXE=auto but no packaged editor in release/');
}

async function launchEditor(userData: string) {
  const exe = packagedEditor();
  const linux = process.platform === 'linux' ? ['--no-sandbox'] : [];
  console.log('[editor]', exe || 'sources: ' + ROOT);
  const app = await electron.launch({
    ...(exe ? { executablePath: exe, args: linux } : { args: [ROOT, ...linux] }),
    env: { ...process.env, INDIEFORGE_USER_DATA: userData, INDIEFORGE_NO_OPEN: '1', VITE_DEV_SERVER_URL: '', ELECTRON_ENABLE_LOGGING: '1' },
    timeout: 90_000,
  });
  pipeOutput(app, 'editor');
  const win = await app.firstWindow({ timeout: 90_000 });
  await win.waitForSelector('nav button', { timeout: 60_000 });
  return { app, win };
}

function watchErrors(win: Page) {
  const errors: string[] = [];
  win.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  win.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return errors;
}

async function nav(win: Page, text: string) {
  await win.locator('nav button', { hasText: text }).first().click();
  await win.waitForTimeout(800);
}

/** The file a player double-clicks in the exported folder: <slug>.exe, <slug>.app or the Linux binary. */
function gameExecutable(gameDir: string): string | null {
  const names = fs.readdirSync(gameDir);
  if (process.platform === 'win32') {
    const exe = names.find((n) => n.toLowerCase().endsWith('.exe'));
    return exe ? path.join(gameDir, exe) : null;
  }
  if (process.platform === 'darwin') {
    const app = names.find((n) => n.endsWith('.app'));
    if (!app) return null;
    const macos = path.join(gameDir, app, 'Contents', 'MacOS');
    return path.join(macos, fs.readdirSync(macos)[0]);
  }
  const bin = names.find((n) => {
    const f = path.join(gameDir, n);
    return fs.statSync(f).isFile() && (fs.statSync(f).mode & 0o111) !== 0 && !n.includes('.') && !/^chrome[-_]/.test(n);
  });
  return bin ? path.join(gameDir, bin) : null;
}

/** Electron's own stdout/stderr go to the test log: the first thing to read when a launch hangs on CI. */
function pipeOutput(app: ElectronApplication, tag: string) {
  const proc = app.process();
  proc.stdout?.on('data', (d) => process.stdout.write(`[${tag}] ${d}`));
  proc.stderr?.on('data', (d) => process.stdout.write(`[${tag}:err] ${d}`));
}

/** Folder tree (3 levels) for failure reports. */
function listTree(dir: string, depth = 3, pre = ''): string {
  const NL = String.fromCharCode(10);
  if (!fs.existsSync(dir)) return pre + '(missing)' + NL;
  let out = '';
  for (const n of fs.readdirSync(dir)) {
    const f = path.join(dir, n);
    const isDir = fs.statSync(f).isDirectory();
    out += pre + n + (isDir ? '/' : '') + NL;
    if (isDir && depth > 1) out += listTree(f, depth - 1, pre + '  ');
  }
  return out;
}

const t0 = Date.now();
const step = (msg: string) => console.log(`[step ${Math.round((Date.now() - t0) / 1000)}s] ${msg}`);

let editor: ElectronApplication | undefined;
test.afterEach(async () => { await editor?.close().catch(() => {}); editor = undefined; });

for (const template of ['story', 'quest']) {
  test(`editor: "${template}" template → exported game starts`, async () => {
    const { app, win } = await launchEditor(tmp('ud'));
    editor = app;
    await win.evaluate(() => { localStorage.setItem('indieforge_ui_lang_v1', 'en'); location.reload(); });
    await win.waitForSelector('nav button', { timeout: 60_000 });
    const errors = watchErrors(win);
    await win.evaluate(() => { window.confirm = () => true; });

    step('editor ready');
    await win.locator('button[title="New Project"]').click();
    await win.locator(`[data-template=${template}]`).click();
    await win.waitForTimeout(1500);
    await nav(win, 'Plot');
    await nav(win, 'Scenes');

    // Answer the "choose a folder" dialog from the main process.
    const outDir = tmp('game');
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as any;
    }, outDir);
    step('project created');
    await nav(win, 'Release');
    await win.locator('[data-export-personal]').click();

    step('export clicked');
    // The game is ready once its app folder has main.js: <game>/resources/app on Windows / Linux,
    // <game>/<slug>.app/Contents/Resources/app on macOS.
    let appDir = '';
    let gameDir = '';
    const findApp = () => {
      for (const sub of fs.readdirSync(outDir)) {
        const dir = path.join(outDir, sub);
        const bundle = fs.readdirSync(dir).find((n) => n.endsWith('.app'));
        const candidate = bundle ? path.join(dir, bundle, 'Contents', 'Resources', 'app') : path.join(dir, 'resources', 'app');
        if (fs.existsSync(path.join(candidate, 'main.js')) && fs.existsSync(path.join(candidate, 'index.html'))) {
          appDir = candidate;
          gameDir = dir;
          return true;
        }
      }
      return false;
    };
    try {
      await expect.poll(findApp, { timeout: 180_000, intervals: [2000] }).toBe(true);
    } catch (e) {
      await test.info().attach('editor-after-export', { body: await win.screenshot(), contentType: 'image/png' });
      const NL = String.fromCharCode(10);
      const status = await win.evaluate(() => {
        const nl = String.fromCharCode(10);
        return document.body.innerText.split(nl).filter((l) => /saved|error|exe|failed|сохран|ошиб/i.test(l)).slice(-8).join(nl);
      });
      console.log('[export status]' + NL + status + NL + '[export folder]' + NL + listTree(outDir));
      throw e;
    }
    await win.waitForTimeout(3000); // let the copy settle
    expect(errors, 'editor console errors').toEqual([]);
    await app.close();
    editor = undefined;

    step('export finished: ' + appDir + '');
    // Start the exported game exactly as a player would (its own executable) and check its title screen.
    const exe = gameExecutable(gameDir);
    expect(exe, 'exported folder has a game executable: ' + fs.readdirSync(gameDir).join(', ')).toBeTruthy();
    console.log('[game]', exe);
    const game = await electron.launch({
      timeout: 90_000,
      executablePath: exe!,
      args: process.platform === 'linux' ? ['--no-sandbox'] : [],
      env: { ...process.env, INDIEFORGE_USER_DATA: tmp('game-ud') },
    });
    editor = game;
    pipeOutput(game, 'game');
    step('game launched');
    const gw = await game.firstWindow({ timeout: 90_000 });
    const gameErrors = watchErrors(gw);
    await gw.waitForSelector('[data-act=new_game], [data-act=start]', { timeout: 60_000 });
    await gw.locator('[data-act=new_game], [data-act=start]').first().click();
    await gw.waitForTimeout(1500);
    await expect(gw.locator('#stage')).toBeVisible();
    expect(gameErrors, 'game console errors').toEqual([]);
    step('game title reached');
  });
}

test('editor: "Test on my phone" serves the web game on the local network', async () => {
  const { app, win } = await launchEditor(tmp('ud'));
  editor = app;
  await win.evaluate(() => { localStorage.setItem('indieforge_ui_lang_v1', 'en'); location.reload(); });
  await win.waitForSelector('nav button', { timeout: 60_000 });
  const errors = watchErrors(win);
  await win.evaluate(() => { window.confirm = () => true; });
  await win.locator('button[title="New Project"]').click();
  await win.locator('[data-template=story]').click();
  await win.waitForTimeout(1500);
  await nav(win, 'Release');
  await win.locator('[data-phone-preview]').click();
  const url = (await win.locator('[data-phone-preview-url]').textContent({ timeout: 60_000 }))!.trim();
  expect(url).toMatch(/^http:\/\/[\d.]+:\d+\/$/);
  await expect(win.locator('[data-phone-preview-modal] .bg-white svg')).toBeVisible();
  // What the phone gets: the game page, its manifest and the offline worker. (127.0.0.1: CI machines may have no Wi-Fi route.)
  const local = url.replace(/\/\/[\d.]+:/, '//127.0.0.1:');
  const page = await fetch(local).then((r) => r.text());
  expect(page).toContain('id="stage"');
  expect(page).toContain('manifest.webmanifest');
  expect((await fetch(local + 'manifest.webmanifest')).status).toBe(200);
  expect((await fetch(local + 'sw.js')).status).toBe(200);
  expect((await fetch(local + '../../etc/passwd')).status).toBe(404);
  await win.locator('[data-phone-preview-stop]').click();
  await expect(win.locator('[data-phone-preview-modal]')).toBeHidden();
  await expect.poll(() => fetch(local).then(() => 'up', () => 'down'), { timeout: 10_000 }).toBe('down');
  expect(errors, 'editor console errors').toEqual([]);
});
