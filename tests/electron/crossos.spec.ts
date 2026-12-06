import { _electron as electron, expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Second half of the cross-OS check: a game zip built on ANOTHER OS (CI: on Linux) is unpacked here
// and started like a player would. CROSS_OS_ZIPS = folder with the zips from the "cross-os-export" job.

const dir = process.env.CROSS_OS_ZIPS;
const want = process.platform === 'win32' ? '-windows.zip' : process.platform === 'linux' ? '-linux.zip'
  : process.arch === 'arm64' ? '-macos-apple-silicon.zip' : '-macos-intel.zip';

test('game built on another OS starts here', async () => {
  test.skip(!dir, 'CROSS_OS_ZIPS not set');
  const zip = fs.readdirSync(dir!).find((f) => f.endsWith(want));
  expect(zip, `zip for this OS (${want}) in ${fs.readdirSync(dir!).join(', ')}`).toBeTruthy();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'crossos-'));
  // unpack with the OS's own tool, as a player would (ditto keeps macOS symlinks and permissions)
  if (process.platform === 'darwin') execFileSync('ditto', ['-x', '-k', path.join(dir!, zip!), out]);
  else if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-xf', path.join(dir!, zip!), '-C', out]);
  else execFileSync('unzip', ['-q', path.join(dir!, zip!), '-d', out]);
  const slug = zip!.replace(want, '');
  const gameDir = path.join(out, slug);
  const exe = process.platform === 'win32' ? path.join(gameDir, `${slug}.exe`)
    : process.platform === 'darwin' ? path.join(gameDir, `${slug}.app`, 'Contents', 'MacOS', slug)
    : path.join(gameDir, slug);
  expect(fs.existsSync(exe), exe).toBe(true);
  const game = await electron.launch({
    executablePath: exe,
    args: process.platform === 'linux' ? ['--no-sandbox'] : [],
    env: { ...process.env, INDIEFORGE_USER_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'crossos-ud-')) },
    timeout: 90_000,
  });
  try {
    const win = await game.firstWindow({ timeout: 90_000 });
    const errors: string[] = [];
    win.on('pageerror', (e) => errors.push(e.message));
    await win.waitForSelector('[data-act=new_game], [data-act=start]', { timeout: 60_000 });
    await win.screenshot({ path: test.info().outputPath('title.png') });
    await win.locator('[data-act=new_game], [data-act=start]').first().click();
    await expect(win.locator('#stage')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await game.close().catch(() => {});
  }
});
