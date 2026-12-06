import type { GameProject, LanguageCode } from '../types/game';
import { createBlankProject } from '../data/starterProject';
import { createQuestTemplate, createStoryTemplate } from '../data/templates';
import { getUiLang, setUiLang } from '../i18n/extra';

const LANGS: LanguageCode[] = ['ru', 'en', 'zh', 'ja', 'ko'];
type Row = Partial<Record<LanguageCode, string>>;
let table: Map<string, Row> | null = null;

const skipKey = (k: string) => k === 'id' || /Id$|Ids$|dataUrl|DataUrl|color|Color|^x$|^y$/.test(k);

/** Every starter text of the blank projects and templates, in all five languages (built once). */
function buildTable(): Map<string, Row> {
  const prev = getUiLang();
  const per: Record<string, GameProject[]> = {};
  try {
    for (const l of LANGS) {
      setUiLang(l);
      per[l] = [createBlankProject('visual-novel'), createBlankProject('topdown-rpg'), createStoryTemplate(), createQuestTemplate()];
    }
  } finally {
    setUiLang(prev);
  }
  const rows = new Map<string, Row>();
  const walk = (vals: Record<string, unknown>) => {
    const sample = vals.ru;
    if (typeof sample === 'string') {
      const row: Row = {};
      for (const l of LANGS) if (typeof vals[l] === 'string') row[l] = vals[l] as string;
      if (new Set(Object.values(row)).size > 1) for (const v of Object.values(row)) if (v && v.trim()) rows.set(v, row);
      return;
    }
    if (Array.isArray(sample)) {
      sample.forEach((_, i) => walk(Object.fromEntries(LANGS.map((l) => [l, (vals[l] as unknown[] | undefined)?.[i]]))));
      return;
    }
    if (sample && typeof sample === 'object') {
      for (const k of Object.keys(sample)) {
        if (skipKey(k)) continue;
        walk(Object.fromEntries(LANGS.map((l) => [l, (vals[l] as Record<string, unknown> | undefined)?.[k]])));
      }
    }
  };
  per.ru.forEach((_, i) => walk(Object.fromEntries(LANGS.map((l) => [l, per[l][i]]))));
  return rows;
}

/** Rewrites untouched starter texts (names, first lines, scene names…) into `to`. Texts the author wrote stay. */
export function relocalizeStarterTexts(project: GameProject, to: LanguageCode): GameProject {
  if (!table) table = buildTable();
  const t = table;
  const conv = (v: unknown, key = ''): unknown => {
    if (typeof v === 'string') return t.get(v)?.[to] ?? v;
    if (Array.isArray(v)) return v.map((x) => conv(x, key));
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = skipKey(k) || k === 'gameTranslations' || k === 'gameRules' ? x : conv(x, k);
      return o;
    }
    return v;
  };
  return conv(project) as GameProject;
}
