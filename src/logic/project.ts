import type { GameProject } from '../types/game';
import type { GameRules } from '../types/rules';
import { builtinRuleItems, normalizeRules } from './defaults';
import { getUiLang } from '../i18n/extra';
import type { LogicItemInfo } from './engine';

/** The project's rules with defaults filled in (projects created before the logic page). */
/** Language of the game's built-in texts: the chosen game language, otherwise the editor UI language. */
export function contentLang(project: Pick<GameProject, 'gameLanguage'>) {
  return project.gameLanguage || getUiLang();
}

/**
 * `lang` = which language the untouched starter texts are shown in. The editor passes its UI language
 * (the author reads them); playtest and export use the game language (the player reads them).
 */
export function projectRules(project: GameProject, lang?: ReturnType<typeof contentLang>): GameRules {
  const r = normalizeRules(project.gameRules, lang || contentLang(project));
  if (!project.gameRules) {
    r.enabled = project.genre === 'topdown-rpg' || (project.plotNodes || []).some((n) => n.type === 'gameplay');
    // A story game that merely contains map challenges should not get RPG XP pop-ups out of the box.
    if (project.genre !== 'topdown-rpg') r.xpRules = [];
  }
  return r;
}

/** Items usable by the logic: project items + the built-in starter items. */
export function logicItemList(project: Pick<GameProject, 'items'> & Partial<Pick<GameProject, 'gameLanguage'>>, lang?: ReturnType<typeof contentLang>): LogicItemInfo[] {
  const own = (project.items || []).map((i) => ({ id: i.id, name: i.name, icon: i.icon, description: i.description, linkedFlagId: i.linkedFlagId }));
  return [...own, ...builtinRuleItems(lang || contentLang(project)).filter((b) => !own.some((o) => o.id === b.id))];
}
