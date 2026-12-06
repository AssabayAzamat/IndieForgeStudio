import type { TranslationStrings } from '../i18n/translations';
import type { GameProject } from '../types/game';
import { buildStandaloneGameHtml } from './exportGameHtml';
import { buildZipArchive } from './zipBuilder';

function sanitizeId(raw: string | undefined, fallback: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  return digits.length > 0 ? digits : fallback;
}

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ә: 'a', ғ: 'g', қ: 'k', ң: 'n',
  ө: 'o', ұ: 'u', ү: 'u', һ: 'h',
};

/** ASCII file-system / Steam-safe name: "Тень маяка" → "ten-mayaka". */
export function getProjectSlug(title: string): string {
  return (
    (title || '')
      .toLowerCase()
      .split('')
      .map((ch) => (TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch))
      .join('')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'indieforge-game'
  );
}

/** File name that keeps the real (e.g. Cyrillic) title, minus characters Windows forbids. */
export function getProjectFileName(title: string): string {
  const clean = (title || '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  return clean.slice(0, 80) || 'my-indie-game';
}

/** Square 256×256 PNG icon from the game logo (contain-fit, transparent background). */
/** Fallback game icon when no logo is set: the title's first letter on a rounded gradient tile. */
export function makeLetterIconPng(title: string, accent = '#2ce8f5', size = 256): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const r = size * 0.2;
    g.beginPath();
    g.roundRect(size * 0.04, size * 0.04, size * 0.92, size * 0.92, r);
    const grad = g.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1b2236');
    grad.addColorStop(1, '#0b0e14');
    g.fillStyle = grad;
    g.fill();
    g.lineWidth = size * 0.035;
    g.strokeStyle = accent;
    g.stroke();
    const letter = (Array.from((title || '?').trim())[0] || '?').toUpperCase();
    g.fillStyle = accent;
    g.font = `900 ${Math.round(size * 0.56)}px "Segoe UI", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(letter, size / 2, size * 0.54);
    return c.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

export async function makeIconPng(dataUrl?: string, size = 256): Promise<string | undefined> {
  if (!dataUrl || typeof document === 'undefined') return undefined;
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const k = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    return c.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

export function generateDepotBuildVdf(project: GameProject): string {
  const depotId = sanitizeId(project.steamDepotId, '481');
  return `"DepotBuildConfig"
{
\t"DepotID" "${depotId}"
\t"ContentRoot" "..\\game\\"
\t"FileMapping"
\t{
\t\t"LocalPath" "*"
\t\t"DepotPath" "."
\t\t"recursive" "1"
\t}
\t"FileExclusion" "*.pdb"
\t"FileExclusion" "*.log"
}
`;
}

export function generateAppBuildVdf(project: GameProject): string {
  const appId = sanitizeId(project.steamAppId, '480');
  const depotId = sanitizeId(project.steamDepotId, '481');
  const desc = `${project.title || 'IndieForge Game'} v${project.buildVersion || '1.0.0'}`.replace(/"/g, "'");
  return `"AppBuild"
{
\t"AppID" "${appId}"
\t"Desc" "${desc}"
\t"BuildOutput" "..\\steam_output\\"
\t"ContentRoot" "..\\game\\"
\t"SetLive" ""
\t"Preview" "0"
\t"Local" ""
\t"Depots"
\t{
\t\t"${depotId}" "depot_build_${depotId}.vdf"
\t}
}
`;
}

function buildGameElectronPreloadJs(): string {
  return `const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('indieForgeRuntime', {
  isDesktopGame: true,
  saveToDisk: (json) => ipcRenderer.invoke('game:save-disk', json),
  saveToDiskSync: (json) => ipcRenderer.sendSync('game:save-disk-sync', json),
  loadFromDisk: () => ipcRenderer.invoke('game:load-disk'),
  setFullscreen: (on) => ipcRenderer.invoke('game:set-fullscreen', !!on),
  isFullscreen: () => ipcRenderer.invoke('game:is-fullscreen'),
  quit: () => ipcRenderer.invoke('game:quit'),
});
`;
}

function buildGameElectronMainJs(title: string): string {
  const safeTitle = JSON.stringify(title || 'IndieForge Game');
  return `const { app, BrowserWindow, ipcMain, session } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

// Low-RAM flags (2 GB minimum / 4 GB recommended)
// Linux: a copied game folder (or an AppImage) cannot have a root-owned setuid chrome-sandbox, and newer Ubuntu blocks
// the namespace sandbox too — Chromium would abort at start. The game only shows its own local page with no network.
if (process.platform === 'linux') {
  try {
    const sb = require('fs').statSync(require('path').join(require('path').dirname(process.execPath), 'chrome-sandbox'));
    if (!(sb.uid === 0 && (sb.mode & 0o4000))) app.commandLine.appendSwitch('no-sandbox');
  } catch { app.commandLine.appendSwitch('no-sandbox'); }
}
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');

let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

function prefsPath() {
  return path.join(app.getPath('userData'), 'display.json');
}
function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsPath(), 'utf8'));
  } catch {
    return {};
  }
}
function writePrefs(p) {
  try {
    fs.mkdirSync(path.dirname(prefsPath()), { recursive: true });
    fs.writeFileSync(prefsPath(), JSON.stringify(p));
  } catch {}
}

ipcMain.handle('game:set-fullscreen', (_ev, on) => {
  if (win) win.setFullScreen(!!on);
  writePrefs({ ...readPrefs(), fullscreen: !!on });
  return !!on;
});
ipcMain.handle('game:is-fullscreen', () => (win ? win.isFullScreen() : false));
ipcMain.handle('game:quit', () => app.quit());

function getSavePath() {
  return path.join(app.getPath('userData'), 'saves', 'savegame.json');
}

// Saves are written atomically (temp file + rename) and the previous file is kept as .bak,
// so a crash or power loss mid-write can never destroy the player's progress.
function writeSaveSync(json) {
  const filePath = getSavePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, String(json || ''), 'utf8');
  if (fs.existsSync(filePath)) { try { fs.copyFileSync(filePath, filePath + '.bak'); } catch {} }
  fs.renameSync(tmp, filePath);
}
ipcMain.handle('game:save-disk', async (_ev, json) => {
  try { writeSaveSync(json); return { ok: true }; } catch { return { ok: false }; }
});
ipcMain.on('game:save-disk-sync', (ev, json) => {
  try { writeSaveSync(json); ev.returnValue = true; } catch { ev.returnValue = false; }
});

ipcMain.handle('game:load-disk', async () => {
  for (const p of [getSavePath(), getSavePath() + '.bak']) {
    try {
      const raw = await fsp.readFile(p, 'utf8');
      JSON.parse(raw);
      return raw;
    } catch {}
  }
  return null;
});

function createWindow() {
  const pngIcon = path.join(__dirname, 'icon.png');
  const icoIcon = path.join(__dirname, 'icon.ico');
  const resolvedIcon = fs.existsSync(pngIcon) ? pngIcon : fs.existsSync(icoIcon) ? icoIcon : undefined;
  win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 540,
    title: ${safeTitle},
    icon: resolvedIcon,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    fullscreen: readPrefs().fullscreen !== false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => win && win.show());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('enter-full-screen', () => writePrefs({ ...readPrefs(), fullscreen: true }));
  win.on('leave-full-screen', () => writePrefs({ ...readPrefs(), fullscreen: false }));
  win.on('closed', () => {
    win = null;
  });
}

app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const allowed =
      details.url.startsWith('file://') ||
      details.url.startsWith('data:') ||
      details.url.startsWith('blob:');
    callback({ cancel: !allowed });
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`;
}

function buildSteamReadme(project: GameProject, slug: string): string {
  const appId = sanitizeId(project.steamAppId, '480');
  const depotId = sanitizeId(project.steamDepotId, '481');
  return `=== ${project.title || 'IndieForge Game'} — Steam-Ready Release Package ===

1. INCLUDED FILES
   - game/${slug}.exe       Standalone runnable desktop executable (when exported from desktop Studio)
   - game/resources/app/    Game bundle (index.html, main.js, preload.js, package.json, icon.ico)
   - steambuild/steam_appid.txt  Your AppID (${appId}). Developer-only file: copy it next to the exe
                                 ONLY for local testing with the Steam client; never upload it.
   - steambuild/app_build_${appId}.vdf
   - steambuild/depot_build_${depotId}.vdf

2. HOW TO LAUNCH LOCALLY & TEST BEFORE STEAM
   - Extract this archive and double-click game/${slug}.exe (Windows 10/11, 64-bit).
   - The game starts in fullscreen; F11 or Alt+Enter toggles windowed mode. Gamepads (XInput) are supported.
   - Saves persist to <userData>/saves/savegame.json (ready for Steam Auto-Cloud) + localStorage.

3. HOW TO PUSH TO STEAM
   Option A (Steamworks Direct Web Upload):
     - Zip the contents inside "game/" (or upload depot folder directly) in Steamworks -> SteamPipe -> Builds.
     - Set Launch Executable in Steamworks General Installation -> Launch Options to: ${slug}.exe
   Option B (SteamPipe CLI - steamcmd):
     - Extract this archive cleanly.
     - Run: steamcmd +login YOUR_STEAM_USER +run_app_build "..\\steambuild\\app_build_${appId}.vdf" +quit

4. REQUIRED STORE PAGE ITEMS
   - Header Capsule: 460x215 px | Main Capsule: 616x353 px | Small Capsule: 231x87 px
   - Screenshots: At least 5 x 1920x1080 px (16:9)
   - System requirements: Windows 10/11 64-bit | Min 2 GB RAM, ~300 MB disk | Rec 4 GB RAM
   - This package targets Windows only. Do not tick macOS / Linux / Steam Deck "Verified" on the store page
     unless you have built and tested those versions yourself.
   - Make sure the AppID above is YOUR app (480 is Valve's public test app "Spacewar").
`;
}

export function buildSteamExportPayload(project: GameProject, t: TranslationStrings) {
  const appId = sanitizeId(project.steamAppId, '480');
  const depotId = sanitizeId(project.steamDepotId, '481');
  const slug = getProjectSlug(project.title);
  const gameHtml = buildStandaloneGameHtml(project, t);

  const packageJson = JSON.stringify(
    {
      name: slug,
      productName: project.title || 'IndieForge Game',
      version: project.buildVersion || '1.0.0',
      description: project.subtitle || 'Built with IndieForge Studio',
      main: 'main.js',
      author: project.author || 'Indie Developer',
      private: true,
    },
    null,
    2,
  );

  return {
    slug,
    title: project.title || 'IndieForge Game',
    gameHtml,
    mainJs: buildGameElectronMainJs(project.title),
    preloadJs: buildGameElectronPreloadJs(),
    packageJson,
    steamAppId: appId,
    steamDepotId: depotId,
    customLogoDataUrl: project.uiSettings?.customLogoDataUrl,
    iconPngDataUrl: undefined as string | undefined,
    author: project.author || '',
    version: project.buildVersion || '1.0.0',
    appBuildVdf: generateAppBuildVdf(project),
    depotBuildVdf: generateDepotBuildVdf(project),
    readmeTxt: buildSteamReadme(project, slug),
    suggestedFileName: `${slug}-steam-app${appId}-v${project.buildVersion || '1.0.0'}.zip`,
  };
}

export function buildSteamZipPackage(
  project: GameProject,
  t: TranslationStrings,
): { bytes: Uint8Array; fileName: string } {
  const p = buildSteamExportPayload(project, t);
  const bytes = buildZipArchive([
    { path: 'game/index.html', content: p.gameHtml },
    { path: 'game/main.js', content: p.mainJs },
    { path: 'game/preload.js', content: p.preloadJs },
    { path: 'game/package.json', content: p.packageJson },
    { path: 'game/steam_appid.txt', content: `${p.steamAppId}\n` },
    { path: `steambuild/app_build_${p.steamAppId}.vdf`, content: p.appBuildVdf },
    { path: `steambuild/depot_build_${p.steamDepotId}.vdf`, content: p.depotBuildVdf },
    { path: 'README_STEAM_UPLOAD.txt', content: p.readmeTxt },
  ]);

  return {
    bytes,
    fileName: p.suggestedFileName,
  };
}
