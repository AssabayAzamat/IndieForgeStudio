import { execFile } from 'node:child_process';
import { app } from 'electron';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function updateCrc32(crc: number, buf: Buffer): number {
  let c = crc >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return c >>> 0;
}

function computeCrc32(buf: Buffer): number {
  return (updateCrc32(0xffffffff, buf) ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

interface CentralRecord {
  nameBuf: Buffer;
  crc32: number;
  compSize: number;
  uncompSize: number;
  method: number;
  offset: number;
  dosTime: number;
  dosDate: number;
  isExecutable: boolean;
  isSymlink?: boolean;
}

export class StreamingZipWriter {
  private stream: fs.WriteStream;
  private offset = 0;
  private records: CentralRecord[] = [];
  private tmpFilePath: string;

  constructor(outputPath: string) {
    this.stream = fs.createWriteStream(outputPath);
    this.tmpFilePath = path.join(os.tmpdir(), `indieforge-zip-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);
  }

  private writeBuffer(buf: Buffer): Promise<void> {
    this.offset += buf.length;
    if (this.stream.write(buf)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onDrain = () => {
        this.stream.off('error', onError);
        resolve();
      };
      const onError = (err: Error) => {
        this.stream.off('drain', onDrain);
        reject(err);
      };
      this.stream.once('drain', onDrain);
      this.stream.once('error', onError);
    });
  }

  private buildLocalHeader(
    nameBuf: Buffer,
    method: number,
    crc32Val: number,
    compSize: number,
    uncompSize: number,
    dosTime: number,
    dosDate: number,
  ): Buffer {
    const hdr = Buffer.alloc(30 + nameBuf.length);
    hdr.writeUInt32LE(0x04034b50, 0);
    hdr.writeUInt16LE(20, 4);
    hdr.writeUInt16LE(0x0800, 6); // UTF-8 filename
    hdr.writeUInt16LE(method, 8);
    hdr.writeUInt16LE(dosTime, 10);
    hdr.writeUInt16LE(dosDate, 12);
    hdr.writeUInt32LE(crc32Val >>> 0, 14);
    hdr.writeUInt32LE(compSize >>> 0, 18);
    hdr.writeUInt32LE(uncompSize >>> 0, 22);
    hdr.writeUInt16LE(nameBuf.length, 26);
    hdr.writeUInt16LE(0, 28);
    nameBuf.copy(hdr, 30);
    return hdr;
  }

  async addBuffer(zipPath: string, data: Buffer, isExecutable = false): Promise<void> {
    const cleanPath = zipPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanPath, 'utf8');
    const crc32Val = computeCrc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 6 });
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;
    const { dosTime, dosDate } = dosDateTime();
    const recordOffset = this.offset;

    await this.writeBuffer(
      this.buildLocalHeader(nameBuf, method, crc32Val, payload.length, data.length, dosTime, dosDate),
    );
    await this.writeBuffer(payload);

    this.records.push({
      nameBuf,
      crc32: crc32Val,
      compSize: payload.length,
      uncompSize: data.length,
      method,
      offset: recordOffset,
      dosTime,
      dosDate,
      isExecutable,
    });
  }

  /** A symbolic link entry (macOS app bundles need them: Electron Framework's Versions/Current etc.). */
  async addSymlink(zipPath: string, target: string): Promise<void> {
    await this.addBuffer(zipPath, Buffer.from(target, 'utf8'));
    this.records[this.records.length - 1].isSymlink = true;
  }

  async addFile(zipPath: string, sourceFilePath: string, isExecutable = false): Promise<void> {
    const stat = await fsp.stat(sourceFilePath);
    if (stat.size <= 8 * 1024 * 1024) {
      const buf = await fsp.readFile(sourceFilePath);
      await this.addBuffer(zipPath, buf, isExecutable);
      return;
    }

    // Stream large binaries through level-1 deflate into a single reusable temp file (< 16 MB peak RAM)
    const cleanPath = zipPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanPath, 'utf8');
    const { dosTime, dosDate } = dosDateTime(stat.mtime);

    let crc = 0xffffffff;
    let uncompSize = 0;

    await new Promise<void>((resolve, reject) => {
      const reader = fs.createReadStream(sourceFilePath, { highWaterMark: 256 * 1024 });
      const deflater = zlib.createDeflateRaw({ level: 1 });
      const tmpOut = fs.createWriteStream(this.tmpFilePath);

      reader.on('data', (chunk: string | Buffer) => {
        const b = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        crc = updateCrc32(crc, b);
        uncompSize += b.length;
      });
      reader.on('error', reject);
      deflater.on('error', reject);
      tmpOut.on('error', reject);
      tmpOut.on('finish', resolve);
      reader.pipe(deflater).pipe(tmpOut);
    });

    const crc32Val = (crc ^ 0xffffffff) >>> 0;
    const tmpStat = await fsp.stat(this.tmpFilePath);
    const compSize = tmpStat.size;
    const recordOffset = this.offset;

    await this.writeBuffer(
      this.buildLocalHeader(nameBuf, 8, crc32Val, compSize, uncompSize, dosTime, dosDate),
    );

    const tmpIn = fs.createReadStream(this.tmpFilePath, { highWaterMark: 256 * 1024 });
    for await (const chunk of tmpIn) {
      const b = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      await this.writeBuffer(b);
    }

    this.records.push({
      nameBuf,
      crc32: crc32Val,
      compSize,
      uncompSize,
      method: 8,
      offset: recordOffset,
      dosTime,
      dosDate,
      isExecutable,
    });
  }

  async finalize(): Promise<number> {
    const centralStart = this.offset;
    let centralSize = 0;

    for (const r of this.records) {
      const cd = Buffer.alloc(46 + r.nameBuf.length);
      cd.writeUInt32LE(0x02014b50, 0);
      cd.writeUInt16LE((3 << 8) | 20, 4); // Unix attributes + v2.0
      cd.writeUInt16LE(20, 6);
      cd.writeUInt16LE(0x0800, 8);
      cd.writeUInt16LE(r.method, 10);
      cd.writeUInt16LE(r.dosTime, 12);
      cd.writeUInt16LE(r.dosDate, 14);
      cd.writeUInt32LE(r.crc32 >>> 0, 16);
      cd.writeUInt32LE(r.compSize >>> 0, 20);
      cd.writeUInt32LE(r.uncompSize >>> 0, 24);
      cd.writeUInt16LE(r.nameBuf.length, 28);
      cd.writeUInt16LE(0, 30);
      cd.writeUInt16LE(0, 32);
      cd.writeUInt16LE(0, 34);
      cd.writeUInt16LE(0, 36);
      const unixMode = (r.isSymlink ? 0o120777 : r.isExecutable ? 0o100755 : 0o100644) * 0x10000;
      cd.writeUInt32LE(unixMode >>> 0, 38);
      cd.writeUInt32LE(r.offset >>> 0, 42);
      r.nameBuf.copy(cd, 46);
      await this.writeBuffer(cd);
      centralSize += cd.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(this.records.length, 8);
    eocd.writeUInt16LE(this.records.length, 10);
    eocd.writeUInt32LE(centralSize >>> 0, 12);
    eocd.writeUInt32LE(centralStart >>> 0, 16);
    eocd.writeUInt16LE(0, 20);
    await this.writeBuffer(eocd);

    await new Promise<void>((resolve, reject) => {
      this.stream.end(() => resolve());
      this.stream.on('error', reject);
    });

    await fsp.rm(this.tmpFilePath, { force: true }).catch(() => {});
    return this.offset;
  }

  async cleanup(): Promise<void> {
    this.stream.destroy();
    await fsp.rm(this.tmpFilePath, { force: true }).catch(() => {});
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

export async function detectLocalRuntimeDir(): Promise<string | null> {
  const candidates: string[] = [];
  if (!app.isPackaged) {
    candidates.push(
      path.join(app.getAppPath(), 'node_modules', 'electron', 'dist'),
      path.join(app.getAppPath(), '..', 'node_modules', 'electron', 'dist'),
      path.join(process.cwd(), 'node_modules', 'electron', 'dist'),
    );
  }
  candidates.push(path.dirname(process.execPath));

  for (const dir of candidates) {
    if (process.platform === 'win32') {
      if (
        (await pathExists(path.join(dir, 'electron.exe'))) ||
        (await pathExists(path.join(dir, 'IndieForge Studio.exe')))
      ) {
        return dir;
      }
    } else if (process.platform === 'linux') {
      if (
        (await pathExists(path.join(dir, 'electron'))) ||
        (await pathExists(path.join(dir, 'indie-game-studio')))
      ) {
        return dir;
      }
    } else if (process.platform === 'darwin') {
      if (
        (await pathExists(path.join(dir, 'Electron.app'))) ||
        dir.includes('.app/Contents/MacOS')
      ) {
        return dir;
      }
    }
  }
  return null;
}

export interface SteamExportPayload {
  slug: string;
  title: string;
  gameHtml: string;
  mainJs: string;
  preloadJs: string;
  packageJson: string;
  steamAppId: string;
  customLogoDataUrl?: string;
  /** 256×256 PNG used for the exe / window icon. */
  iconPngDataUrl?: string;
  author?: string;
  version?: string;
  appBuildVdf: string;
  depotBuildVdf: string;
  readmeTxt: string;
  suggestedFileName: string;
}

interface RuntimeFileMapping {
  relPath: string;
  sourcePath: string;
  isExecutable: boolean;
  /** Set for symbolic links: recreate the link instead of copying (copying a link to a folder fails). */
  symlinkTarget?: string;
}

async function collectRuntimeMappings(
  runtimeDir: string,
  slug: string,
): Promise<{ mappings: RuntimeFileMapping[]; includesRuntime: boolean }> {
  const mappings: RuntimeFileMapping[] = [];

  if (process.platform === 'darwin') {
    const appBundle = runtimeDir.includes('.app/Contents/MacOS')
      ? path.resolve(runtimeDir, '../..')
      : path.join(runtimeDir, 'Electron.app');
    if (!(await pathExists(appBundle))) return { mappings, includesRuntime: false };

    const targetBundleName = `${slug}.app`;
    const walkMac = async (dir: string, relBase: string) => {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const rel = `${relBase}/${entry.name}`.replace(/^\/+/, '');
        if (entry.isSymbolicLink()) {
          mappings.push({ relPath: `${targetBundleName}/${rel}`, sourcePath: full, isExecutable: false, symlinkTarget: await fsp.readlink(full) });
          continue;
        }
        if (entry.isDirectory()) {
          if (
            rel.endsWith('Contents/Resources/app') ||
            rel.endsWith('Contents/Resources/default_app.asar')
          ) {
            continue;
          }
          await walkMac(full, rel);
        } else {
          if (
            entry.name === 'app.asar' ||
            entry.name === 'default_app.asar' ||
            entry.name === 'steam_appid.txt'
          ) {
            continue;
          }
          const isExec = rel.includes('Contents/MacOS/') || rel.includes('Contents/Frameworks/');
          mappings.push({ relPath: `${targetBundleName}/${rel}`, sourcePath: full, isExecutable: isExec });
        }
      }
    };
    await walkMac(appBundle, '');
    return { mappings, includesRuntime: true };
  }

  const entries = await fsp.readdir(runtimeDir, { withFileTypes: true });
  let addedExec = false;
  for (const entry of entries) {
    const full = path.join(runtimeDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'locales') {
        const locFiles = await fsp.readdir(full, { withFileTypes: true });
        for (const lf of locFiles) {
          if (lf.isFile()) {
            mappings.push({
              relPath: `locales/${lf.name}`,
              sourcePath: path.join(full, lf.name),
              isExecutable: false,
            });
          }
        }
      }
      continue;
    }

    if (entry.name === 'steam_appid.txt' || entry.name === 'version') continue;

    if (process.platform === 'win32' && entry.name.toLowerCase().endsWith('.exe')) {
      // Only the Electron runtime itself becomes the game exe (never the uninstaller / helpers).
      const lower = entry.name.toLowerCase();
      const isRuntime = lower === 'electron.exe' || lower === path.basename(process.execPath).toLowerCase();
      if (!addedExec && isRuntime) {
        mappings.push({ relPath: `${slug}.exe`, sourcePath: full, isExecutable: true });
        addedExec = true;
      }
      continue;
    }

    if (
      process.platform === 'linux' &&
      (entry.name === 'electron' || entry.name === 'indie-game-studio' || entry.name === 'indieforge-studio')
    ) {
      if (!addedExec) {
        mappings.push({ relPath: slug, sourcePath: full, isExecutable: true });
        addedExec = true;
      }
      continue;
    }

    const isExec = entry.name.endsWith('.so') || entry.name.endsWith('.dll');
    mappings.push({ relPath: entry.name, sourcePath: full, isExecutable: isExec });
  }
  return { mappings, includesRuntime: addedExec };
}

export function decodePngDataUrl(dataUrl?: string): Buffer | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) return null;
  try {
    return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  } catch {
    return null;
  }
}

/** Wraps a PNG into a single-image .ico container (Vista+ PNG icons). */
function pngToIco(png: Buffer): Buffer {
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(w >= 256 ? 0 : w, 6);
  header.writeUInt8(h >= 256 ? 0 : h, 7);
  header.writeUInt8(0, 8);
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

/**
 * Gives the copied Electron runtime the game's identity: icon + file properties
 * (Product name / description / company / version) so Windows and Steam show the game, not Electron.
 */
async function brandWindowsExe(sourceExe: string, payload: SteamExportPayload): Promise<Buffer> {
  return brandWindowsExeBuffer(await fsp.readFile(sourceExe), payload);
}

/** Icon + version info of the game .exe (resedit: pure JS, works on any OS). */
export async function brandWindowsExeBuffer(raw: Buffer, payload: SteamExportPayload): Promise<Buffer> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ResEdit = require('resedit');
    const exe = ResEdit.NtExecutable.from(raw, { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(exe);
    let ico: Buffer | null = null;
    const png = decodePngDataUrl(payload.iconPngDataUrl || payload.customLogoDataUrl);
    if (png) ico = pngToIco(png);
    else {
      const defIco = await resolveDefaultIconPath('icon.ico');
      if (defIco) ico = await fsp.readFile(defIco);
    }
    if (ico) {
      const iconFile = ResEdit.Data.IconFile.from(ico);
      const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
      const gid = groups[0]?.id ?? 1;
      const lang = groups[0]?.lang ?? 1033;
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries,
        gid,
        lang,
        iconFile.icons.map((i: { data: unknown }) => i.data),
      );
    }
    const vis = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
    const vi = vis[0] || ResEdit.Resource.VersionInfo.createEmpty();
    const ver = String(payload.version || '1.0.0').split('.').map((n) => parseInt(n, 10) || 0);
    while (ver.length < 4) ver.push(0);
    vi.setFileVersion(ver[0], ver[1], ver[2], ver[3], 1033);
    vi.setProductVersion(ver[0], ver[1], ver[2], ver[3], 1033);
    const langs = vi.getAllLanguagesForStringValues();
    const targets = langs.length ? langs : [{ lang: 1033, codepage: 1200 }];
    for (const l of targets) {
      vi.setStringValues(l, {
        ProductName: payload.title,
        FileDescription: payload.title,
        CompanyName: payload.author || payload.title,
        LegalCopyright: `© ${new Date().getFullYear()} ${payload.author || payload.title}`,
        OriginalFilename: `${payload.slug}.exe`,
        InternalName: payload.slug,
        FileVersion: ver.join('.'),
        ProductVersion: ver.join('.'),
      });
    }
    vi.outputToResourceEntries(res.entries);
    res.outputResource(exe);
    return Buffer.from(exe.generate());
  } catch (err) {
    console.warn('[export] exe branding skipped:', err);
    return raw;
  }
}

export async function resolveDefaultIconPath(fileName: 'icon.ico' | 'icon.png'): Promise<string | null> {
  const candidates = [
    path.join(app.getAppPath(), 'build', fileName),
    path.join(app.getAppPath(), '..', 'build', fileName),
  ];
  for (const c of candidates) {
    if (await pathExists(c)) return c;
  }
  return null;
}

export async function exportSteamZipWithRuntime(
  targetZipPath: string,
  payload: SteamExportPayload,
): Promise<{ ok: boolean; bytesWritten: number; includesRuntime: boolean; error?: string }> {
  const writer = new StreamingZipWriter(targetZipPath);
  try {
    const runtimeDir = await detectLocalRuntimeDir();
    let includesRuntime = false;

    if (runtimeDir) {
      const collected = await collectRuntimeMappings(runtimeDir, payload.slug);
      includesRuntime = collected.includesRuntime;
      for (const m of collected.mappings) {
        if (m.symlinkTarget) {
          await writer.addSymlink(`game/${m.relPath}`, m.symlinkTarget);
        } else if (process.platform === 'win32' && m.relPath === `${payload.slug}.exe`) {
          await writer.addBuffer(`game/${m.relPath}`, await brandWindowsExe(m.sourcePath, payload), true);
        } else {
          await writer.addFile(`game/${m.relPath}`, m.sourcePath, m.isExecutable);
        }
      }
    }

    const appBase =
      process.platform === 'darwin' && includesRuntime
        ? `game/${payload.slug}.app/Contents/Resources/app`
        : includesRuntime
          ? 'game/resources/app'
          : 'game';

    await writer.addBuffer(`${appBase}/index.html`, Buffer.from(payload.gameHtml, 'utf8'));
    await writer.addBuffer(`${appBase}/main.js`, Buffer.from(payload.mainJs, 'utf8'));
    await writer.addBuffer(`${appBase}/preload.js`, Buffer.from(payload.preloadJs, 'utf8'));
    await writer.addBuffer(`${appBase}/package.json`, Buffer.from(payload.packageJson, 'utf8'));
    // steam_appid.txt is a developer-only file (Valve: do not ship it) → kept next to the build scripts.
    await writer.addBuffer('steambuild/steam_appid.txt', Buffer.from(`${payload.steamAppId}\n`, 'utf8'));

    const customPng = decodePngDataUrl(payload.iconPngDataUrl || payload.customLogoDataUrl);
    if (customPng) {
      await writer.addBuffer(`${appBase}/icon.png`, customPng, false);
    } else {
      const defPng = await resolveDefaultIconPath('icon.png');
      if (defPng) await writer.addFile(`${appBase}/icon.png`, defPng, false);
    }
    const defIco = await resolveDefaultIconPath('icon.ico');
    if (defIco) await writer.addFile(`${appBase}/icon.ico`, defIco, false);

    await writer.addBuffer(
      `steambuild/app_build_${payload.steamAppId}.vdf`,
      Buffer.from(payload.appBuildVdf, 'utf8'),
    );
    await writer.addBuffer(
      `steambuild/depot_build_${payload.depotBuildVdf.match(/"DepotID"\s+"(\d+)"/)?.[1] || '481'}.vdf`,
      Buffer.from(payload.depotBuildVdf, 'utf8'),
    );
    await writer.addBuffer('README_STEAM_UPLOAD.txt', Buffer.from(payload.readmeTxt, 'utf8'));

    const bytesWritten = await writer.finalize();
    return { ok: true, bytesWritten, includesRuntime };
  } catch (err) {
    await writer.cleanup();
    return {
      ok: false,
      bytesWritten: 0,
      includesRuntime: false,
      error: err instanceof Error ? err.message : 'Failed to build Steam package',
    };
  }
}

export async function exportLocalLauncherToDir(
  parentDir: string,
  payload: SteamExportPayload,
): Promise<{ ok: boolean; gameDir: string; includesRuntime: boolean; error?: string }> {
  const gameDir = path.join(parentDir, payload.slug || 'indie-game');
  try {
    await fsp.mkdir(gameDir, { recursive: true });
    // re-export into the same folder: Windows refuses to overwrite hidden files, so unhide them first
    if (process.platform === 'win32') {
      const prev = await fsp.readdir(gameDir).catch(() => [] as string[]);
      await Promise.all(
        prev.map(
          (name) =>
            new Promise<void>((resolve) => {
              execFile('attrib', ['-h', path.join(gameDir, name)], { windowsHide: true }, () => resolve());
            }),
        ),
      );
    }
    const runtimeDir = await detectLocalRuntimeDir();
    let includesRuntime = false;

    if (runtimeDir) {
      const collected = await collectRuntimeMappings(runtimeDir, payload.slug);
      includesRuntime = collected.includesRuntime;
      for (const m of collected.mappings) {
        const dest = path.join(gameDir, m.relPath);
        await fsp.mkdir(path.dirname(dest), { recursive: true });
        if (m.symlinkTarget) {
          await fsp.rm(dest, { recursive: true, force: true });
          await fsp.symlink(m.symlinkTarget, dest);
          continue;
        }
        if (process.platform === 'win32' && m.relPath === `${payload.slug}.exe`) {
          await fsp.writeFile(dest, await brandWindowsExe(m.sourcePath, payload));
        } else {
          await fsp.copyFile(m.sourcePath, dest);
        }
        if (m.isExecutable && process.platform !== 'win32') {
          await fsp.chmod(dest, 0o755).catch(() => {});
        }
      }
    }

    const appDir =
      process.platform === 'darwin' && includesRuntime
        ? path.join(gameDir, `${payload.slug}.app`, 'Contents', 'Resources', 'app')
        : includesRuntime
          ? path.join(gameDir, 'resources', 'app')
          : gameDir;

    await fsp.mkdir(appDir, { recursive: true });
    await fsp.writeFile(path.join(appDir, 'index.html'), payload.gameHtml, 'utf8');
    await fsp.writeFile(path.join(appDir, 'main.js'), payload.mainJs, 'utf8');
    await fsp.writeFile(path.join(appDir, 'preload.js'), payload.preloadJs, 'utf8');
    await fsp.writeFile(path.join(appDir, 'package.json'), payload.packageJson, 'utf8');

    const customPng = decodePngDataUrl(payload.iconPngDataUrl || payload.customLogoDataUrl);
    if (customPng) {
      await fsp.writeFile(path.join(appDir, 'icon.png'), customPng);
    } else {
      const defPng = await resolveDefaultIconPath('icon.png');
      if (defPng) await fsp.copyFile(defPng, path.join(appDir, 'icon.png'));
    }
    const defIco = await resolveDefaultIconPath('icon.ico');
    if (defIco) await fsp.copyFile(defIco, path.join(appDir, 'icon.ico'));

    // a player opening the folder should see one thing to double-click: hide the engine files next to the .exe
    if (process.platform === 'win32' && includesRuntime) {
      const keep = `${payload.slug}.exe`.toLowerCase();
      const entries = await fsp.readdir(gameDir).catch(() => [] as string[]);
      await Promise.all(
        entries
          .filter((name) => name.toLowerCase() !== keep)
          .map(
            (name) =>
              new Promise<void>((resolve) => {
                execFile('attrib', ['+h', path.join(gameDir, name)], { windowsHide: true }, () => resolve());
              }),
          ),
      );
    }

    return { ok: true, gameDir, includesRuntime };
  } catch (err) {
    return {
      ok: false,
      gameDir,
      includesRuntime: false,
      error: err instanceof Error ? err.message : 'Failed to save local game launcher',
    };
  }
}
