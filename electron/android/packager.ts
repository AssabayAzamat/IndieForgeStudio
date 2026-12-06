import { BinaryXml } from './axml';
import { ProtoXml } from './protoXml';
import { jarSignatureFiles, signApkV2, type SigningKey } from './sign';
import { readZip, writeZip, type ZipEntry } from './zip';

// Turns the prebuilt shell (shells/dist/android-shell.apk|aab, built from shells/capacitor) into the author's game:
// game page, name, application id, version, orientation and icons — then signs it. No Android SDK or Java needed.

export const TEMPLATE_ID = 'com.indieforge.gametemplate';
export const TEMPLATE_TITLE = 'IFGAMETITLEPLACEHOLDER';

/** Launcher icon files inside res/ (APK) or base/res/ (AAB), with their pixel size. */
export const ANDROID_ICONS: { path: string; size: number; kind: 'square' | 'round' | 'foreground' }[] = (() => {
  const dens: [string, number][] = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]];
  const out: { path: string; size: number; kind: 'square' | 'round' | 'foreground' }[] = [];
  for (const [d, k] of dens) {
    out.push({ path: `mipmap-${d}-v4/ic_launcher.png`, size: Math.round(48 * k), kind: 'square' });
    out.push({ path: `mipmap-${d}-v4/ic_launcher_round.png`, size: Math.round(48 * k), kind: 'round' });
    out.push({ path: `mipmap-${d}-v4/ic_launcher_foreground.png`, size: Math.round(108 * k), kind: 'foreground' });
  }
  return out;
})();

export interface AndroidBuildInput {
  kind: 'apk' | 'aab';
  template: Buffer;
  html: string;
  title: string;
  packageId: string;
  versionCode: number;
  versionName: string;
  orientation: 'landscape' | 'any';
  /** keyed by ANDROID_ICONS path */
  icons: Record<string, Buffer>;
  key: SigningKey;
  /** lets Chrome DevTools attach to the game (automated tests only) */
  webDebugging?: boolean;
}

const JAVA_KEYWORDS = new Set(
  'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record yield'.split(' '),
);

/** Google Play rules for an application id: 2+ parts, each a Java identifier starting with a letter. */
export function packageIdProblem(id: string): string | null {
  if (!id) return 'empty';
  if (id.length > 150) return 'too long';
  const parts = id.split('.');
  if (parts.length < 2) return 'needs at least two parts, e.g. com.studio.game';
  for (const p of parts) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(p)) return `"${p}": letters, digits and _ only, starting with a letter`;
    if (JAVA_KEYWORDS.has(p)) return `"${p}" is a reserved word`;
  }
  if (id === TEMPLATE_ID || id.startsWith('com.example.') || id.startsWith('com.indieforge.')) return 'choose your own id';
  return null;
}

const SCREEN_ORIENTATION = { landscape: 6 /* sensorLandscape */, any: -1 /* unspecified */ };

export function buildAndroidPackage(input: AndroidBuildInput): Buffer {
  const problem = packageIdProblem(input.packageId);
  if (problem) throw new Error(`Application id "${input.packageId}": ${problem}`);
  if (!Number.isInteger(input.versionCode) || input.versionCode < 1 || input.versionCode > 2100000000) throw new Error('versionCode must be 1…2100000000');
  const aab = input.kind === 'aab';
  const pre = aab ? 'base/' : '';
  const isOldSignature = (n: string) => /^META-INF\/[^/]+\.(SF|RSA|DSA|EC|MF)$/i.test(n);
  const entries: ZipEntry[] = readZip(input.template).filter((e) => !isOldSignature(e.name));
  const byName = new Map(entries.map((e) => [e.name, e]));
  const need = (name: string) => {
    const e = byName.get(name);
    if (!e) throw new Error('shell template is missing ' + name);
    return e;
  };

  // the game
  const page = need(pre + 'assets/public/index.html');
  page.data = Buffer.from(input.html, 'utf8');
  page.method = 8;

  // Capacitor runtime config (read by the shell at start)
  const cfgEntry = need(pre + 'assets/capacitor.config.json');
  const cfg = JSON.parse(cfgEntry.data.toString('utf8'));
  cfg.appId = input.packageId;
  cfg.appName = input.title;
  cfg.android = { ...(cfg.android || {}), webContentsDebuggingEnabled: !!input.webDebugging };
  cfgEntry.data = Buffer.from(JSON.stringify(cfg, null, 2), 'utf8');

  // manifest: id (+ ids derived from it: authorities, permissions), name, version, orientation
  const rename = (s: string) =>
    s === TEMPLATE_ID ? input.packageId
      : s.startsWith(TEMPLATE_ID + '.') ? input.packageId + s.slice(TEMPLATE_ID.length)
        : s === TEMPLATE_TITLE ? input.title
          : s;
  const mEntry = need(aab ? 'base/manifest/AndroidManifest.xml' : 'AndroidManifest.xml');
  const manifest = aab ? new ProtoXml(mEntry.data) : new BinaryXml(mEntry.data);
  manifest.mapStrings(rename);
  manifest.setInt('manifest', 'versionCode', input.versionCode);
  manifest.setString('manifest', 'versionName', input.versionName || '1.0');
  manifest.setInt('activity', 'screenOrientation', SCREEN_ORIENTATION[input.orientation] ?? 6);
  mEntry.data = manifest.toBuffer();

  // icons
  for (const icon of ANDROID_ICONS) {
    const png = input.icons[icon.path];
    if (!png) continue;
    const e = need(pre + 'res/' + icon.path);
    e.data = png;
  }

  if (!aab) return signApkV2(writeZip(entries, { align: 4 }), input.key);
  const sigs = jarSignatureFiles(entries, input.key).map((s) => ({ name: s.name, data: s.data, method: 8 }));
  return writeZip([...sigs, ...entries]);
}

/** Reads back what a built package says about itself (used by tests and the editor's summary). */
export function inspectAndroidPackage(buf: Buffer): { packageId?: string; label?: string; versionCode?: number; versionName?: string; orientation?: number; kind: 'apk' | 'aab' } {
  const entries = readZip(buf);
  const aabManifest = entries.find((e) => e.name === 'base/manifest/AndroidManifest.xml');
  const m = aabManifest ? new ProtoXml(aabManifest.data) : new BinaryXml(entries.find((e) => e.name === 'AndroidManifest.xml')!.data);
  return {
    kind: aabManifest ? 'aab' : 'apk',
    packageId: m.getString('manifest', 'package'),
    label: m.getString('application', 'label'),
    versionCode: m.getInt('manifest', 'versionCode'),
    versionName: m.getString('manifest', 'versionName'),
    orientation: m.getInt('activity', 'screenOrientation'),
  };
}
