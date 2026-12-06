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
  // unpacked builds only (win-unpacked, mac*, linux-unpacked) — never the installer in beta-kit/
  for (const d of fs.readdirSync(rel).filter((n) => /unpacked|^mac/.test(n))) {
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

test('editor: Android — test APK by QR, signing key, APK and AAB for Google Play', async () => {
  const shell = path.join(ROOT, 'shells', 'dist', 'android-shell.apk');
  test.skip(!fs.existsSync(shell) && !process.env.EDITOR_EXE, 'no Android shell built');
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
  await win.locator('[data-android-package]').fill('com.citest.lighttower');

  // 1) "Install on my Android phone": a test APK served over Wi-Fi with an install page
  await win.locator('[data-android-test]').click();
  const url = (await win.locator('[data-phone-preview-url]').textContent({ timeout: 120_000 }))!.trim();
  const local = url.replace(/\/\/[\d.]+:/, '//127.0.0.1:');
  const page = await fetch(local).then((r) => r.text());
  const apkName = /href="([^"]+\.apk)"/.exec(page)![1];
  const apk = Buffer.from(await (await fetch(local + apkName)).arrayBuffer());
  expect(apk.subarray(0, 2).toString('latin1')).toBe('PK');
  await win.locator('[data-phone-preview-stop]').click();

  // 2) signing key (save dialog answered from the main process), then APK and AAB
  const out = tmp('android');
  await app.evaluate(({ dialog }, dir) => {
    let n = 0;
    dialog.showSaveDialog = (async (opts: { defaultPath?: string }) => ({ canceled: false, filePath: dir + '/' + (n++) + '-' + String(opts.defaultPath || 'file').split(/[\/]/).pop() })) as any;
  }, out);
  await win.locator('[data-android-create-key]').click();
  const form = win.locator('[data-android-key-form] input');
  await form.nth(0).fill('CI Tester');
  await form.nth(2).fill('secret123');
  await form.nth(3).fill('secret123');
  await win.locator('[data-android-key-form] button').first().click();
  await expect(win.locator('[data-android-key]')).toContainText('upload-key.ifkey');
  await win.locator('[data-android-apk]').click();
  await expect.poll(() => fs.readdirSync(out).filter((f) => f.endsWith('.apk')).length, { timeout: 120_000 }).toBe(1);
  await win.locator('[data-android-aab]').click();
  await expect.poll(() => fs.readdirSync(out).filter((f) => f.endsWith('.aab')).length, { timeout: 120_000 }).toBe(1);
  // after an AAB the versionCode moves on (Google Play needs a higher one for the next upload)
  await expect(win.locator('[data-android-version-code]')).toHaveValue('2');

  const { inspectAndroidPackage } = require(path.join(ROOT, 'dist-electron', 'android', 'packager.js'));
  for (const f of fs.readdirSync(out).filter((x) => /\.(apk|aab)$/.test(x))) {
    const info = inspectAndroidPackage(fs.readFileSync(path.join(out, f)));
    expect(info, f).toMatchObject({ packageId: 'com.citest.lighttower', versionCode: 1 });
    expect(info.label, f).toBeTruthy();
  }
  const testInfo = inspectAndroidPackage(apk);
  expect(testInfo.packageId).toBe('com.citest.lighttower');
  expect(errors, 'editor console errors').toEqual([]);
});

// Game for every OS from this OS. Downloads the official Electron engines (~100 MB each, cached in
// INDIEFORGE_RUNTIME_CACHE), so it runs only when INDIEFORGE_CROSS_OS=1 (CI sets it).
test('editor: game for Windows, macOS and Linux + Steam package with a depot per OS', async () => {
  test.skip(!process.env.INDIEFORGE_CROSS_OS, 'set INDIEFORGE_CROSS_OS=1 (downloads ~400 MB once)');
  test.setTimeout(30 * 60_000);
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
  const out = process.env.CROSS_OS_OUT || tmp('cross');
  fs.mkdirSync(out, { recursive: true });
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as any;
    dialog.showSaveDialog = (async (o: { defaultPath?: string }) => ({ canceled: false, filePath: dir + '/' + String(o.defaultPath).split(/[\/]/).pop() })) as any;
  }, out);
  for (const t of ['win32-x64', 'darwin-arm64', 'darwin-x64', 'linux-x64']) {
    const box = win.locator(`[data-target="${t}"]`);
    if (!(await box.isChecked())) await box.check();
  }
  await win.locator('[data-export-targets]').click();
  await expect(win.getByText('Games saved:')).toBeVisible({ timeout: 25 * 60_000 });
  expect(fs.readdirSync(out).filter((f) => f.endsWith('.zip')).length).toBe(4);
  await win.locator('[data-desktop-release] summary').click();
  await win.locator('[data-export-steam-multi]').click();
  await expect(win.getByText('Steam package for all OSes saved:')).toBeVisible({ timeout: 10 * 60_000 });

  const { readZipLazy } = require(path.join(ROOT, 'dist-electron', 'android', 'zip.js'));
  const list = (f: string) => readZipLazy(fs.readFileSync(path.join(out, f))) as { name: string; mode: number; isSymlink: boolean; read(): Buffer }[];
  const zips = fs.readdirSync(out).filter((f) => f.endsWith('.zip'));
  const find = (part: string) => zips.find((z) => z.includes(part))!;
  // Windows: <slug>.exe + game files
  const w = list(find('-windows'));
  const slug = find('-windows').replace(/-windows\.zip$/, '');
  expect(w.some((e) => e.name === `${slug}/${slug}.exe`)).toBe(true);
  expect(w.some((e) => e.name === `${slug}/resources/app/index.html`)).toBe(true);
  // Linux: executable bit kept
  const l = list(find('-linux'));
  const bin = l.find((e) => e.name === `${slug}/${slug}`)!;
  expect(bin.mode & 0o111).not.toBe(0);
  // macOS: renamed bundle, Info.plist with the game's name, framework symlinks preserved
  for (const arch of ['-macos-apple-silicon', '-macos-intel']) {
    const m = list(find(arch));
    const plist = m.find((e) => e.name === `${slug}/${slug}.app/Contents/Info.plist`)!.read().toString('utf8');
    expect(plist).toContain(`<string>${slug}</string>`);
    expect(m.some((e) => e.name === `${slug}/${slug}.app/Contents/MacOS/${slug}` && (e.mode & 0o111) !== 0)).toBe(true);
    expect(m.some((e) => e.isSymlink)).toBe(true);
    expect(m.some((e) => e.name === `${slug}/${slug}.app/Contents/Resources/app/index.html`)).toBe(true);
  }
  // Steam: one content folder + one depot script per OS
  const s = list(find('steam-all-platforms')).map((e) => e.name);
  for (const dir of ['windows', 'macos', 'macos-intel', 'linux']) expect(s.some((n) => n.startsWith(`content/${dir}/`)), dir).toBe(true);
  expect(s.filter((n) => /steambuild\/depot_build_\d+\.vdf$/.test(n)).length).toBe(4);
  expect(errors, 'editor console errors').toEqual([]);
});

test('editor: iOS — Xcode project with the TestFlight workflow', async () => {
  test.skip(!fs.existsSync(path.join(ROOT, 'shells', 'dist', 'ios-template.zip')) && !process.env.EDITOR_EXE, 'no iOS template');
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
  const out = tmp('ios');
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = (async (o: { defaultPath?: string }) => ({ canceled: false, filePath: dir + '/' + String(o.defaultPath).split(/[\/]/).pop() })) as any;
  }, out);
  await win.locator('[data-ios-bundle]').fill('com.citest.light-tower');
  await win.locator('[data-ios-export]').click();
  await expect.poll(() => fs.readdirSync(out).filter((f) => f.endsWith('.zip')).length, { timeout: 120_000 }).toBe(1);
  const zip = fs.readFileSync(path.join(out, fs.readdirSync(out)[0]));
  const { inspectIosProject } = require(path.join(ROOT, 'dist-electron', 'ios', 'packager.js'));
  const { readZip } = require(path.join(ROOT, 'dist-electron', 'android', 'zip.js'));
  expect(inspectIosProject(zip)).toMatchObject({ bundleId: 'com.citest.light-tower', build: '1' });
  const names = (readZip(zip) as { name: string }[]).map((e) => e.name);
  for (const f of ['.github/workflows/testflight.yml', 'codemagic.yaml', 'README.md', 'ios/capacitor-ios/Package.swift', 'ios/App/App/public/index.html']) {
    expect(names.some((n) => n.endsWith('/' + f)), f).toBe(true);
  }
  const icon = (readZip(zip) as { name: string; data: Buffer }[]).find((e) => e.name.endsWith('AppIcon-512@2x.png'))!.data;
  expect(icon.readUInt32BE(16), 'icon 1024 wide').toBe(1024);
  expect(icon[25], 'icon without alpha channel (App Store rule)').toBe(2);
  expect(errors, 'editor console errors').toEqual([]);
});

/** A stand-in for Google's OAuth + Android Publisher API: checks the JWT signature and records the calls. */
async function mockGooglePlay() {
  const http = require('node:http') as typeof import('node:http');
  const crypto = require('node:crypto') as typeof import('node:crypto');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls: { method: string; url: string; body: Buffer }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      calls.push({ method: req.method!, url: req.url!, body });
      const send = (code: number, o: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url === '/token') {
        const jwt = new URLSearchParams(body.toString()).get('assertion') || '';
        const [h, c, s] = jwt.split('.');
        const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url'));
        const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
        return ok && claims.scope.includes('androidpublisher') ? send(200, { access_token: 'tok', expires_in: 3600 }) : send(400, { error: 'invalid_grant' });
      }
      if (req.headers.authorization !== 'Bearer tok') return send(401, { error: { message: 'no auth' } });
      if (/\/edits$/.test(req.url!) && req.method === 'POST') return send(200, { id: 'edit1' });
      if (/\/bundles\?uploadType=media$/.test(req.url!)) return send(200, { versionCode: 1, sha256: 'x' });
      if (/\/tracks\/\w+$/.test(req.url!) && req.method === 'PUT') return send(200, JSON.parse(body.toString()));
      if (/:commit$/.test(req.url!)) return send(200, { id: 'edit1' });
      send(404, { error: { message: 'not found ' + req.url } });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const saFile = path.join(tmp('sa'), 'play-service-account.json');
  fs.writeFileSync(saFile, JSON.stringify({
    type: 'service_account', client_email: 'uploader@ci-test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: base + '/token',
  }));
  return { base, saFile, calls, close: () => server.close() };
}

test('editor: Google Play — build the AAB and upload it with a service account (mock API)', async () => {
  test.skip(!fs.existsSync(path.join(ROOT, 'shells', 'dist', 'android-shell.aab')) && !process.env.EDITOR_EXE, 'no Android shell built');
  const play = await mockGooglePlay();
  process.env.INDIEFORGE_PLAY_API = play.base;
  process.env.INDIEFORGE_PLAY_UPLOAD = play.base + '/upload';
  try {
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
    await win.locator('[data-android-package]').fill('com.citest.lighttower');
    const keys = tmp('keys');
    await app.evaluate(({ dialog }, a) => {
      dialog.showSaveDialog = (async (o: { defaultPath?: string }) => ({ canceled: false, filePath: a.dir + '/' + String(o.defaultPath).split(/[\/]/).pop() })) as any;
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [a.sa] })) as any;
    }, { dir: keys, sa: play.saFile });
    await win.locator('[data-android-create-key]').click();
    const form = win.locator('[data-android-key-form] input');
    await form.nth(0).fill('CI Tester');
    await form.nth(2).fill('secret123');
    await form.nth(3).fill('secret123');
    await win.locator('[data-android-key-form] button').first().click();
    await expect(win.locator('[data-android-key]')).toContainText('upload-key.ifkey');
    await win.locator('[data-play-pick]').click();
    await expect(win.locator('[data-play-account]')).toHaveText('uploader@ci-test.iam.gserviceaccount.com');
    await win.locator('[data-play-upload-go]').click();
    await expect(win.getByText('Uploaded to Google Play')).toBeVisible({ timeout: 120_000 });
    const urls = play.calls.map((c) => `${c.method} ${c.url.replace(/\?.*/, '')}`);
    expect(urls).toEqual([
      'POST /token',
      'POST /androidpublisher/v3/applications/com.citest.lighttower/edits',
      'POST /upload/androidpublisher/v3/applications/com.citest.lighttower/edits/edit1/bundles',
      'PUT /androidpublisher/v3/applications/com.citest.lighttower/edits/edit1/tracks/internal',
      'POST /androidpublisher/v3/applications/com.citest.lighttower/edits/edit1:commit',
    ]);
    const bundle = play.calls[2].body;
    const { inspectAndroidPackage } = require(path.join(ROOT, 'dist-electron', 'android', 'packager.js'));
    expect(inspectAndroidPackage(bundle)).toMatchObject({ packageId: 'com.citest.lighttower', versionCode: 1 });
    const release = JSON.parse(play.calls[3].body.toString()).releases[0];
    expect(release).toMatchObject({ status: 'draft', versionCodes: ['1'] });
    await expect(win.locator('[data-android-version-code]')).toHaveValue('2');
    expect(errors, 'editor console errors').toEqual([]);
  } finally {
    delete process.env.INDIEFORGE_PLAY_API;
    delete process.env.INDIEFORGE_PLAY_UPLOAD;
    play.close();
  }
});

test('editor: before publishing — store checks and the store kit', async () => {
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
  // a fresh template: the title and the missing texts are flagged
  await expect(win.locator('[data-check=title]')).toHaveAttribute('data-level', 'fail');
  await expect(win.locator('[data-check=email]')).toHaveAttribute('data-level', 'fail');
  await win.locator('[data-listing=email]').fill('studio@example.org');
  await win.locator('[data-listing=short]').fill('A short story about a light in an old tower.');
  await win.locator('[data-listing=full]').fill('Lorem ipsum story text. '.repeat(12));
  await expect(win.locator('[data-check=email]')).toHaveAttribute('data-level', 'ok');
  await expect(win.locator('[data-check=short]')).toHaveAttribute('data-level', 'ok');
  await expect(win.locator('[data-check=full]')).toHaveAttribute('data-level', 'ok');
  const out = tmp('kit');
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = (async (o: { defaultPath?: string }) => ({ canceled: false, filePath: dir + '/' + String(o.defaultPath).split(/[\/]/).pop() })) as any;
  }, out);
  await win.locator('[data-store-kit]').click();
  await expect.poll(() => fs.readdirSync(out).filter((f) => f.endsWith('.zip')).length, { timeout: 120_000 }).toBe(1);
  await win.waitForTimeout(500);
  const { readZip } = require(path.join(ROOT, 'dist-electron', 'android', 'zip.js'));
  const entries = readZip(fs.readFileSync(path.join(out, fs.readdirSync(out)[0]))) as { name: string; data: Buffer }[];
  const png = (n: string) => { const d = entries.find((e) => e.name === n)!.data; return [d.readUInt32BE(16), d.readUInt32BE(20)]; };
  expect(png('google-play/feature-graphic-1024x500.png')).toEqual([1024, 500]);
  expect(png('steam/header-capsule-920x430.png')).toEqual([920, 430]);
  expect(png('steam/library-hero-3840x1240.png')).toEqual([3840, 1240]);
  expect(png('app-store/icon-1024.png')).toEqual([1024, 1024]);
  expect(png('google-play/icon-512.png')).toEqual([512, 512]);
  const listing = entries.find((e) => e.name === 'store-listing.txt')!.data.toString();
  expect(listing).toContain('studio@example.org');
  expect(listing).toContain('[FIX] ');
  expect(entries.find((e) => e.name === 'privacy-policy.html')!.data.toString()).toContain('studio@example.org');
  expect(errors, 'editor console errors').toEqual([]);
});

test('editor: licence (Ed25519) — free version forces the splash, a valid licence removes it', async () => {
  const crypto = require('node:crypto') as typeof import('node:crypto');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const issue = (key: import('node:crypto').KeyObject, name: string) => {
    const head = 'IFL1.' + b64url(JSON.stringify({ v: 1, id: 'test-' + name, name, plan: 'pro', issued: '2026-12-06' }));
    return head + '.' + b64url(crypto.sign(null, Buffer.from(head), key));
  };
  process.env.INDIEFORGE_LICENSE_PUBKEY = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  try {
    const { app, win } = await launchEditor(tmp('ud'));
    editor = app;
    await win.evaluate(() => { localStorage.setItem('indieforge_ui_lang_v1', 'en'); location.reload(); });
    await win.waitForSelector('nav button', { timeout: 60_000 });
    const errors = watchErrors(win);
    await win.evaluate(() => { window.confirm = () => true; });
    await win.locator('button[title="New Project"]').click();
    await win.locator('[data-template=story]').click();
    await win.waitForTimeout(1500);
    const out = tmp('lic');
    await app.evaluate(({ dialog }, dir) => {
      let n = 0;
      dialog.showSaveDialog = (async (o: { defaultPath?: string }) => ({ canceled: false, filePath: dir + '/' + (n++) + '-' + String(o.defaultPath).split(/[\/]/).pop() })) as any;
    }, out);
    const { readZip } = require(path.join(ROOT, 'dist-electron', 'android', 'zip.js'));
    const exportWeb = async (n: number) => {
      await nav(win, 'Release');
      await win.locator('[data-export-web]').click();
      await expect.poll(() => fs.readdirSync(out).length, { timeout: 120_000 }).toBe(n);
      await win.waitForTimeout(500);
      const f = fs.readdirSync(out).sort()[n - 1];
      return (readZip(fs.readFileSync(path.join(out, f))) as { name: string; data: Buffer }[]).find((e) => e.name === 'index.html')!.data.toString();
    };
    // free: the splash is forced
    await win.locator('[data-about]').click();
    await expect(win.locator('[data-license]')).toHaveAttribute('data-license-mode', 'free');
    await win.mouse.click(5, 5); // close About (click outside the dialog)
    expect(await exportWeb(1)).toContain('"madeWith":true');
    // a licence signed with another key is refused
    await win.locator('[data-about]').click();
    const other = crypto.generateKeyPairSync('ed25519').privateKey;
    await win.locator('[data-license-input]').fill(issue(other, 'Mallory'));
    await win.locator('[data-license-activate]').click();
    await expect(win.getByText('signature mismatch')).toBeVisible();
    // a valid licence: pro, the splash becomes optional (off by default)
    await win.locator('[data-license-input]').fill(issue(privateKey, 'CI Studio'));
    await win.locator('[data-license-activate]').click();
    await expect(win.locator('[data-license]')).toHaveAttribute('data-license-mode', 'pro');
    await expect(win.locator('[data-license]')).toContainText('CI Studio');
    await win.mouse.click(5, 5);
    expect(await exportWeb(2)).toContain('"madeWith":false');
    expect(errors, 'editor console errors').toEqual([]);
  } finally {
    delete process.env.INDIEFORGE_LICENSE_PUBKEY;
  }
});

test('editor: asset pack (.ifpack) — import and save', async () => {
  const zlib = require('node:zlib') as typeof import('node:zlib');
  const { writeZip, readZip } = require(path.join(ROOT, 'dist-electron', 'android', 'zip.js'));
  const png = fs.readFileSync(path.join(ROOT, 'build', 'icon.png'));
  const pack = writeZip([
    { name: 'pack.json', method: 8, data: Buffer.from(JSON.stringify({ format: 'indieforge-pack', v: 1, name: 'Forest Pack', author: 'CI', license: 'CC0', items: [
      { file: 'assets/tree.png', name: 'Tree', kind: 'image' }, { file: 'assets/rock.png', name: 'Rock', kind: 'image' }] })) },
    { name: 'assets/tree.png', method: 8, data: png },
    { name: 'assets/rock.png', method: 0, data: png },
  ]);
  void zlib;
  const packFile = path.join(tmp('pack'), 'forest.ifpack');
  fs.writeFileSync(packFile, pack);
  const { app, win } = await launchEditor(tmp('ud'));
  editor = app;
  await win.evaluate(() => { localStorage.setItem('indieforge_ui_lang_v1', 'en'); location.reload(); });
  await win.waitForSelector('nav button', { timeout: 60_000 });
  const errors = watchErrors(win);
  await win.evaluate(() => { window.confirm = () => true; });
  await win.locator('button[title="New Project"]').click();
  await win.locator('[data-template=story]').click();
  await win.waitForTimeout(1500);
  await nav(win, 'Assets');
  await win.locator('[data-pack-file]').setInputFiles(packFile);
  await expect(win.getByText('Pack "Forest Pack": 2 added')).toBeVisible();
  const out = tmp('pack-out');
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = (async (o: { defaultPath?: string }) => ({ canceled: false, filePath: dir + '/' + String(o.defaultPath).split(/[\/]/).pop() })) as any;
  }, out);
  await win.locator('[data-pack-export]').click();
  await expect.poll(() => fs.readdirSync(out).length, { timeout: 60_000 }).toBe(1);
  await win.waitForTimeout(300);
  const entries = readZip(fs.readFileSync(path.join(out, fs.readdirSync(out)[0]))) as { name: string; data: Buffer }[];
  const manifest = JSON.parse(entries.find((e) => e.name === 'pack.json')!.data.toString());
  expect(manifest.items.map((i: { name: string }) => i.name)).toEqual(expect.arrayContaining(['Tree', 'Rock']));
  expect(entries.find((e) => e.name === manifest.items[0].file)!.data.equals(png)).toBe(true);
  expect(errors, 'editor console errors').toEqual([]);
});
