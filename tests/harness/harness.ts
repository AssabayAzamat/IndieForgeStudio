// Test-only page: builds an exported game from a template in a real browser (the exporter needs canvas and Vite raw imports).
// Playwright calls window.__buildGame(template, lang) and gets the standalone game HTML back.
import { createQuestTemplate, createStoryTemplate } from '../../src/data/templates';
import { buildStandaloneGameHtml } from '../../src/utils/exportGameHtml';
import { TRANSLATIONS } from '../../src/i18n/translations';
import { setUiLang } from '../../src/i18n/extra';
import type { GameProject, LanguageCode } from '../../src/types/game';

const TEMPLATES: Record<string, () => GameProject> = { story: createStoryTemplate, quest: createQuestTemplate };

declare global {
  interface Window {
    __buildGame: (template: string, lang?: LanguageCode, ui?: Record<string, unknown>) => string;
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
window.__harnessReady = true;
document.getElementById('status')!.textContent = 'ready';
