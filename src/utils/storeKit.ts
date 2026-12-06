import type { GameProject, StoreListing } from '../types/game';
import { tl } from '../i18n/extra';
import { createQuestTemplate, createStoryTemplate } from '../data/templates';
import { makeIconPng, makeLetterIconPng } from './steamExport';
import { dataUrlToBytes, slugify } from './webExport';
import { iosIcon } from './androidExport';
import { buildZipArchive } from './zipBuilder';

// Release → "Publish in stores": a pre-flight check against the usual store rejections (template spam,
// missing texts / policy), and a kit with every store image size, the store texts and a privacy policy.

export type CheckLevel = 'ok' | 'warn' | 'fail';
export interface PublishCheck {
  id: string;
  level: CheckLevel;
  label: string;
  hint?: string;
}

const words = (s?: string) => (s || '').split(/\s+/).filter(Boolean).length;
const isData = (s?: string) => !!s && s.startsWith('data:image');

function templateTitles(): string[] {
  const out = new Set<string>(['Свет в башне', 'Light in the Tower', 'Фонарь Бориса', 'Boris’s Lantern', 'New Game', 'Новая игра', 'Untitled', 'My Game']);
  try { out.add(createStoryTemplate().title); out.add(createQuestTemplate().title); } catch { /* ignore */ }
  return [...out].map((t) => t.trim().toLowerCase());
}

/** Images the author made or uploaded (not built-in art). */
export function customArtCount(p: GameProject): number {
  let n = 0;
  for (const c of p.characters || []) if (isData(c.faceImageDataUrl) || isData(c.customImageDataUrl)) n++;
  for (const s of p.scenes || []) if (isData(s.customImageDataUrl) || isData(s.paintedDataUrl)) n++;
  for (const a of p.assets || []) if (isData((a as { imageDataUrl?: string }).imageDataUrl)) n++;
  return n;
}

export function plotWords(p: GameProject): number {
  let n = 0;
  for (const node of p.plotNodes || []) {
    n += words(node.text);
    for (const c of (node as { choices?: { text?: string }[] }).choices || []) n += words(c.text);
  }
  return n;
}

export function publishChecks(p: GameProject): PublishCheck[] {
  const L = p.storeListing || {};
  const checks: PublishCheck[] = [];
  const add = (id: string, level: CheckLevel, label: string, hint?: string) => checks.push({ id, level, label, hint });
  const title = (p.title || '').trim();
  add('title', title && !templateTitles().includes(title.toLowerCase()) ? 'ok' : 'fail',
    tl('Своё название игры', 'Your own game title'),
    tl('Название из шаблона магазины считают спамом. Поменяйте его в «Главной».', 'Stores treat template titles as spam. Change it on the Dashboard.'));
  add('icon', isData(p.uiSettings?.customLogoDataUrl) ? 'ok' : 'warn',
    tl('Своя иконка (логотип)', 'Your own icon (logo)'),
    tl('Сейчас иконка — буква на цветном фоне. Загрузите логотип в «Интерфейс и меню».', 'The icon is a letter on a colour. Upload a logo in "UI & menus".'));
  const art = customArtCount(p);
  add('art', art >= 5 ? 'ok' : art >= 2 ? 'warn' : 'fail',
    tl('Свой арт: {0} картинок', 'Your own art: {0} images').replace('{0}', String(art)),
    tl('Apple и Google отклоняют игры только со встроенной графикой (правило 4.3 «спам»). Нужно хотя бы 5 своих картинок: персонажи, фоны.', 'Apple and Google reject games made only of built-in art (guideline 4.3 "spam"). Aim for at least 5 images of your own: characters, backgrounds.'));
  const w = plotWords(p);
  const steps = (p.plotNodes || []).length;
  add('content', w >= 3000 && steps >= 30 ? 'ok' : w >= 800 ? 'warn' : 'fail',
    tl('Содержание: {0} слов, {1} шагов', 'Content: {0} words, {1} steps').replace('{0}', String(w)).replace('{1}', String(steps)),
    tl('Слишком короткие игры отклоняют как «минимальную функциональность». Ориентир: от 3000 слов и 30 шагов сюжета.', 'Very short games get rejected for "minimum functionality". Aim for 3000+ words and 30+ plot steps.'));
  const sd = (L.shortDescription || '').trim();
  add('short', sd.length >= 10 && sd.length <= 80 ? 'ok' : 'fail',
    tl('Краткое описание ({0}/80)', 'Short description ({0}/80)').replace('{0}', String(sd.length)),
    tl('Одна фраза о игре, до 80 символов.', 'One sentence about the game, up to 80 characters.'));
  const fd = (L.fullDescription || '').trim();
  add('full', fd.length >= 200 && fd.length <= 4000 ? 'ok' : 'fail',
    tl('Полное описание ({0}/4000)', 'Full description ({0}/4000)').replace('{0}', String(fd.length)),
    tl('От 200 символов: о чём игра, что делает игрок, сколько концовок.', '200+ characters: what the game is about, what the player does, how many endings.'));
  add('email', /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(L.contactEmail || '') ? 'ok' : 'fail',
    tl('Почта для связи', 'Contact e-mail'),
    tl('Её требуют Google Play и App Store; она же попадёт в политику конфиденциальности.', 'Google Play and the App Store require it; it also goes into the privacy policy.'));
  add('dev', (L.developerName || p.author || '').trim() ? 'ok' : 'warn',
    tl('Имя разработчика или студии', 'Developer or studio name'));
  const endings = (p.plotNodes || []).filter((n) => n.type === 'ending').length;
  add('ending', endings > 0 ? 'ok' : 'warn', tl('Есть концовка', 'Has an ending'), tl('Добавьте шаг «Концовка», чтобы игру можно было пройти.', 'Add an "Ending" step so the game can be finished.'));
  return checks;
}

// ── images ─────────────────────────────────────────────────────────────────────────────────────────
function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function backgroundUrl(p: GameProject): string | undefined {
  const scene = p.scenes?.find((s) => s.id === p.titleBgSceneId) || p.scenes?.find((s) => isData(s.customImageDataUrl) || isData(s.paintedDataUrl));
  return p.uiSettings?.customMenuBgDataUrl || scene?.customImageDataUrl || scene?.paintedDataUrl;
}

function cover(g: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight = 800) {
  let s = size;
  do { g.font = `${weight} ${s}px system-ui, "Segoe UI", sans-serif`; s -= 2; } while (g.measureText(text).width > maxW && s > 8);
}

/** A store capsule / banner: background art (or the accent colour), darkened, the title on top. */
async function capsule(p: GameProject, w: number, h: number, opts: { title?: boolean; transparent?: boolean } = {}): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  if (!opts.transparent) {
    const accent = p.uiSettings?.dialogueBorderColor || p.accentColor || '#2ce8f5';
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0b0f17');
    grad.addColorStop(1, accent);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    const bg = backgroundUrl(p);
    const img = bg ? await loadImage(bg) : null;
    if (img) cover(g, img, w, h);
    const shade = g.createLinearGradient(0, h * 0.35, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.7)');
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
  }
  if (opts.title !== false) {
    const logo = isData(p.uiSettings?.customLogoDataUrl) && opts.transparent ? await loadImage(p.uiSettings!.customLogoDataUrl!) : null;
    if (logo) {
      const k = Math.min((w * 0.8) / logo.width, (h * 0.8) / logo.height);
      g.drawImage(logo, (w - logo.width * k) / 2, (h - logo.height * k) / 2, logo.width * k, logo.height * k);
    } else {
      const title = p.title || 'Game';
      fitText(g, title, w * 0.86, Math.round(h * (opts.transparent ? 0.22 : 0.16)));
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.8)';
      g.shadowBlur = Math.round(h * 0.03);
      g.fillStyle = '#ffffff';
      g.fillText(title, w / 2, opts.transparent ? h / 2 : h * 0.78);
    }
  }
  return dataUrlToBytes(c.toDataURL('image/png'));
}

async function squareIcon(p: GameProject, size: number): Promise<Uint8Array | null> {
  const url = (await makeIconPng(p.uiSettings?.customLogoDataUrl, size)) || makeLetterIconPng(p.title || 'Game', p.uiSettings?.dialogueBorderColor || '#2ce8f5', size);
  return url ? dataUrlToBytes(url) : null;
}

/** Image sizes each store asks for (2026). */
export const STORE_IMAGES: { file: string; w: number; h: number; store: string; note: string; transparent?: boolean; title?: boolean }[] = [
  { file: 'google-play/feature-graphic-1024x500.png', w: 1024, h: 500, store: 'Google Play', note: 'Feature graphic (required)' },
  { file: 'steam/header-capsule-920x430.png', w: 920, h: 430, store: 'Steam', note: 'Header capsule' },
  { file: 'steam/small-capsule-462x174.png', w: 462, h: 174, store: 'Steam', note: 'Small capsule' },
  { file: 'steam/main-capsule-1232x706.png', w: 1232, h: 706, store: 'Steam', note: 'Main capsule' },
  { file: 'steam/vertical-capsule-748x896.png', w: 748, h: 896, store: 'Steam', note: 'Vertical capsule' },
  { file: 'steam/library-capsule-600x900.png', w: 600, h: 900, store: 'Steam', note: 'Library capsule' },
  { file: 'steam/library-hero-3840x1240.png', w: 3840, h: 1240, store: 'Steam', note: 'Library hero (no text)', title: false },
  { file: 'steam/library-logo-1280x720.png', w: 1280, h: 720, store: 'Steam', note: 'Library logo (transparent)', transparent: true },
  { file: 'itch-io/cover-630x500.png', w: 630, h: 500, store: 'itch.io', note: 'Cover image' },
];

// ── texts ──────────────────────────────────────────────────────────────────────────────────────────
export function privacyPolicyHtml(p: GameProject): string {
  const L = p.storeListing || {};
  const dev = (L.developerName || p.author || 'The developer').replace(/[<>&]/g, '');
  const email = (L.contactEmail || '').replace(/[<>&]/g, '');
  const title = (p.title || 'Game').replace(/[<>&]/g, '');
  const date = new Date().toISOString().slice(0, 10);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — Privacy Policy</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#222}h1{font-size:26px}h2{font-size:19px;margin-top:28px}</style>
</head><body>
<h1>${title} — Privacy Policy</h1>
<p>Last updated: ${date}</p>
<p>${title} ("the game") is made by ${dev}. This policy explains what the game does with your data.</p>
<h2>Data we collect</h2>
<p><b>None.</b> The game does not collect, store on our servers, or share any personal data. It has no accounts, no analytics, no advertising and no tracking, and it does not use the internet while you play.</p>
<h2>Data stored on your device</h2>
<p>Your save games and settings (for example volume and language) are stored only on your own device. If you play through Steam, iCloud or Google backup, those services may copy these files according to their own privacy policies. Deleting the game deletes this data.</p>
<h2>Children</h2>
<p>The game does not knowingly collect any information from anyone, including children under 13.</p>
<h2>Changes</h2>
<p>If the game ever starts handling personal data, this page will be updated before that version is released.</p>
<h2>Contact</h2>
<p>${dev}${email ? ` — <a href="mailto:${email}">${email}</a>` : ''}</p>
<hr>
<h1>Политика конфиденциальности</h1>
<p>Игра «${title}» (разработчик: ${dev}) не собирает и не передаёт никаких персональных данных: в ней нет аккаунтов, аналитики, рекламы и отслеживания, во время игры она не использует интернет. Сохранения и настройки хранятся только на вашем устройстве. Вопросы: ${email || dev}.</p>
</body></html>
`;
}

function ratingText(r: StoreListing['rating'] = {}): string {
  const yes = (b?: boolean) => (b ? 'Yes' : 'No');
  return `AGE RATING QUESTIONNAIRE (IARC — Google Play, Steam; Apple — App Store Connect)
  Violence: ${r.violence === 'realistic' ? 'Realistic violence' : r.violence === 'cartoon' ? 'Cartoon / fantasy violence' : 'None'}
  Fear / horror themes: ${yes(r.scary)}
  Romance / sexual themes: ${yes(r.romance)}
  Crude language: ${yes(r.language)}
  Simulated gambling: ${yes(r.gambling)}
  User interaction / chat: No      Shares location: No      In-app purchases: No      Ads: No
  Collects personal data: No (see privacy-policy.html)`;
}

export function storeListingText(p: GameProject, checks: PublishCheck[]): string {
  const L = p.storeListing || {};
  const mark = (l: CheckLevel) => (l === 'ok' ? '[ok]  ' : l === 'warn' ? '[!]   ' : '[FIX] ');
  return `${p.title}
${'='.repeat(Math.min(60, (p.title || '').length || 4))}

SHORT DESCRIPTION (Google Play ≤ 80, App Store subtitle ≤ 30, Steam short ≤ 300)
${L.shortDescription || ''}

FULL DESCRIPTION (≤ 4000)
${L.fullDescription || ''}

DEVELOPER: ${L.developerName || p.author || ''}
CONTACT:   ${L.contactEmail || ''}
WEBSITE:   ${L.website || ''}
VERSION:   ${p.buildVersion || '1.0.0'}
CATEGORY:  Games → ${p.genre === 'topdown-rpg' ? 'Role Playing' : 'Adventure / Visual novel'}

${ratingText(L.rating)}

PRE-FLIGHT CHECK
${checks.map((c) => `  ${mark(c.level)}${c.label}${c.level !== 'ok' && c.hint ? `\n        ${c.hint}` : ''}`).join('\n')}

SCREENSHOTS (take them in "Test game" → 📷, or with your OS screenshot tool)
  Google Play: 2–8 per device type, 16:9, at least 1080 px on the short side for phones.
  App Store:   iPhone 6.9" (1320×2868 or 2868×1320) and iPad 13" (2064×2752 or 2752×2064), 1–10 each.
  Steam:       at least 5, 1920×1080.

PRIVACY POLICY
  Put privacy-policy.html on any public page (itch.io page, GitHub Pages, your site) and paste the link
  into Google Play Console → App content and App Store Connect → App Privacy.
`;
}

/** Everything for the store pages in one zip. */
export async function buildStoreKit(p: GameProject): Promise<{ zip: Uint8Array; name: string }> {
  const files: { path: string; content: string | Uint8Array }[] = [];
  const icon512 = await squareIcon(p, 512);
  if (icon512) files.push({ path: 'google-play/icon-512.png', content: icon512 });
  const icon1024 = await iosIcon(p);
  if (icon1024) files.push({ path: 'app-store/icon-1024.png', content: icon1024 });
  const steamIcon = await squareIcon(p, 184);
  if (steamIcon) files.push({ path: 'steam/community-icon-184.png', content: steamIcon });
  for (const im of STORE_IMAGES) files.push({ path: im.file, content: await capsule(p, im.w, im.h, { title: im.title, transparent: im.transparent }) });
  const checks = publishChecks(p);
  files.push({ path: 'store-listing.txt', content: storeListingText(p, checks) });
  files.push({ path: 'privacy-policy.html', content: privacyPolicyHtml(p) });
  return { zip: buildZipArchive(files), name: `${slugify(p.title || 'game') || 'game'}-store-kit` };
}
