import type { GameCharacter } from '../types/game';
import { ensureCharacterAnimations } from '../utils/pixelSpriteEngine';
import { chibiSheet } from './chibi';

export const SHEET_ROWS = ['idle', 'walk_down', 'walk_up', 'walk_side'] as const;
export const SHEET_FRAMES = 4;

export interface CharacterSheet {
  sheet: HTMLCanvasElement | string;
  rows: number;
  cols: number;
}

const cache = new WeakMap<GameCharacter, CharacterSheet>();

/** True only when a visible custom sprite layer actually contains painted pixels (empty layers don't count). */
export function hasHandDrawnPixels(ch: GameCharacter): boolean {
  return (ch.spriteLayers || []).some((l) => {
    if (l.kind !== 'custom' || l.visible === false) return false;
    const anims = ch.customLayerPixels?.[l.id];
    if (!anims) return false;
    return Object.values(anims).some((frames) => (frames || []).some((grid) => grid.some((row) => row.some((c) => Boolean(c)))));
  });
}

/** 4×4 walking sheet for map characters (custom-art characters get their single image). */
export function characterSheet(ch: GameCharacter): CharacterSheet {
  const hit = cache.get(ch);
  if (hit) return hit;
  let out: CharacterSheet;
  const handDrawn = hasHandDrawnPixels(ch);
  if (ch.mapSprite !== 'pixel' && !handDrawn && ch.avatar) {
    out = { sheet: chibiSheet(ch.avatar), rows: SHEET_ROWS.length, cols: SHEET_FRAMES };
  } else if (ch.avatarMode === 'custom' && ch.customImageDataUrl && !ch.pixelAnimations) {
    out = { sheet: ch.customImageDataUrl, rows: 1, cols: 1 };
  } else {
    const anims = ensureCharacterAnimations(ch);
    const size = anims.idle?.[0]?.length || 16;
    const c = document.createElement('canvas');
    c.width = size * SHEET_FRAMES;
    c.height = size * SHEET_ROWS.length;
    const g = c.getContext('2d')!;
    SHEET_ROWS.forEach((key, row) => {
      const frames = anims[key]?.length ? anims[key] : anims.idle;
      for (let f = 0; f < SHEET_FRAMES; f++) {
        const grid = frames[f % frames.length];
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            const col = grid?.[y]?.[x];
            if (col) {
              g.fillStyle = col;
              g.fillRect(f * size + x, row * size + y, 1, 1);
            }
          }
      }
    });
    out = { sheet: c, rows: SHEET_ROWS.length, cols: SHEET_FRAMES };
  }
  cache.set(ch, out);
  return out;
}

/** Sheet row for a facing direction: 0 idle, 1 down, 2 up, 3 side. */
export function rowFor(anim: string): number {
  return anim === 'walk_down' ? 1 : anim === 'walk_up' ? 2 : anim === 'walk_side' ? 3 : 0;
}
