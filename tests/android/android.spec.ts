import { _android, expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ANDROID_ICONS, buildAndroidPackage, inspectAndroidPackage } from '../../electron/android/packager';
import { newKeyFile } from '../../electron/android/keystore';
import { buildGame, currentKind, playToEnd } from '../e2e/helpers';

// The full Android path: template game → APK built by our packager (no Android SDK involved) → adb install →
// launch → attach to the app's WebView → play to an ending with on-screen controls → hardware back button pauses.

const ROOT = path.resolve(__dirname, '../..');
const SHELL = path.join(ROOT, 'shells', 'dist', 'android-shell.apk');

function adbPath(): string {
  const home = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
  const exe = path.join(home, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  return fs.existsSync(exe) ? exe : 'adb';
}
const ADB = adbPath();
const adb = (...args: string[]) => execFileSync(ADB, args, { encoding: 'utf8', timeout: 120_000 }).trim();

function deviceReady(): boolean {
  try { return adb('shell', 'getprop', 'sys.boot_completed') === '1'; } catch { return false; }
}

async function attach(pkg: string): Promise<{ page: Page; close: () => Promise<void> }> {
  // Playwright's Android support talks to the adb server and attaches to the app's WebView (test builds only).
  const [device] = await _android.devices();
  expect(device, 'an adb device').toBeTruthy();
  const webView = await device.webView({ pkg }, { timeout: 60_000 });
  const page = await webView.page();
  return { page, close: async () => { await device.close().catch(() => {}); } };
}

/** What the player sees (the WebView fills the screen; adb screencap is blank on headless emulators). */
async function screenshot(page: Page, file: string) {
  return page.screenshot({ path: file });
}

test.beforeAll(() => {
  test.skip(!fs.existsSync(SHELL), 'no shells/dist/android-shell.apk (node scripts/build-shells.mjs android)');
  test.skip(!deviceReady(), 'no booted Android device / emulator (adb)');
});

for (const template of ['story', 'quest']) {
  test(`android: "${template}" APK installs, starts full screen and plays to an ending`, async ({ page: host }, info) => {
    const html = await buildGame(host, template, 'en');
    const pkg = `com.indieforge_test.${template}_game`;
    const { key } = newKeyFile({ commonName: 'IndieForge CI' }, '');
    const apk = buildAndroidPackage({
      kind: 'apk', template: fs.readFileSync(SHELL), html, title: `Test ${template}`, packageId: pkg,
      versionCode: 3, versionName: '0.3.0', orientation: 'landscape', icons: {}, key, webDebugging: true,
    });
    expect(inspectAndroidPackage(apk)).toMatchObject({ packageId: pkg, label: `Test ${template}`, versionCode: 3 });
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'if-apk-')), `${template}.apk`);
    fs.writeFileSync(file, apk);

    try { adb('uninstall', pkg); } catch { /* not installed */ }
    expect(adb('install', '-r', file)).toContain('Success');
    // Android's one-time "Viewing full screen" hint takes focus (and the first back press) on a fresh install.
    adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
    adb('shell', 'am', 'start', '-W', '-n', `${pkg}/com.indieforge.shell.MainActivity`);
    const { page, close } = await attach(pkg);
    try {
      await page.waitForSelector('#stage', { timeout: 60_000 });
      const env = await page.evaluate(() => ({
        platform: document.documentElement.getAttribute('data-platform'),
        touch: document.documentElement.classList.contains('touch'),
        w: innerWidth, h: innerHeight,
        rotate: getComputedStyle(document.getElementById('rotate')!).display,
      }));
      expect(env.platform, 'game knows it runs inside the app').toBe('app');
      expect(env.touch).toBe(true);
      expect(env.w, 'locked to landscape').toBeGreaterThan(env.h);
      expect(env.rotate, 'no "turn your phone" screen in a landscape-locked app').toBe('none');
      await info.attach('title', { body: await screenshot(page, info.outputPath('title.png')), contentType: 'image/png' });

      if (template === 'story') {
        // hardware back button: in the middle of the story it opens the pause menu (and closes it), the app stays open
        await page.locator('[data-act=new_game], [data-act=start]').first().click();
        await page.waitForTimeout(1200);
        expect(await currentKind(page)).not.toBe('title');
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
        await expect.poll(() => page.evaluate(() => (0, eval)('state').paused)).toBe(true);
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
        await expect.poll(() => page.evaluate(() => (0, eval)('state').paused)).toBe(false);
        expect(adb('shell', 'pidof', pkg), 'app still running after back').toBeTruthy();
        await page.reload();
        await page.waitForSelector('#stage');
      }

      await page.locator('[data-act=new_game], [data-act=start]').first().click();
      await page.waitForTimeout(1500);
      await info.attach('in-game', { body: await screenshot(page, info.outputPath('in-game.png')), contentType: 'image/png' });
      await page.reload();
      await page.waitForSelector('#stage');
      const steps = await playToEnd(page, 'click-pad');
      await info.attach('ending', { body: await screenshot(page, info.outputPath('end.png')), contentType: 'image/png' });
      expect(steps.at(-1), 'reached an ending; steps: ' + steps.join(' → ')).toBe('end');

    } finally {
      await close();
      try { adb('uninstall', pkg); } catch {}
    }
  });
}

test('android: launcher icons and name come from the project', async ({ page: host }) => {
  // icons: every launcher file is replaced with a PNG of the right size
  const icons = await host.evaluate((list) => {
    const out: Record<string, string> = {};
    for (const i of list) {
      const c = document.createElement('canvas');
      c.width = c.height = i.size;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ff004d';
      g.fillRect(0, 0, i.size, i.size);
      out[i.path] = c.toDataURL('image/png').split(',')[1];
    }
    return out;
  }, ANDROID_ICONS);
  const { key } = newKeyFile({ commonName: 'IndieForge CI' }, '');
  const apk = buildAndroidPackage({
    kind: 'apk', template: fs.readFileSync(SHELL), html: '<!doctype html><title>x</title><div id="stage"></div>', title: 'Иконка', packageId: 'com.indieforge_test.icon',
    versionCode: 1, versionName: '1.0', orientation: 'any', icons: Object.fromEntries(Object.entries(icons).map(([k, v]) => [k, Buffer.from(v, 'base64')])), key,
  });
  const info = inspectAndroidPackage(apk);
  expect(info).toMatchObject({ label: 'Иконка', orientation: -1 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'if-apk-')), 'icon.apk');
  fs.writeFileSync(file, apk);
  try { adb('uninstall', 'com.indieforge_test.icon'); } catch {}
  expect(adb('install', '-r', file)).toContain('Success');
  const dump = adb('shell', 'dumpsys', 'package', 'com.indieforge_test.icon');
  expect(dump).toContain('versionCode=1');
  adb('uninstall', 'com.indieforge_test.icon');
});
