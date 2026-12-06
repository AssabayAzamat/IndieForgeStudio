// Test-only page: builds an exported game from a template in a real browser (the exporter needs canvas and Vite raw imports).
// Playwright calls window.__buildGame(template, lang) and gets the standalone game HTML back.
import { createQuestTemplate, createStoryTemplate } from '../../src/data/templates';
import { buildStandaloneGameHtml } from '../../src/utils/exportGameHtml';
import { TRANSLATIONS } from '../../src/i18n/translations';
import { setUiLang } from '../../src/i18n/extra';
import { buildWebGame } from '../../src/utils/webExport';
import type { GameProject, LanguageCode } from '../../src/types/game';

const TEMPLATES: Record<string, () => GameProject> = { story: createStoryTemplate, quest: createQuestTemplate };

interface WebBuildOut {
  files: { path: string; type: string; base64: string }[];
  images: { converted: number; before: number; after: number };
}

/** A 1600×900 noisy gradient: behaves like a painted background / photo for the compressor. */
function bigPhoto(): string {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 900;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 1600, 900);
  grd.addColorStop(0, '#1d2b53');
  grd.addColorStop(1, '#ff77a8');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1600, 900);
  const img = g.getImageData(0, 0, 1600, 900);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 40;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

const toBase64 = (c: string | Uint8Array) => {
  const bytes = typeof c === 'string' ? new TextEncoder().encode(c) : c;
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

declare global {
  interface Window {
    __buildGame: (template: string, lang?: LanguageCode, ui?: Record<string, unknown>) => string;
    __buildWebGame: (template: string, opts?: { lang?: LanguageCode; compress?: boolean; bigPhoto?: boolean }) => Promise<WebBuildOut>;
    __harnessReady: boolean;
  }
}

window.__buildGame = (template, lang = 'en', ui) => {
  const make = TEMPLATES[template];
  if (!make) throw new Error('unknown template: ' + template);
  setUiLang(lang);
  const base = make();
  const project = { ...base, gameLanguage: lang, uiSettings: { ...(base.uiSettings || {}), ...(ui || {}) } } as GameProject;
  return buildStandaloneGameHtml(project, TRANSLATIONS[lang]);
};
window.__buildWebGame = async (template, opts = {}) => {
  const lang = opts.lang || 'en';
  setUiLang(lang);
  const base = TEMPLATES[template]();
  let project = { ...base, gameLanguage: lang } as GameProject;
  if (opts.bigPhoto) {
    const photo = bigPhoto();
    project = { ...project, scenes: project.scenes.map((sc) => ({ ...sc, visualMode: 'custom' as const, customImageDataUrl: photo })) } as GameProject;
  }
  const build = await buildWebGame(project, TRANSLATIONS[lang], { compressImages: opts.compress !== false });
  return { images: build.images, files: build.files.map((f) => ({ path: f.path, type: f.type, base64: toBase64(f.content) })) };
};
window.__harnessReady = true;
document.getElementById('status')!.textContent = 'ready';
