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
  const app = await electron.launch({
    ...(exe ? { executablePath: exe, args: linux } : { args: [ROOT, ...linux] }),
    env: { ...process.env, INDIEFORGE_USER_DATA: userData, VITE_DEV_SERVER_URL: '' },
  });
  const win = await app.firstWindow();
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
    await nav(win, 'Release');
    await win.locator('[data-export-personal]').click();

    // The exported folder contains resources/app/main.js once the copy is finished.
    let appDir = '';
    await expect.poll(() => {
      const sub = fs.readdirSync(outDir).find((n) => fs.existsSync(path.join(outDir, n, 'resources', 'app', 'main.js')));
      appDir = sub ? path.join(outDir, sub, 'resources', 'app') : '';
      return !!appDir && !!fs.readdirSync(path.join(outDir, sub!)).length;
    }, { timeout: 180_000, intervals: [2000] }).toBe(true);
    await win.waitForTimeout(3000); // let the copy settle
    expect(errors, 'editor console errors').toEqual([]);
    await app.close();
    editor = undefined;

    // Start the exported game exactly as a player would (its own executable) and check its title screen.
    const gameDir = path.resolve(appDir, '..', '..');
    const exe = gameExecutable(gameDir);
    expect(exe, 'exported folder has a game executable: ' + fs.readdirSync(gameDir).join(', ')).toBeTruthy();
    const game = await electron.launch({
      executablePath: exe!,
      args: process.platform === 'linux' ? ['--no-sandbox'] : [],
      env: { ...process.env, INDIEFORGE_USER_DATA: tmp('game-ud') },
    });
    editor = game;
    const gw = await game.firstWindow();
    const gameErrors = watchErrors(gw);
    await gw.waitForSelector('[data-act=new_game], [data-act=start]', { timeout: 60_000 });
    await gw.locator('[data-act=new_game], [data-act=start]').first().click();
    await gw.waitForTimeout(1500);
    await expect(gw.locator('#stage')).toBeVisible();
    expect(gameErrors, 'game console errors').toEqual([]);
  });
}
