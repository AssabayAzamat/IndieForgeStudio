import type { GameProject } from '../types/game';

/**
 * The step a new game begins with.
 * 1. The step the author marked "▶ Game start" (set by the button or by dragging a card to #1).
 * 2. Story games without a mark: the starting scene's entry step, if it still exists.
 * 3. Otherwise the first card of the storyboard.
 * Top-down RPGs without a mark start on the map (the story then begins from NPCs / triggers).
 * Never returns an id that doesn't exist, so deleting / moving steps can't break the start.
 */
export function gameStartNodeId(
  project: Pick<GameProject, 'plotNodes' | 'scenes' | 'genre' | 'startingSceneId' | 'startNodeId'>,
  sceneId?: string | null,
): string | null {
  const ids = new Set(project.plotNodes.map((n) => n.id));
  if (project.startNodeId && ids.has(project.startNodeId)) return project.startNodeId;
  if (project.genre === 'topdown-rpg') return null;
  const sc =
    (sceneId && project.scenes.find((s) => s.id === sceneId)) ||
    project.scenes.find((s) => s.id === project.startingSceneId) ||
    project.scenes[0];
  if (sc?.entryNodeId && ids.has(sc.entryNodeId)) return sc.entryNodeId;
  return project.plotNodes[0]?.id || null;
}

/** Same rule as source for the exported game (keep in sync with gameStartNodeId). */
export const GAME_START_JS = `function gameStartNodeId(sceneId) {
  const ids = new Set(PROJECT.plotNodes.map(n => n.id));
  if (PROJECT.startNodeId && ids.has(PROJECT.startNodeId)) return PROJECT.startNodeId;
  if (PROJECT.genre === 'topdown-rpg') return null;
  const sc = PROJECT.scenes.find(s => s.id === sceneId) || PROJECT.scenes.find(s => s.id === PROJECT.startingSceneId) || PROJECT.scenes[0];
  if (sc && sc.entryNodeId && ids.has(sc.entryNodeId)) return sc.entryNodeId;
  return (PROJECT.plotNodes[0] && PROJECT.plotNodes[0].id) || null;
}`;

/** Removes every reference to deleted plot steps (scenes, NPCs, triggers, battles, gameplay goals…). */
export function scrubNodeRefs<T>(value: T, dead: Set<string>): T {
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === 'string') return key && /NodeId$/.test(key) && dead.has(v) ? '' : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === 'object') {
      let changed = false;
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const nx = walk(x, k);
        if (nx !== x) changed = true;
        out[k] = nx;
      }
      return changed ? out : v;
    }
    return v;
  };
  return walk(value) as T;
}
