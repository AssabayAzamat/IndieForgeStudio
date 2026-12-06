import { app, BrowserWindow, ipcMain, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';

// Editor updates from GitHub Releases (publish config in electron-builder.json).
// One check at start (can be switched off); never in tests or unpacked dev runs.
//   Windows installer, Linux AppImage → download in the background, "Restart to update".
//   macOS (unsigned builds cannot self-update) and other builds → "New version: download" opens the releases page.

const RELEASES_URL = 'https://github.com/AssabayAzamat/IndieForgeStudio/releases';

interface UpdateSettings { auto: boolean }

function settingsFile() { return path.join(app.getPath('userData'), 'update-settings.json'); }
function readSettings(): UpdateSettings {
  try { return { auto: true, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { return { auto: true }; }
}
function writeSettings(s: UpdateSettings) {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(s)); } catch { /* read-only profile */ }
}

/** Can this build replace itself? (NSIS install on Windows, AppImage on Linux) */
function canSelfUpdate(): boolean {
  if (process.platform === 'win32') return fs.existsSync(path.join(path.dirname(process.execPath), 'Uninstall IndieForge Studio.exe'));
  if (process.platform === 'linux') return !!process.env.APPIMAGE;
  return false;
}

export function initUpdater(getWindow: () => BrowserWindow | null) {
  const send = (payload: Record<string, unknown>) => getWindow()?.webContents.send('update:event', payload);
  const enabled = app.isPackaged && !process.env.INDIEFORGE_NO_UPDATE && !process.env.INDIEFORGE_USER_DATA;
  // lazy: electron-updater is only loaded when an update check actually runs
  let updater: typeof import('electron-updater').autoUpdater | null = null;

  const check = async (manual: boolean) => {
    if (!enabled) { if (manual) send({ type: 'unavailable', reason: 'dev' }); return; }
    try {
      if (!updater) {
        updater = (await import('electron-updater')).autoUpdater;
        updater.autoDownload = canSelfUpdate();
        updater.autoInstallOnAppQuit = canSelfUpdate();
        updater.on('update-available', (i) => send({ type: 'available', version: i.version, auto: canSelfUpdate() }));
        updater.on('update-not-available', () => { if (manual) send({ type: 'none', version: app.getVersion() }); });
        updater.on('download-progress', (p) => send({ type: 'progress', percent: Math.round(p.percent) }));
        updater.on('update-downloaded', (i) => send({ type: 'ready', version: i.version }));
        updater.on('error', (e) => { if (manual) send({ type: 'error', message: String(e?.message || e) }); });
      }
      await updater.checkForUpdates();
    } catch (e) {
      if (manual) send({ type: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  ipcMain.handle('update:get-settings', () => ({ ...readSettings(), version: app.getVersion(), selfUpdate: canSelfUpdate(), enabled }));
  ipcMain.handle('update:set-auto', (_e, auto: boolean) => { writeSettings({ auto: !!auto }); return { ok: true }; });
  ipcMain.handle('update:check', () => { void check(true); return { ok: true }; });
  ipcMain.handle('update:install', () => { if (updater) setImmediate(() => updater!.quitAndInstall()); return { ok: true }; });
  ipcMain.handle('update:open-page', () => shell.openExternal(RELEASES_URL));

  if (enabled && readSettings().auto) setTimeout(() => void check(false), 8000);
}
