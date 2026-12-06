import type {
  BranchRule,
  ConditionOp,
  CustomCharacterStat,
  GameCharacter,
  GameProject,
  PlotNode,
  StoryVariable,
  VariableOp,
  VariableValueType,
} from '../types/game';

export interface UnifiedVarDef {
  id: string;
  name: string;
  displayLabel: string;
  source: 'variable' | 'character';
  charId?: string;
  charName?: string;
  statId?: string;
  type: VariableValueType;
  initialValue: string;
  maxValue?: string;
  showInHud?: boolean;
  persistent?: boolean;
}

/**
 * Returns a character's effective custom attributes, falling back to legacy RPG stats
 * when customStats has not yet been edited on older projects.
 */
export function getCharacterEffectiveStats(character: GameCharacter): CustomCharacterStat[] {
  if (Array.isArray(character.customStats) && character.customStats.length > 0) {
    return character.customStats;
  }
  const s = character.stats || { hp: 100, speed: 5, attack: 15, startingItems: '' };
  return [
    { id: 'hp', name: 'HP', type: 'number', value: String(s.hp ?? 100), maxValue: String(s.hp ?? 100), showInHud: true },
    { id: 'speed', name: 'Speed', type: 'number', value: String(s.speed ?? 5), showInHud: false },
    { id: 'attack', name: 'Attack', type: 'number', value: String(s.attack ?? 15), showInHud: false },
  ];
}

/** Builds runtime key for a character's custom stat. */
export function makeCharStatKey(charId: string, statId: string): string {
  return `stat:${charId}:${statId}`;
}

/** Lists all story variables and character custom attributes in one unified catalog. */
export function listUnifiedVariables(project: GameProject): UnifiedVarDef[] {
  const result: UnifiedVarDef[] = project.variables.map((v) => ({
    id: v.id,
    name: v.name,
    displayLabel: v.name,
    source: 'variable',
    type: v.type,
    initialValue: v.initialValue,
    showInHud: v.showInHud === true,
    persistent: v.persistent === true,
  }));

  project.characters.forEach((char) => {
    const stats = getCharacterEffectiveStats(char);
    stats.forEach((st) => {
      result.push({
        id: makeCharStatKey(char.id, st.id),
        name: st.name,
        displayLabel: `${char.name} • ${st.name}`,
        source: 'character',
        charId: char.id,
        charName: char.name,
        statId: st.id,
        type: st.type,
        initialValue: st.value,
        maxValue: st.maxValue,
        showInHud: st.showInHud,
      });
    });
  });

  return result;
}

/** Finds a unified variable definition by ID (variable ID or stat:<charId>:<statId>). */
export function findUnifiedVar(project: GameProject, id?: string): UnifiedVarDef | undefined {
  if (!id) return undefined;
  return listUnifiedVariables(project).find((v) => v.id === id);
}

/** Converts a UnifiedVarDef into a StoryVariable-compatible descriptor. */
export function toStoryVarLike(def: UnifiedVarDef): StoryVariable {
  return {
    id: def.id,
    name: def.displayLabel,
    type: def.type,
    initialValue: def.initialValue,
    description: '',
  };
}

/** Initializes flat runtime state containing both story variables and character attributes. */
export function buildInitialRuntimeVars(project: GameProject): Record<string, string> {
  const vars: Record<string, string> = {};
  listUnifiedVariables(project).forEach((v) => {
    vars[v.id] = v.initialValue;
  });
  return vars;
}

/** Evaluates condition using eq/neq/gte/lte/gt/lt across numeric or string/boolean values. */
export function evaluateCondition(
  vars: Record<string, string>,
  varId?: string,
  op: ConditionOp = 'eq',
  expectedValue: string = 'true',
): boolean {
  if (!varId) return true;
  const actualRaw = vars[varId] ?? '';
  const numActual = Number(actualRaw);
  const numExp = Number(expectedValue);
  const bothNumeric =
    actualRaw.trim() !== '' &&
    expectedValue.trim() !== '' &&
    !Number.isNaN(numActual) &&
    !Number.isNaN(numExp);

  switch (op) {
    case 'neq':
      return bothNumeric ? numActual !== numExp : actualRaw !== expectedValue;
    case 'gte':
      return bothNumeric ? numActual >= numExp : actualRaw >= expectedValue;
    case 'lte':
      return bothNumeric ? numActual <= numExp : actualRaw <= expectedValue;
    case 'gt':
      return bothNumeric ? numActual > numExp : actualRaw > expectedValue;
    case 'lt':
      return bothNumeric ? numActual < numExp : actualRaw < expectedValue;
    case 'eq':
    default:
      return bothNumeric ? numActual === numExp : actualRaw === expectedValue;
  }
}

/** Computes the next value after applying set/add/sub/mul/toggle with optional maxValue clamping. */
export function applyVarOperation(
  currentRaw: string,
  op: VariableOp = 'set',
  value: string = '',
  def?: Pick<UnifiedVarDef, 'type' | 'maxValue'>,
): string {
  if (op === 'toggle' || (def?.type === 'boolean' && op !== 'set')) {
    return currentRaw === 'true' ? 'false' : 'true';
  }

  if (op === 'add' || op === 'sub' || op === 'mul') {
    const curNum = Number.isFinite(Number(currentRaw)) ? Number(currentRaw) : 0;
    const delta = Number(value || 0);
    let nextNum = curNum;
    if (op === 'add') nextNum = curNum + (Number.isNaN(delta) ? 0 : delta);
    else if (op === 'sub') nextNum = curNum - (Number.isNaN(delta) ? 0 : delta);
    else nextNum = curNum * (Number.isNaN(delta) ? 1 : delta);

    if (def?.maxValue && def.maxValue.trim() !== '' && !Number.isNaN(Number(def.maxValue))) {
      nextNum = Math.min(Number(def.maxValue), nextNum);
    }
    return String(Number.isInteger(nextNum) ? nextNum : Number(nextNum.toFixed(2)));
  }

  // 'set'
  if (def?.type === 'number') {
    const n = Number(value);
    if (Number.isNaN(n)) return '0';
    if (def.maxValue && def.maxValue.trim() !== '' && !Number.isNaN(Number(def.maxValue))) {
      return String(Math.min(Number(def.maxValue), n));
    }
    return String(n);
  }
  if (def?.type === 'boolean') {
    return value === 'false' ? 'false' : 'true';
  }
  return String(value ?? '');
}

/** Where a "branch" step leads: first matching rule ('rules') or the largest variable ('highest'); otherwise nextNodeId. */
export function resolveBranch(node: PlotNode, vars: Record<string, string>): string | undefined {
  const rules = node.branches || [];
  if (node.branchMode === 'highest') {
    let best: BranchRule | undefined;
    let bestV = -Infinity;
    for (const r of rules) {
      const v = Number(vars[r.varId] ?? '');
      if (r.varId && r.targetNodeId && Number.isFinite(v) && v > bestV) {
        bestV = v;
        best = r;
      }
    }
    return best ? best.targetNodeId : node.nextNodeId;
  }
  for (const r of rules) {
    if (!r.varId || !r.targetNodeId) continue;
    const expected = r.compareVarId ? vars[r.compareVarId] ?? '' : r.value ?? 'true';
    if (evaluateCondition(vars, r.varId, r.op || 'eq', expected)) return r.targetNodeId;
  }
  return node.nextNodeId;
}
