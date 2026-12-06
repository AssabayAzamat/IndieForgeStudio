/**
 * Story text variables: `{Игрок}`, `{Hero}`, `{Aria}`, `{Gold}`, `{любая переменная}` inside dialogue,
 * choices, prompts and objective hints. Character names can be changed at runtime (text-input step) —
 * the new name lives in the runtime var `__name_<characterId>`.
 *
 * IMPORTANT: `interpolateText` and `goalMet` are serialized with Function.prototype.toString() into
 * exported games, so they must stay self-contained (no imports, no outer helpers).
 */

export interface TextVarData {
  characters: { id: string; name: string; isPlayer?: boolean }[];
  vars: Record<string, string>;
  varDefs: { id: string; name: string; displayLabel?: string; initialValue?: string }[];
}

export const PLAYER_TOKENS = ['player', 'hero', 'игрок', 'герой'];

export function interpolateText(text: string, data: TextVarData): string {
  if (!text || text.indexOf('{') < 0) return text;
  const norm = (s: unknown) => String(s == null ? '' : s).trim().toLowerCase();
  const nameOf = (c: { id: string; name: string }) => (data.vars && data.vars['__name_' + c.id]) || c.name;
  const chars = data.characters || [];
  return text.replace(/\{([^{}\n]{1,48})\}/g, (m: string, raw: string) => {
    const k = norm(raw);
    if (k === 'player' || k === 'hero' || k === 'игрок' || k === 'герой') {
      const p = chars.find((c) => c.isPlayer) || chars.find((c) => c.id === 'char_hero') || chars[0];
      return p ? nameOf(p) : m;
    }
    const c = chars.find((ch) => norm(ch.name) === k || norm(ch.id) === k);
    if (c) return nameOf(c);
    const v = (data.varDefs || []).find((d) => norm(d.name) === k || norm(d.id) === k || (d.displayLabel && norm(d.displayLabel) === k));
    if (v) {
      const val = data.vars ? data.vars[v.id] : undefined;
      return val != null ? String(val) : v.initialValue != null ? String(v.initialValue) : '';
    }
    return m;
  });
}

/** Display name of a character, honouring a runtime rename. */
export function runtimeCharName(c: { id: string; name: string }, vars: Record<string, string>): string {
  return (vars && vars['__name_' + c.id]) || c.name;
}

/**
 * Is a gameplay objective satisfied?  ctx: { x, y, sceneId, vars, items[], kills, event?: {kind, id} }
 */
export function goalMet(goal: any, ctx: any): boolean {
  if (!goal) return false;
  const cmp = (a: unknown, op: string, b: unknown) => {
    const as = String(a == null ? '' : a);
    const bs = String(b == null ? '' : b);
    const na = Number(as);
    const nb = Number(bs);
    const num = as !== '' && bs !== '' && !isNaN(na) && !isNaN(nb);
    if (op === 'neq') return num ? na !== nb : as !== bs;
    if (op === 'gt') return num ? na > nb : as > bs;
    if (op === 'gte') return num ? na >= nb : as >= bs;
    if (op === 'lt') return num ? na < nb : as < bs;
    if (op === 'lte') return num ? na <= nb : as <= bs;
    return num ? na === nb : as === bs;
  };
  switch (goal.objective) {
    case 'reach': {
      const r = Number(goal.radius || 0);
      return ctx.sceneId === goal.sceneId && Math.abs(ctx.x - Number(goal.x || 0)) <= r && Math.abs(ctx.y - Number(goal.y || 0)) <= r;
    }
    case 'trigger':
      return !!ctx.event && ctx.event.kind === 'trigger' && ctx.event.id === goal.triggerId;
    case 'talk':
      return !!ctx.event && ctx.event.kind === 'talk' && (!goal.characterId || ctx.event.id === goal.characterId);
    case 'defeat':
      return Number(ctx.kills || 0) >= Math.max(1, Number(goal.count || 1));
    case 'collect': {
      if (!goal.itemId) return false;
      const have = (ctx.items || []).filter((i: string) => i === goal.itemId).length + Number((ctx.bag || {})[goal.itemId] || 0);
      return have >= Math.max(1, Number(goal.count || 1)) || ((ctx.items || []).indexOf(goal.itemId) >= 0 && Number(goal.count || 1) <= 1);
    }
    case 'var':
      return !!goal.varId && cmp(ctx.vars ? ctx.vars[goal.varId] : undefined, goal.op || 'eq', goal.value == null ? 'true' : goal.value);
    case 'explore':
      return !!ctx.event && ctx.event.kind === 'exit';
    default:
      return false;
  }
}
