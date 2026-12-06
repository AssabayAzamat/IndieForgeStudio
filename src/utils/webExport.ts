import type { GameProject } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { buildStandaloneGameHtml } from './exportGameHtml';
import { makeIconPng, makeLetterIconPng } from './steamExport';
import { buildZipArchive } from './zipBuilder';

// Web / PWA release: a folder any browser can run (itch.io "HTML" upload, own website, phone home screen).
//   index.html            the same standalone game as the desktop build + manifest link + service worker registration
//   manifest.webmanifest  name, icons, orientation, fullscreen display ("Add to Home Screen" on Android / iPhone)
//   sw.js                 caches every file on first visit → the game starts without internet afterwards
//   icons/                192, 512, maskable 512, 180 (apple-touch-icon)

export interface WebFile {
  path: string;
  content: string | Uint8Array;
  type: string;
}

export interface ImageStats {
  /** images re-encoded to WebP */
  converted: number;
  /** total bytes of all embedded raster images before / after */
  before: number;
  after: number;
}

export interface WebBuild {
  slug: string;
  files: WebFile[];
  images: ImageStats;
  /** size of index.html in bytes */
  htmlBytes: number;
}

export interface WebBuildOptions {
  /** re-encode big photos / painted art to WebP and shrink anything larger than maxSide (default true) */
  compressImages?: boolean;
  maxSide?: number;
  quality?: number;
}

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ә: 'a', ғ: 'g', қ: 'q', ң: 'n', ө: 'o', ұ: 'u', ү: 'u', һ: 'h',
};

/** file / id friendly name: Latin letters and digits only (Cyrillic is transliterated). */
export function slugify(title: string): string {
  const s = (title || 'game')
    .toLowerCase()
    .replace(/[а-яёіїєґәғқңөұүһ]/g, (c) => CYR[c] ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || 'game';
}

const RASTER = /^data:image\/(png|jpeg|jpg|webp);base64,/;

function dataUrlBytes(url: string): number {
  const i = url.indexOf(',');
  return i < 0 ? url.length : Math.floor(((url.length - i - 1) * 3) / 4);
}

export function dataUrlToBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = url;
  });
}

/** Pixel art and flat UI graphics have few colours: lossy WebP would smear them, PNG already stores them compactly. */
function isFlatPalette(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 65536)));
  const data = ctx.getImageData(0, 0, w, h).data;
  const seen = new Set<number>();
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      seen.add(((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0);
      if (seen.size > 256) return false;
    }
  }
  return true;
}

async function toWebp(url: string, maxSide: number, quality: number): Promise<string | null> {
  try {
    const img = await loadImage(url);
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    if (!w0 || !h0) return null;
    const k = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    if (k === 1 && isFlatPalette(ctx, w, h)) return null;
    const out = canvas.toDataURL('image/webp', quality);
    // Browsers without a WebP encoder silently return PNG: keep the original then.
    if (!out.startsWith('data:image/webp')) return null;
    return out;
  } catch {
    return null;
  }
}

/**
 * Returns a copy of the project with big embedded raster images re-encoded to WebP (and shrunk to maxSide).
 * Small images (< 48 KB), pixel art / flat palettes and anything that would not get smaller stay untouched.
 */
export async function compressProjectImages(
  project: GameProject,
  opts: { maxSide?: number; quality?: number; minBytes?: number } = {},
): Promise<{ project: GameProject; stats: ImageStats }> {
  const maxSide = opts.maxSide ?? 2048;
  const quality = opts.quality ?? 0.85;
  const minBytes = opts.minBytes ?? 48 * 1024;
  const stats: ImageStats = { converted: 0, before: 0, after: 0 };
  const done = new Map<string, string>();
  const counted = new Set<string>();

  const urls = new Set<string>();
  const collect = (v: unknown) => {
    if (typeof v === 'string') { if (RASTER.test(v)) urls.add(v); return; }
    if (Array.isArray(v)) { v.forEach(collect); return; }
    if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x);
  };
  collect(project);

  for (const url of urls) {
    const size = dataUrlBytes(url);
    let out = url;
    if (size >= minBytes) {
      const webp = await toWebp(url, maxSide, quality);
      if (webp && dataUrlBytes(webp) < size * 0.9) { out = webp; stats.converted++; }
    }
    done.set(url, out);
    if (!counted.has(url)) { counted.add(url); stats.before += size; stats.after += dataUrlBytes(out); }
  }

  const replace = (v: unknown): unknown => {
    if (typeof v === 'string') return done.get(v) ?? v;
    if (Array.isArray(v)) return v.map(replace);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = replace(x);
      return o;
    }
    return v;
  };
  return { project: replace(project) as GameProject, stats };
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Service worker: cache-first for the game's own files, so a game opened once keeps working offline. */
function serviceWorker(version: string, files: string[]): string {
  return `// IndieForge game: offline cache (generated)
const CACHE = 'indieforge-${version}';
const FILES = ${JSON.stringify(['./', ...files])};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('indieforge-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).catch(() =>
      e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))
  );
});
`;
}

function howToPublish(ru: boolean, title: string): string {
  return ru
    ? `${title} — версия для браузера и телефонов

ITCH.IO
  1. Создайте проект: Kind of project → HTML.
  2. Загрузите этот zip целиком и отметьте «This file will be played in the browser».
  3. Embed options: размер 1280 × 720, включите «Mobile friendly» и «Fullscreen button».

СВОЙ САЙТ
  Распакуйте zip в любую папку сайта (нужен https). Откройте index.html по адресу сайта.
  На телефоне: меню браузера → «Добавить на главный экран» (Android) или «Поделиться → На экран Домой» (iPhone).
  После первого запуска игра работает без интернета.

Сохранения хранятся в браузере игрока, отдельно для каждого сайта.
`
    : `${title} — browser and phone version

ITCH.IO
  1. Create a project: Kind of project → HTML.
  2. Upload this zip as is and tick "This file will be played in the browser".
  3. Embed options: 1280 × 720, enable "Mobile friendly" and "Fullscreen button".

YOUR WEBSITE
  Unzip into any folder of the site (https required) and open index.html at its address.
  On a phone: browser menu → "Add to Home screen" (Android) or "Share → Add to Home Screen" (iPhone).
  After the first start the game works without internet.

Saves are kept in the player's browser, separately for each website.
`;
}

/** Builds the web / PWA folder. Runs in the renderer (needs canvas for icons and image compression). */
export async function buildWebGame(project: GameProject, uiT?: TranslationStrings, opts: WebBuildOptions = {}): Promise<WebBuild> {
  let images: ImageStats = { converted: 0, before: 0, after: 0 };
  let p = project;
  if (opts.compressImages !== false) {
    const r = await compressProjectImages(project, { maxSide: opts.maxSide, quality: opts.quality });
    p = r.project;
    images = r.stats;
  }
  const ui = p.uiSettings || ({} as NonNullable<GameProject['uiSettings']>);
  const title = (p.title || 'Game').trim();
  const slug = slugify(title);
  const accent = ui.dialogueBorderColor || '#2ce8f5';
  const bg = '#0b0f17';

  const icon = async (size: number) =>
    (await makeIconPng(ui.customLogoDataUrl, size)) || makeLetterIconPng(title, accent, size) || '';
  const icons: [string, number][] = [['icons/icon-192.png', 192], ['icons/icon-512.png', 512], ['icons/apple-touch-icon.png', 180]];
  const iconFiles: WebFile[] = [];
  for (const [path, size] of icons) {
    const url = await icon(size);
    if (url) iconFiles.push({ path, content: dataUrlToBytes(url), type: 'image/png' });
  }

  const landscape = (ui.mobileOrientation || 'landscape') === 'landscape';
  const manifest = {
    name: title,
    short_name: title.length > 12 ? title.slice(0, 12).trim() : title,
    start_url: './',
    scope: './',
    display: 'fullscreen',
    orientation: landscape ? 'landscape' : 'any',
    background_color: bg,
    theme_color: bg,
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };

  const head = [
    '<link rel="manifest" href="manifest.webmanifest" />',
    `<meta name="theme-color" content="${bg}" />`,
    '<link rel="icon" type="image/png" href="icons/icon-192.png" />',
    '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />',
    `<meta name="apple-mobile-web-app-title" content="${escAttr(manifest.short_name)}" />`,
  ].join('\n  ');
  // Service workers need https or localhost; on plain http (phone preview over Wi-Fi) the game simply runs online.
  const register = `<script>
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  </script>`;

  let html = buildStandaloneGameHtml(p, uiT);
  // The desktop build allows nothing outside the page; the web build may also load its own manifest, icons and worker.
  html = html.replace(
    /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/,
    (_m, a: string, csp: string, b: string) =>
      a + csp.replace("img-src data:", "img-src 'self' data:").replace(/;\s*$/, '') + "; manifest-src 'self'; worker-src 'self';" + b,
  );
  html = html.replace('</head>', `  ${head}\n</head>`).replace(/<\/body>\s*<\/html>\s*$/, `${register}\n</body>\n</html>`);

  const manifestText = JSON.stringify(manifest, null, 2);
  const files: WebFile[] = [
    { path: 'index.html', content: html, type: 'text/html; charset=utf-8' },
    { path: 'manifest.webmanifest', content: manifestText, type: 'application/manifest+json' },
    ...iconFiles,
  ];
  const cached = files.map((f) => f.path);
  files.push({ path: 'sw.js', content: serviceWorker(hash(html + manifestText), cached), type: 'text/javascript; charset=utf-8' });
  const ru = (p.gameLanguage || 'ru') === 'ru';
  // ASCII name: itch.io and some unzip tools mangle non-Latin file names
  files.push({ path: 'HOW-TO-PUBLISH.txt', content: howToPublish(ru, title), type: 'text/plain; charset=utf-8' });

  return { slug, files, images, htmlBytes: new TextEncoder().encode(html).length };
}

/** The game page for an app shell (Android / iOS): same game, images optionally compressed, no PWA files. */
export async function buildAppGameHtml(project: GameProject, uiT?: TranslationStrings, compress = true): Promise<{ html: string; images: ImageStats }> {
  if (!compress) return { html: buildStandaloneGameHtml(project, uiT), images: { converted: 0, before: 0, after: 0 } };
  const r = await compressProjectImages(project);
  return { html: buildStandaloneGameHtml(r.project, uiT), images: r.stats };
}

/** Zip for itch.io / a website: index.html at the archive root, as itch.io expects. */
export function webBuildZip(build: WebBuild): Uint8Array {
  return buildZipArchive(build.files.map((f) => ({ path: f.path, content: f.content })));
}
