import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  exportLocalLauncherToDir,
  exportSteamZipWithRuntime,
  type SteamExportPayload,
} from './steamPackageBuilder';
import { startPhonePreview, stopPhonePreview, type PreviewFile } from './phonePreview';
import { buildAndroidPackage } from './android/packager';
import { newKeyFile, readKeyFile, testKey, unlockKey } from './android/keystore';
import { initUpdater } from './updater';
import { initLicense } from './license';
import { buildIosProject } from './ios/packager';
import { explainPlayError, parseServiceAccount, uploadToGooglePlay } from './publish/googlePlay';
import { GAME_TARGETS, buildGameZips, buildSteamMultiOs, hostTarget, type GameTarget, type SteamDepot } from './crossBuild';

let mainWindow: BrowserWindow | null = null;

// Automated tests run the editor against a throw-away profile so they never touch the user's projects.
if (process.env.INDIEFORGE_USER_DATA) app.setPath('userData', process.env.INDIEFORGE_USER_DATA);

// Linux AppImage / unpacked builds have no root-owned setuid chrome-sandbox (only the .deb install sets it up):
// without this Chromium aborts at start on Ubuntu 23.10+.
if (process.platform === 'linux') {
  try {
    const sb = fsSync.statSync(path.join(path.dirname(process.execPath), 'chrome-sandbox'));
    if (!(sb.uid === 0 && (sb.mode & 0o4000))) app.commandLine.appendSwitch('no-sandbox');
  } catch {
    app.commandLine.appendSwitch('no-sandbox');
  }
}

// Enforce strict local/on-premise execution & low-RAM tuning (2 GB min / 4 GB rec)
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');

// ── Diagnostics (closed beta): error log + bug reports ──
function getLogDir(): string {
  return path.join(app.getPath('userData'), 'logs');
}
function appendLog(kind: string, message: string): void {
  try {
    const dir = getLogDir();
    fsSync.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'indieforge.log');
    try {
      if (fsSync.statSync(file).size > 1024 * 1024) fsSync.renameSync(file, path.join(dir, 'indieforge.old.log'));
    } catch {
      /* no log yet */
    }
    fsSync.appendFileSync(file, `[${new Date().toISOString()}] [${kind}] ${message}\n`, 'utf-8');
  } catch {
    /* logging must never crash the app */
  }
}
function readLogTail(maxLines = 300): string {
  try {
    const txt = fsSync.readFileSync(path.join(getLogDir(), 'indieforge.log'), 'utf-8');
    return txt.split('\n').slice(-maxLines).join('\n');
  } catch {
    return '(log is empty)';
  }
}
process.on('uncaughtException', (err) => appendLog('main-crash', err?.stack || String(err)));
process.on('unhandledRejection', (err) => appendLog('main-rejection', err instanceof Error ? err.stack || err.message : String(err)));

function getWorkspaceDir(): string {
  return path.join(app.getPath('userData'), 'onpremise-workspace');
}

function getWorkspaceAutosavePath(): string {
  return path.join(getWorkspaceDir(), 'current-project.indieforge.json');
}

async function fileExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function createWindow(): Promise<void> {
  const iconCandidate = path.join(__dirname, '../build/icon.png');
  const hasIcon = await fileExists(iconCandidate);
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#0b0e14',
    title: 'IndieForge Studio (On-Premise)',
    icon: hasIcon ? iconCandidate : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const builtHtml = path.join(__dirname, '../dist/index.html');
  const explicitDevUrl = process.env.VITE_DEV_SERVER_URL;

  if (!app.isPackaged && explicitDevUrl) {
    await mainWindow.loadURL(explicitDevUrl).catch(() => mainWindow?.loadFile(builtHtml));
  } else if (await fileExists(builtHtml)) {
    // Load directly from local disk without requiring any local HTTP server
    await mainWindow.loadFile(builtHtml);
  } else {
    await mainWindow.loadURL('http://localhost:5173').catch(() => mainWindow?.loadFile(builtHtml));
  }

  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 3) appendLog('renderer-console', `${message} (${path.basename(sourceId || '')}:${line})`);
  });
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    appendLog('renderer-gone', JSON.stringify(details));
    if (details.reason === 'clean-exit') return;
    const win = mainWindow;
    if (!win) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'error',
      title: 'IndieForge Studio',
      message: 'Редактор неожиданно остановился. / The editor stopped unexpectedly.',
      detail: 'Проект автосохранён. Перезапустить окно? / Your project was autosaved. Reload the window?',
      buttons: ['Перезапустить / Reload', 'Закрыть / Close'],
    });
    if (choice === 0) win.reload();
    else win.close();
  });
  mainWindow.webContents.on('unresponsive', () => appendLog('renderer-unresponsive', 'window not responding'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('child-process-gone', (_e, details) => appendLog('child-gone', JSON.stringify(details)));
appendLog('start', `IndieForge Studio ${app.getVersion()} • ${process.platform} ${os.release()} • Electron ${process.versions.electron}`);

ipcMain.on('diag:log', (_e, payload: { kind?: string; message?: string }) => {
  appendLog(String(payload?.kind || 'renderer'), String(payload?.message || '').slice(0, 8000));
});
ipcMain.handle('diag:open-logs', async () => {
  const dir = getLogDir();
  await fs.mkdir(dir, { recursive: true });
  if (!process.env.INDIEFORGE_NO_OPEN) await shell.openPath(dir);
  return { ok: true, filePath: dir };
});
ipcMain.handle('diag:save-report', async (_e, payload: { text: string; projectJson?: string; suggestedName?: string }) => {
  const result = await dialog.showSaveDialog({
    title: 'Сохранить отчёт об ошибке / Save bug report',
    defaultPath: path.join(app.getPath('desktop'), `${payload.suggestedName || 'indieforge-bug-report'}.txt`),
    filters: [{ name: 'Text', extensions: ['txt'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false };
  const specs = `App: IndieForge Studio ${app.getVersion()}\nOS: ${process.platform} ${os.release()} (${os.arch()})\nCPU: ${os.cpus()[0]?.model || '?'} x${os.cpus().length}\nRAM: ${Math.round(os.totalmem() / 1048576)} MB\nElectron: ${process.versions.electron}\n`;
  const body = `${payload.text}\n\n===== SYSTEM =====\n${specs}\n===== LOG (last lines) =====\n${readLogTail()}\n`;
  await fs.writeFile(result.filePath, body, 'utf-8');
  let projectPath: string | undefined;
  if (payload.projectJson) {
    projectPath = result.filePath.replace(/\.txt$/i, '') + '.indieforge.json';
    await fs.writeFile(projectPath, payload.projectJson, 'utf-8');
  }
  appendLog('bug-report', `saved ${result.filePath}`);
  return { ok: true, filePath: result.filePath, projectPath };
});
// Synchronous final autosave when the window closes (async IPC may not finish in time).
ipcMain.on('workspace:save-autosave-sync', (e, json: string) => {
  try {
    fsSync.mkdirSync(getWorkspaceDir(), { recursive: true });
    fsSync.writeFileSync(getWorkspaceAutosavePath(), String(json || ''), 'utf-8');
    e.returnValue = true;
  } catch {
    e.returnValue = false;
  }
});

ipcMain.handle('project:save-file', async (_event, payload: { json: string; suggestedName?: string; currentPath?: string | null }) => {
  try {
    let targetPath = payload.currentPath || null;
    if (!targetPath) {
      const result = await dialog.showSaveDialog({
        title: 'Save IndieForge Project',
        defaultPath: `${payload.suggestedName || 'my-indie-game'}.indieforge.json`,
        filters: [{ name: 'IndieForge Project', extensions: ['indieforge.json', 'json'] }],
      });
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true };
      }
      targetPath = result.filePath;
    }

    await fs.writeFile(targetPath, payload.json, 'utf-8');
    return { ok: true, filePath: targetPath };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to save project' };
  }
});

ipcMain.handle('project:open-file', async () => {
  try {
    const result = await dialog.showOpenDialog({
      title: 'Open IndieForge Project',
      properties: ['openFile'],
      filters: [{ name: 'IndieForge Project', extensions: ['json'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const filePath = result.filePaths[0];
    const json = await fs.readFile(filePath, 'utf-8');
    return { ok: true, filePath, json };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to open project' };
  }
});

ipcMain.handle('project:export-html', async (_event, payload: { html: string; suggestedName?: string }) => {
  try {
    const result = await dialog.showSaveDialog({
      title: 'Export Playable HTML5 Game',
      defaultPath: `${payload.suggestedName || 'indie-game'}-playable.html`,
      filters: [{ name: 'HTML5 Playable Game', extensions: ['html'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    await fs.writeFile(result.filePath, payload.html, 'utf-8');
    return { ok: true, filePath: result.filePath };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to export game' };
  }
});

ipcMain.handle('project:export-zip', async (_event, payload: { bytes: Uint8Array; suggestedName?: string; fileName?: string; title?: string }) => {
  try {
    const result = await dialog.showSaveDialog({
      title: payload.title || 'Export Steam-Ready Package (.zip)',
      defaultPath: payload.fileName || `${payload.suggestedName || 'steam-game'}-steam-build.zip`,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    await fs.writeFile(result.filePath, Buffer.from(payload.bytes));
    return { ok: true, filePath: result.filePath };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to export Steam archive' };
  }
});

// "Test on my phone": the web build served over Wi-Fi (see phonePreview.ts).
ipcMain.handle('preview:start', async (_event, payload: { files: PreviewFile[] }) => startPhonePreview(payload.files || []));
ipcMain.handle('preview:stop', async () => stopPhonePreview());

// ── Android: APK / AAB from the prebuilt shell (electron/android) ──
/** shells/dist in the repo, resources/shells in the installed editor */
function shellFile(name: string): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'shells', name) : path.join(app.getAppPath(), 'shells', 'dist', name);
}

const keyInfo = (p: string, f: { sha256: string; subject: { commonName: string }; encrypted: boolean }) =>
  ({ ok: true, path: p, sha256: f.sha256, commonName: f.subject.commonName, encrypted: f.encrypted });

ipcMain.handle('android:create-key', async (_e, p: { commonName: string; organization?: string; password: string; suggestedName?: string }) => {
  try {
    const res = await dialog.showSaveDialog({
      title: 'Save the signing key',
      defaultPath: `${p.suggestedName || 'game'}-upload-key.ifkey`,
      filters: [{ name: 'IndieForge signing key', extensions: ['ifkey'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    const { file } = newKeyFile({ commonName: p.commonName || 'Game developer', organization: p.organization || undefined }, p.password || '');
    await fs.writeFile(res.filePath, JSON.stringify(file, null, 2));
    return keyInfo(res.filePath, file);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('android:pick-key', async () => {
  const res = await dialog.showOpenDialog({ title: 'Choose the signing key', properties: ['openFile'], filters: [{ name: 'IndieForge signing key', extensions: ['ifkey'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  try { return keyInfo(res.filePaths[0], await readKeyFile(res.filePaths[0])); } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('android:key-info', async (_e, p: { path: string }) => {
  try { return keyInfo(p.path, await readKeyFile(p.path)); } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('android:export-certificate', async (_e, p: { path: string }) => {
  try {
    const file = await readKeyFile(p.path);
    const res = await dialog.showSaveDialog({ title: 'Upload certificate (PEM)', defaultPath: path.basename(p.path).replace(/\.ifkey$/, '') + '-certificate.pem', filters: [{ name: 'PEM', extensions: ['pem'] }] });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    await fs.writeFile(res.filePath, file.certificate);
    return { ok: true, filePath: res.filePath };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

interface AndroidBuildRequest {
  kind: 'apk' | 'aab';
  html: string;
  title: string;
  slug: string;
  packageId: string;
  versionCode: number;
  versionName: string;
  orientation: 'landscape' | 'any';
  icons: Record<string, Uint8Array>;
  /** test build: per-install test key, served to the phone over Wi-Fi */
  test?: boolean;
  keyPath?: string;
  password?: string;
  installPage?: string;
  /** upload the AAB to Google Play instead of saving it */
  upload?: { serviceAccountPath: string; track: 'internal' | 'alpha' | 'beta' | 'production'; status: 'draft' | 'completed'; releaseNotes?: string; language?: string };
}

ipcMain.handle('publish:pick-service-account', async () => {
  const res = await dialog.showOpenDialog({ title: 'Google Play service account key (JSON)', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  return serviceAccountInfo(res.filePaths[0]);
});
ipcMain.handle('publish:service-account-info', (_e, p: string) => serviceAccountInfo(p));

async function serviceAccountInfo(p: string) {
  try {
    const sa = parseServiceAccount(await fs.readFile(p, 'utf8'));
    return { ok: true, path: p, email: sa.client_email };
  } catch (e) {
    return { ok: false, error: explainPlayError(e instanceof Error ? e.message : String(e)) };
  }
}

ipcMain.handle('android:build', async (event, p: AndroidBuildRequest) => {
  try {
    const template = await fs.readFile(shellFile(p.kind === 'aab' ? 'android-shell.aab' : 'android-shell.apk'));
    let key;
    if (p.test) {
      const dir = path.join(app.getPath('userData'), 'keys');
      await fs.mkdir(dir, { recursive: true });
      key = await testKey(path.join(dir, 'test-key.ifkey'));
    } else {
      if (!p.keyPath) return { ok: false, error: 'NO_KEY' };
      key = unlockKey(await readKeyFile(p.keyPath), p.password || '');
    }
    const icons: Record<string, Buffer> = {};
    for (const [k, v] of Object.entries(p.icons || {})) icons[k] = Buffer.from(v);
    const bytes = buildAndroidPackage({
      kind: p.kind, template, html: p.html, title: p.title, packageId: p.packageId,
      versionCode: p.versionCode, versionName: p.versionName, orientation: p.orientation, icons, key,
    });
    if (p.upload && p.kind === 'aab') {
      const sa = parseServiceAccount(await fs.readFile(p.upload.serviceAccountPath, 'utf8'));
      try {
        const r = await uploadToGooglePlay({
          serviceAccount: sa, packageName: p.packageId, aab: bytes, track: p.upload.track, status: p.upload.status,
          releaseName: `${p.versionName} (${p.versionCode})`,
          releaseNotes: p.upload.releaseNotes ? [{ language: p.upload.language || 'en-US', text: p.upload.releaseNotes.slice(0, 500) }] : undefined,
          apiBase: process.env.INDIEFORGE_PLAY_API, uploadBase: process.env.INDIEFORGE_PLAY_UPLOAD,
          onStep: (step, info) => event.sender.send('publish:progress', { step, info }),
        });
        return { ok: true, uploaded: { versionCode: r.versionCode, track: p.upload.track }, bytes: bytes.length };
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return { ok: false, error: 'PLAY:' + explainPlayError(message), detail: message };
      }
    }
    if (p.test) {
      const apkName = `${p.slug}.apk`;
      const res = await startPhonePreview([
        { path: 'index.html', content: (p.installPage || '').replace(/\{apk\}/g, apkName), type: 'text/html; charset=utf-8' },
        { path: apkName, content: bytes, type: 'application/vnd.android.package-archive' },
      ]);
      return { ...res, bytes: bytes.length };
    }
    const ext = p.kind;
    const res = await dialog.showSaveDialog({
      title: p.kind === 'aab' ? 'Save for Google Play (.aab)' : 'Save Android app (.apk)',
      defaultPath: `${p.slug}-${p.versionName || '1.0'}.${ext}`,
      filters: [{ name: p.kind === 'aab' ? 'Android App Bundle' : 'Android app', extensions: [ext] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    await fs.writeFile(res.filePath, bytes);
    return { ok: true, filePath: res.filePath, bytes: bytes.length };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// ── iOS: Xcode project + cloud build workflow (TestFlight) ──
interface IosBuildRequest {
  html: string;
  title: string;
  slug: string;
  bundleId: string;
  version: string;
  build: number;
  orientation: 'landscape' | 'any';
  icon?: Uint8Array;
}

ipcMain.handle('ios:build', async (_e, p: IosBuildRequest) => {
  try {
    const template = await fs.readFile(shellFile('ios-template.zip'));
    const bytes = buildIosProject({
      template, html: p.html, title: p.title, slug: p.slug, bundleId: p.bundleId,
      version: p.version, build: p.build, orientation: p.orientation, icon: p.icon ? Buffer.from(p.icon) : undefined,
    });
    const res = await dialog.showSaveDialog({
      title: 'iOS project (Xcode + TestFlight workflow)',
      defaultPath: `${p.slug}-ios-${p.version}.zip`,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    await fs.writeFile(res.filePath, bytes);
    return { ok: true, filePath: res.filePath, bytes: bytes.length };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

// ── Games for other operating systems (official Electron runtime per OS, downloaded once) ──
ipcMain.handle('game:targets', () => ({ host: hostTarget(), targets: GAME_TARGETS }));

ipcMain.handle('game:export-targets', async (event, p: { targets: GameTarget[]; payload: SteamExportPayload }) => {
  try {
    const res = await dialog.showOpenDialog({ title: 'Folder for the game zips', properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    const built = await buildGameZips(res.filePaths[0], p.targets.filter((t) => GAME_TARGETS.includes(t)), p.payload, (pr) => event.sender.send('game:export-progress', pr));
    return { ok: true, files: built };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('game:export-steam-multi', async (event, p: { appId: string; depots: SteamDepot[]; payload: SteamExportPayload }) => {
  try {
    const res = await dialog.showSaveDialog({
      title: 'Steam package (all platforms)',
      defaultPath: `${p.payload.slug}-steam-all-platforms.zip`,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    const bytes = await buildSteamMultiOs(res.filePath, p.appId, p.depots, p.payload, (pr) => event.sender.send('game:export-progress', pr));
    return { ok: true, filePath: res.filePath, bytes };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
});

ipcMain.handle('project:export-steam-package', async (_event, payload: SteamExportPayload) => {
  try {
    const result = await dialog.showSaveDialog({
      title: 'Export Steam-Ready Playable Release (.zip)',
      defaultPath: payload.suggestedFileName || `${payload.slug || 'steam-game'}-steam.zip`,
      filters: [{ name: 'Steam Depot ZIP Package', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    const buildRes = await exportSteamZipWithRuntime(result.filePath, payload);
    if (!buildRes.ok) {
      return { ok: false, error: buildRes.error || 'Failed to package Steam release' };
    }
    return {
      ok: true,
      filePath: result.filePath,
      bytesWritten: buildRes.bytesWritten,
      includesRuntime: buildRes.includesRuntime,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to build Steam release' };
  }
});

ipcMain.handle('project:export-local-launcher', async (_event, payload: SteamExportPayload) => {
  try {
    const result = await dialog.showOpenDialog({
      title: 'Choose Folder for Playable Game Launcher',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const buildRes = await exportLocalLauncherToDir(result.filePaths[0], payload);
    if (!buildRes.ok) {
      return { ok: false, error: buildRes.error || 'Failed to create local game launcher' };
    }
    if (!process.env.INDIEFORGE_NO_OPEN) await shell.openPath(buildRes.gameDir).catch(() => {});
    return {
      ok: true,
      filePath: buildRes.gameDir,
      includesRuntime: buildRes.includesRuntime,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to export local game' };
  }
});

ipcMain.handle('asset:pick-image', async () => {
  try {
    const result = await dialog.showOpenDialog({
      title: 'Import Character or Background Image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const filePath = result.filePaths[0];
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const buffer = await fs.readFile(filePath);
    const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
    return { ok: true, dataUrl, fileName: path.basename(filePath) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to read image' };
  }
});

ipcMain.handle('asset:pick-audio', async () => {
  try {
    const result = await dialog.showOpenDialog({
      title: 'Import Background Music Track',
      properties: ['openFile'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const filePath = result.filePaths[0];
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'mp3';
    const mime =
      ext === 'mp3' ? 'audio/mpeg' : ext === 'm4a' ? 'audio/mp4' : `audio/${ext}`;
    const buffer = await fs.readFile(filePath);
    const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
    return { ok: true, dataUrl, fileName: path.basename(filePath) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to read audio file' };
  }
});

ipcMain.handle('workspace:load-autosave', async () => {
  try {
    const filePath = getWorkspaceAutosavePath();
    const json = await fs.readFile(filePath, 'utf-8');
    return { ok: true, filePath, json };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('workspace:save-autosave', async (_event, payload: { json: string }) => {
  try {
    const dir = getWorkspaceDir();
    await fs.mkdir(dir, { recursive: true });
    const filePath = getWorkspaceAutosavePath();
    await fs.writeFile(filePath, payload.json, 'utf-8');
    return { ok: true, filePath, bytes: Buffer.byteLength(payload.json, 'utf-8') };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to autosave' };
  }
});

ipcMain.handle('workspace:open-folder', async () => {
  try {
    const dir = getWorkspaceDir();
    await fs.mkdir(dir, { recursive: true });
    if (!process.env.INDIEFORGE_NO_OPEN) await shell.openPath(dir);
    return { ok: true, filePath: dir };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Failed to open folder' };
  }
});

ipcMain.handle('system:get-specs', async () => {
  const cpus = os.cpus();
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  let workspaceBytes = 0;
  try {
    const stat = await fs.stat(getWorkspaceAutosavePath());
    workspaceBytes = stat.size;
  } catch {
    // Not created yet
  }
  return {
    platform: process.platform,
    arch: os.arch(),
    hostname: os.hostname(),
    cpuModel: cpus[0]?.model?.trim() || 'Local CPU',
    cpuCores: cpus.length || 4,
    totalRamMb,
    freeRamMb,
    electronVersion: process.versions.electron,
    dataDir: getWorkspaceDir(),
    workspaceBytes,
    offlineLocked: true,
  };
});

ipcMain.handle('steam:get-status', async () => {
  const appIdPath = path.join(app.getAppPath(), 'steam_appid.txt');
  let appId = '480';
  try {
    appId = (await fs.readFile(appIdPath, 'utf-8')).trim() || '480';
  } catch {
    // Fallback
  }

  return {
    platform: process.platform,
    electronVersion: process.versions.electron,
    appId,
    steamworksReady: false,
    mode: 'on-premise-offline',
    note: '100% On-Premise local runtime: zero remote servers, stores projects directly on your local disk.',
  };
});

app.whenReady().then(() => {
  // Block any unexpected external HTTP/WS network requests outside local dev HMR
  const allowDevOrigin = process.env.VITE_DEV_SERVER_URL || '';
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const u = details.url;
    if (
      u.startsWith('file://') ||
      u.startsWith('data:') ||
      u.startsWith('blob:') ||
      u.startsWith('devtools://') ||
      (allowDevOrigin && u.startsWith(allowDevOrigin))
    ) {
      callback({ cancel: false });
      return;
    }
    callback({ cancel: true });
  });

  createWindow();
  initUpdater(() => mainWindow);
  initLicense();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => { void stopPhonePreview(); });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
