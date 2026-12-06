import { app, session } from 'electron';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { readZipLazy } from './android/zip';
import {
  StreamingZipWriter,
  brandWindowsExeBuffer,
  decodePngDataUrl,
  resolveDefaultIconPath,
  type SteamExportPayload,
} from './steamPackageBuilder';

// "Game for any OS from any OS": the official Electron runtime for the target platform (same version as the editor)
// is downloaded once from GitHub, checked against Electron's SHASUMS256.txt, cached in userData/runtimes, and the game is
// assembled from it into a zip that keeps unix permissions and macOS symlinks.

export type GameTarget = 'win32-x64' | 'darwin-arm64' | 'darwin-x64' | 'linux-x64';
export const GAME_TARGETS: GameTarget[] = ['win32-x64', 'darwin-arm64', 'darwin-x64', 'linux-x64'];

export function hostTarget(): string {
  return `${process.platform}-${process.arch}`;
}

const ELECTRON_VERSION = process.versions.electron;
const RELEASE = `https://github.com/electron/electron/releases/download/v${ELECTRON_VERSION}`;

function runtimeDir() {
  // INDIEFORGE_RUNTIME_CACHE: shared cache for tests / CI (a fresh userData per test would re-download)
  return path.join(process.env.INDIEFORGE_RUNTIME_CACHE || path.join(app.getPath('userData'), 'runtimes'), ELECTRON_VERSION);
}

/** Separate session: the editor's default session blocks all network requests. */
function downloads() {
  return session.fromPartition('indieforge-runtime-downloads', { cache: false });
}

async function fetchText(url: string): Promise<string> {
  const res = await downloads().fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

export type Progress = (p: { target: GameTarget; stage: 'download' | 'build'; percent: number }) => void;

/** Path of the verified runtime zip for the target, downloading it if needed. */
export async function ensureRuntime(target: GameTarget, onProgress?: Progress): Promise<string> {
  const name = `electron-v${ELECTRON_VERSION}-${target}.zip`;
  const dir = runtimeDir();
  const file = path.join(dir, name);
  const okFile = file + '.sha256';
  if (fs.existsSync(file) && fs.existsSync(okFile)) return file;
  await fsp.mkdir(dir, { recursive: true });
  const sums = await fetchText(`${RELEASE}/SHASUMS256.txt`);
  const expected = new RegExp(`^([0-9a-f]{64}) [ *]${name.replace(/\./g, '\\.')}$`, 'm').exec(sums)?.[1];
  if (!expected) throw new Error(`no checksum for ${name}`);
  const res = await downloads().fetch(`${RELEASE}/${name}`);
  if (!res.ok || !res.body) throw new Error(`download failed: ${res.status}`);
  const total = Number(res.headers.get('content-length') || 0);
  const hash = createHash('sha256');
  const tmp = file + '.part';
  const out = fs.createWriteStream(tmp);
  let got = 0;
  let last = -1;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = Buffer.from(value);
    hash.update(chunk);
    got += chunk.length;
    if (!out.write(chunk)) await new Promise<void>((r) => out.once('drain', () => r()));
    const pct = total ? Math.floor((got / total) * 100) : 0;
    if (pct !== last) { last = pct; onProgress?.({ target, stage: 'download', percent: pct }); }
  }
  await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
  const actual = hash.digest('hex');
  if (actual !== expected) {
    await fsp.rm(tmp, { force: true });
    throw new Error(`checksum mismatch for ${name}`);
  }
  await fsp.rename(tmp, file);
  await fsp.writeFile(okFile, actual);
  return file;
}

// ── macOS bits ──────────────────────────────────────────────────────────────────────────────────────
/** .icns with PNG entries (ic07 128, ic08 256, ic09 512): accepted by macOS 10.7+. */
async function pngToIcns(png: Buffer): Promise<Buffer> {
  const { nativeImage } = await import('electron');
  const img = nativeImage.createFromBuffer(png);
  const parts: Buffer[] = [];
  for (const [type, size] of [['ic07', 128], ['ic08', 256], ['ic09', 512]] as const) {
    const data = img.resize({ width: size, height: size, quality: 'best' }).toPNG();
    const h = Buffer.alloc(8);
    h.write(type, 0, 'latin1');
    h.writeUInt32BE(8 + data.length, 4);
    parts.push(h, data);
  }
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'latin1');
  head.writeUInt32BE(8 + body.length, 4);
  return Buffer.concat([head, body]);
}

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Sets string keys in an XML Info.plist (adds missing ones). */
export function patchPlist(xml: string, values: Record<string, string>): string {
  let out = xml;
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp(`(<key>${k}</key>\\s*<string>)[^<]*(</string>)`);
    if (re.test(out)) out = out.replace(re, `$1${xmlEsc(v)}$2`);
    else out = out.replace(/<dict>/, `<dict>\n\t<key>${k}</key>\n\t<string>${xmlEsc(v)}</string>`);
  }
  return out;
}

export interface BuiltTarget {
  target: GameTarget;
  file: string;
  bytes: number;
}

/**
 * Writes the game for one OS into a zip (or into an open writer under `prefix`, for Steam packages).
 *   win32  → <slug>.exe (icon + version info), engine files, resources/app
 *   linux  → <slug> (0755), engine files, resources/app
 *   darwin → <slug>.app with the game's name, bundle id and icon; Contents/Resources/app
 */
export async function writeGameForTarget(
  writer: StreamingZipWriter,
  prefix: string,
  target: GameTarget,
  payload: SteamExportPayload,
  runtimeZip: string,
  onProgress?: Progress,
): Promise<void> {
  const buf = await fsp.readFile(runtimeZip);
  const entries = readZipLazy(buf);
  const mac = target.startsWith('darwin');
  const win = target.startsWith('win32');
  const slug = payload.slug || 'game';
  const pre = prefix ? prefix.replace(/\/?$/, '/') : '';
  const iconPng = decodePngDataUrl(payload.iconPngDataUrl || payload.customLogoDataUrl)
    || (await (async () => { const p = await resolveDefaultIconPath('icon.png'); return p ? fsp.readFile(p) : null; })());
  let appBase = '';
  let n = 0;
  for (const e of entries) {
    n++;
    if (n % 40 === 0) onProgress?.({ target, stage: 'build', percent: Math.floor((n / entries.length) * 100) });
    if (e.isDir) continue;
    let rel = e.name;
    if (/(^|\/)default_app\.asar$/.test(rel) || rel === 'version') continue;
    const execBit = (e.mode & 0o111) !== 0;
    if (mac) {
      if (!rel.startsWith('Electron.app/')) continue; // LICENSE files are kept inside the bundle's Resources by Electron
      rel = `${slug}.app/` + rel.slice('Electron.app/'.length);
      // the main executable carries the game's name (shown in Activity Monitor / Dock); helpers stay as they are
      if (rel === `${slug}.app/Contents/MacOS/Electron`) rel = `${slug}.app/Contents/MacOS/${slug}`;
      appBase = `${slug}.app/Contents/Resources/app`;
      if (e.isSymlink) { await writer.addSymlink(pre + rel, e.read().toString('utf8')); continue; }
      if (rel === `${slug}.app/Contents/Info.plist`) {
        const plist = patchPlist(e.read().toString('utf8'), {
          CFBundleExecutable: slug,
          CFBundleName: payload.title.slice(0, 15),
          CFBundleDisplayName: payload.title,
          CFBundleIdentifier: `com.indieforge.games.${slug.replace(/[^a-z0-9]/gi, '')}`,
          CFBundleShortVersionString: payload.version || '1.0.0',
          CFBundleVersion: payload.version || '1.0.0',
        });
        await writer.addBuffer(pre + rel, Buffer.from(plist, 'utf8'));
        continue;
      }
      if (rel === `${slug}.app/Contents/Resources/electron.icns` && iconPng) {
        await writer.addBuffer(pre + rel, await pngToIcns(iconPng));
        continue;
      }
      await writer.addBuffer(pre + rel, e.read(), execBit || rel.includes('/Contents/MacOS/'));
      continue;
    }
    appBase = 'resources/app';
    if (win && rel === 'electron.exe') {
      await writer.addBuffer(pre + `${slug}.exe`, await brandWindowsExeBuffer(e.read(), payload), true);
      continue;
    }
    if (!win && rel === 'electron') {
      await writer.addBuffer(pre + slug, e.read(), true);
      continue;
    }
    if (e.isSymlink) { await writer.addSymlink(pre + rel, e.read().toString('utf8')); continue; }
    await writer.addBuffer(pre + rel, e.read(), execBit || rel === 'chrome-sandbox' || rel === 'chrome_crashpad_handler');
  }
  const appDir = pre + appBase;
  await writer.addBuffer(`${appDir}/index.html`, Buffer.from(payload.gameHtml, 'utf8'));
  await writer.addBuffer(`${appDir}/main.js`, Buffer.from(payload.mainJs, 'utf8'));
  await writer.addBuffer(`${appDir}/preload.js`, Buffer.from(payload.preloadJs, 'utf8'));
  await writer.addBuffer(`${appDir}/package.json`, Buffer.from(payload.packageJson, 'utf8'));
  if (iconPng) await writer.addBuffer(`${appDir}/icon.png`, iconPng);
  onProgress?.({ target, stage: 'build', percent: 100 });
}

/** One zip per target: <slug>-windows.zip, <slug>-macos-arm64.zip, <slug>-macos-intel.zip, <slug>-linux.zip */
export function targetFileName(slug: string, target: GameTarget): string {
  const os = { 'win32-x64': 'windows', 'darwin-arm64': 'macos-apple-silicon', 'darwin-x64': 'macos-intel', 'linux-x64': 'linux' }[target];
  return `${slug}-${os}.zip`;
}

export async function buildGameZips(
  outDir: string,
  targets: GameTarget[],
  payload: SteamExportPayload,
  onProgress?: Progress,
): Promise<BuiltTarget[]> {
  const built: BuiltTarget[] = [];
  for (const target of targets) {
    const runtime = await ensureRuntime(target, onProgress);
    const file = path.join(outDir, targetFileName(payload.slug, target));
    const writer = new StreamingZipWriter(file);
    try {
      await writeGameForTarget(writer, payload.slug, target, payload, runtime, onProgress);
      built.push({ target, file, bytes: await writer.finalize() });
    } catch (e) {
      await writer.cleanup();
      throw e;
    }
  }
  return built;
}

// ── Steam: one package, one depot per OS ───────────────────────────────────────────────────────────
export interface SteamDepot {
  target: GameTarget;
  depotId: string;
}

const STEAM_OS: Record<GameTarget, { dir: string; launch: (slug: string) => string; label: string }> = {
  'win32-x64': { dir: 'windows', launch: (s) => `${s}.exe`, label: 'Windows 64-bit' },
  'darwin-arm64': { dir: 'macos', launch: (s) => `${s}.app`, label: 'macOS (Apple Silicon)' },
  'darwin-x64': { dir: 'macos-intel', launch: (s) => `${s}.app`, label: 'macOS (Intel)' },
  'linux-x64': { dir: 'linux', launch: (s) => s, label: 'Linux 64-bit + Steam Deck' },
};

export function steamMultiOsFiles(appId: string, title: string, version: string, slug: string, depots: SteamDepot[]): { path: string; content: string }[] {
  const desc = `${title} v${version}`.replace(/"/g, "'");
  const files: { path: string; content: string }[] = [];
  files.push({
    path: `steambuild/app_build_${appId}.vdf`,
    content: `"AppBuild"
{
\t"AppID" "${appId}"
\t"Desc" "${desc}"
\t"BuildOutput" "..\\\\steam_output\\\\"
\t"ContentRoot" "..\\\\content\\\\"
\t"SetLive" ""
\t"Preview" "0"
\t"Local" ""
\t"Depots"
\t{
${depots.map((d) => `\t\t"${d.depotId}" "depot_build_${d.depotId}.vdf"`).join('\n')}
\t}
}
`,
  });
  for (const d of depots) {
    files.push({
      path: `steambuild/depot_build_${d.depotId}.vdf`,
      content: `"DepotBuildConfig"
{
\t"DepotID" "${d.depotId}"
\t"ContentRoot" "..\\\\content\\\\${STEAM_OS[d.target].dir}\\\\"
\t"FileMapping"
\t{
\t\t"LocalPath" "*"
\t\t"DepotPath" "."
\t\t"recursive" "1"
\t}
}
`,
    });
  }
  files.push({ path: 'steambuild/steam_appid.txt', content: `${appId}\n` });
  // one-click upload with Valve's steamcmd (asks for the Steam Guard code the first time)
  files.push({
    path: 'upload_to_steam.bat',
    content: [
      '@echo off',
      'rem Upload all depots with steamcmd (https://developer.valvesoftware.com/wiki/SteamCMD).',
      'rem Put steamcmd.exe next to this file or on PATH. Builds stay unpublished until you set them live in Steamworks.',
      'set /p STEAM_USER=Steam account (builder): ',
      `steamcmd +login %STEAM_USER% +run_app_build "%~dp0steambuild\\app_build_${appId}.vdf" +quit`,
      'pause',
      '',
    ].join('\r\n'),
  });
  files.push({
    path: 'upload_to_steam.sh',
    content: [
      '#!/bin/sh',
      '# Upload all depots with steamcmd (https://developer.valvesoftware.com/wiki/SteamCMD).',
      '# Builds stay unpublished until you set them live in Steamworks.',
      'cd "$(dirname "$0")"',
      "printf 'Steam account (builder): '",
      'read STEAM_USER',
      `steamcmd +login "$STEAM_USER" +run_app_build "$(pwd)/steambuild/app_build_${appId}.vdf" +quit`,
      '',
    ].join('\n'),
  });
  files.push({
    path: 'README_STEAM_UPLOAD.txt',
    content: `${title} — Steam package for ${depots.length} platform(s)

CONTENT (one depot per OS)
${depots.map((d) => `  content/${STEAM_OS[d.target].dir}/   depot ${d.depotId}   ${STEAM_OS[d.target].label}`).join('\n')}

STEAMWORKS SETTINGS
  1. SteamPipe → Depots: create the depots above and set "Operating System" of each one
     (Windows / macOS / Linux + SteamOS). For macOS Intel + Apple Silicon use two depots and the "Architecture" field.
  2. Installation → General → Launch Options, one per OS:
${depots.map((d) => `       ${STEAM_OS[d.target].label.padEnd(26)} executable: ${STEAM_OS[d.target].launch(slug)}`).join('\n')}
  3. Upload: run upload_to_steam.bat (Windows) or upload_to_steam.sh (macOS / Linux); both call Valve's steamcmd:
     steamcmd +login <account> +run_app_build "<path>/steambuild/app_build_${appId}.vdf" +quit
     (or Steamworks → SteamPipe → Builds → Web upload, one zip per depot).
  4. Steamworks → SteamPipe → Builds: set the new build live on a branch (default = what players get).

macOS NOTE
  The macOS build is not signed with an Apple Developer ID. Steam installs it without the "downloaded from the
  internet" flag, so it starts normally. If you also share the .app outside Steam, macOS may call it "damaged";
  players then run once in Terminal:  xattr -cr "/path/to/Game.app"   (or sign it with an Apple Developer ID).

steambuild/steam_appid.txt is for local testing only — never upload it.
`,
  });
  return files;
}

export async function buildSteamMultiOs(
  zipPath: string,
  appId: string,
  depots: SteamDepot[],
  payload: SteamExportPayload,
  onProgress?: Progress,
): Promise<number> {
  const writer = new StreamingZipWriter(zipPath);
  try {
    for (const d of depots) {
      const runtime = await ensureRuntime(d.target, onProgress);
      await writeGameForTarget(writer, `content/${STEAM_OS[d.target].dir}`, d.target, payload, runtime, onProgress);
    }
    for (const f of steamMultiOsFiles(appId, payload.title, payload.version || '1.0.0', payload.slug, depots)) {
      await writer.addBuffer(f.path, Buffer.from(f.content, 'utf8'), f.path.endsWith('.sh'));
    }
    return await writer.finalize();
  } catch (e) {
    await writer.cleanup();
    throw e;
  }
}
