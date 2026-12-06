import type { GameProject } from '../types/game';
import { makeIconPng, makeLetterIconPng } from './steamExport';
import { dataUrlToBytes, slugify } from './webExport';

// Renderer side of the Android release: launcher icons and a suggested application id.
// Packaging and signing happen in the main process (electron/android).

/** Launcher icon files of the shell (keep in sync with ANDROID_ICONS in electron/android/packager.ts). */
const DENSITIES: [string, number][] = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]];

async function sourceIcon(project: GameProject, size: number): Promise<HTMLImageElement | null> {
  const ui = project.uiSettings || ({} as NonNullable<GameProject['uiSettings']>);
  const url = (await makeIconPng(ui.customLogoDataUrl, size)) || makeLetterIconPng(project.title || 'Game', ui.dialogueBorderColor || '#2ce8f5', size);
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function draw(img: HTMLImageElement, size: number, kind: 'square' | 'round' | 'foreground'): Uint8Array {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  if (kind === 'round') {
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    g.clip();
  } else if (kind === 'square') {
    const r = size * 0.18;
    g.beginPath();
    g.roundRect(0, 0, size, size, r);
    g.clip();
  }
  // foreground of the adaptive icon: full bleed (the launcher masks it to a circle / squircle)
  g.drawImage(img, 0, 0, size, size);
  return dataUrlToBytes(c.toDataURL('image/png'));
}

export async function androidIcons(project: GameProject): Promise<Record<string, Uint8Array>> {
  const img = await sourceIcon(project, 512);
  if (!img) return {};
  const out: Record<string, Uint8Array> = {};
  for (const [d, k] of DENSITIES) {
    out[`mipmap-${d}-v4/ic_launcher.png`] = draw(img, Math.round(48 * k), 'square');
    out[`mipmap-${d}-v4/ic_launcher_round.png`] = draw(img, Math.round(48 * k), 'round');
    out[`mipmap-${d}-v4/ic_launcher_foreground.png`] = draw(img, Math.round(108 * k), 'foreground');
  }
  return out;
}

/** com.<studio>.<game> from the project; letters, digits and _ only. */
export function suggestPackageId(project: GameProject): string {
  const part = (s: string, fallback: string) => {
    let p = slugify(s).replace(/-/g, '_');
    if (!/^[a-z]/.test(p)) p = fallback + (p ? '_' + p : '');
    return p.slice(0, 30);
  };
  const studio = part((project.uiSettings as { studioName?: string } | undefined)?.studioName || 'indie', 'studio');
  return `com.${studio === 'indieforge' ? 'indie' : studio}.${part(project.title || 'game', 'game')}`;
}

/** Same rules as packageIdProblem() in electron/android/packager.ts, localized. */
export function packageIdIssue(id: string, tl: (ru: string, en: string) => string): string | null {
  if (!id) return tl('Укажите ID приложения', 'Enter an application id');
  const parts = id.split('.');
  if (parts.length < 2) return tl('Нужно минимум две части через точку: com.studio.game', 'At least two parts: com.studio.game');
  for (const p of parts) if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(p)) return tl(`«${p}»: только латиница, цифры и _, начинается с буквы`, `"${p}": Latin letters, digits and _, starting with a letter`);
  if (id.startsWith('com.example.') || id.startsWith('com.indieforge.')) return tl('Придумайте свой ID: его нельзя будет сменить после выхода в Google Play', 'Choose your own id: it cannot change after release on Google Play');
  return null;
}

/** iOS app icon: 1024×1024, opaque (App Store rejects transparency), square — iOS rounds the corners itself. */
export async function iosIcon(project: GameProject): Promise<Uint8Array | null> {
  const img = await sourceIcon(project, 1024);
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0f17';
  g.fillRect(0, 0, 1024, 1024);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, 1024, 1024);
  return encodeRgbPng(g.getImageData(0, 0, 1024, 1024));
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff;
  for (const b of parts) for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG without an alpha channel (colour type 2): canvas.toDataURL always writes RGBA. */
async function encodeRgbPng(img: ImageData): Promise<Uint8Array> {
  const { width: w, height: h, data } = img;
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0, o = 0; y < h; y++) {
    raw[o++] = 0;
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; raw[o++] = data[i]; raw[o++] = data[i + 1]; raw[o++] = data[i + 2]; }
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const chunk = (type: string, body: Uint8Array) => {
    const t = new TextEncoder().encode(type);
    const out = new Uint8Array(12 + body.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, body.length);
    out.set(t, 4);
    out.set(body, 8);
    dv.setUint32(8 + body.length, crc32([t, body]));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
