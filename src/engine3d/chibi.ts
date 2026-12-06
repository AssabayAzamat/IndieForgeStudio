/**
 * Procedural 32×32 chibi walking sprites (4 directions × 4 frames) built from a character's avatar
 * settings: big expressive head, shaded hair with highlights, eyes with catch-lights, outfit styles,
 * accessories and a soft dark outline. Used for characters on 2.5D/3D maps.
 */
import type { CharacterAvatarConfig } from '../types/game';

const S = 32;
type Grid = (string | null)[][];

function hex(c: string): [number, number, number] {
  const h = (c || '#888888').replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((q) => q + q).join('') : h.slice(0, 6), 16) || 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function sh(c: string, k: number): string {
  const [r, g, b] = hex(c);
  const f = (x: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? x + (255 - x) * k : x * (1 + k))));
  return '#' + [f(r), f(g), f(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** Hue-shifted shadow (cooler, more saturated) — reads better than plain darkening. */
function shadow(c: string, k = 0.28): string {
  const [r, g, b] = hex(c);
  const mixc = (x: number, y: number) => Math.round(x * (1 - k) + y * k);
  return '#' + [mixc(r, 40), mixc(g, 30), mixc(b, 90)].map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, '0')).join('');
}

type Dir = 'down' | 'up' | 'side';

function frame(av: CharacterAvatarConfig, dir: Dir, f: number, walking: boolean): Grid {
  const g: Grid = Array.from({ length: S }, () => Array<string | null>(S).fill(null));
  const rect = (x: number, y: number, w: number, h: number, c: string | null) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (yy >= 0 && yy < S && xx >= 0 && xx < S) g[yy][xx] = c;
  };
  const px = (x: number, y: number, c: string | null) => rect(x, y, 1, 1, c);

  const skin = av.skinTone || '#f2c9a0';
  const skinD = shadow(skin, 0.22);
  const hair = av.hairColor || '#4a3020';
  const hairD = shadow(hair, 0.35);
  const hairL = sh(hair, 0.35);
  const out = av.outfitColor || '#4f6bd8';
  const outD = shadow(out, 0.32);
  const outL = sh(out, 0.22);
  const acc = av.accentColor || '#f5c542';
  const eye = av.eyeColor || '#2b4c8c';
  const style = av.outfitStyle || 'casual';
  const hs = av.hairStyle || 'short';
  const pants = style === 'robe' ? outD : style === 'armor' ? '#5b6474' : sh(out, -0.55);
  const shoes = '#4a3426';

  // walk cycle: frames 1 & 3 are passing poses (body bobs up), 0 & 2 contact poses
  const bob = walking && (f === 1 || f === 3) ? -1 : 0;
  const stride = walking ? (f === 0 ? 1 : f === 2 ? -1 : 0) : 0;
  const breath = !walking && f === 2 ? 1 : 0; // idle breathing

  const longBack = hs === 'long' || (hs === 'bob' && dir === 'up');
  // ── back hair (behind body) ──
  if (longBack) {
    const end = hs === 'long' ? 26 : 20;
    rect(8, 10 + bob, 16, end - 10, hairD);
    rect(9, 10 + bob, 14, end - 11, hair);
  }
  // cape for cloak (behind)
  if (style === 'cloak' && dir !== 'up') rect(9, 18 + bob, 14, 10, outD);

  // ── legs ──
  if (dir === 'side') {
    const a = stride; // -1..1
    rect(14 + a * 2, 26 + bob, 3, 4 - Math.abs(bob), pants);
    rect(15 - a * 2, 26 + bob, 3, 4 - Math.abs(bob), sh(pants, -0.15));
    rect(14 + a * 2, 30, 4, 2, shoes);
    rect(15 - a * 2, 30, 4, 2, sh(shoes, -0.2));
  } else {
    const l = stride > 0 ? -1 : 0;
    const r = stride < 0 ? -1 : 0;
    rect(12, 26 + bob, 3, 4 + l - bob, pants);
    rect(17, 26 + bob, 3, 4 + r - bob, sh(pants, -0.12));
    rect(11, 30 + l, 4, 2 - l, shoes);
    rect(17, 30 + r, 4, 2 - r, shoes);
  }

  // ── body ──
  const by = 18 + bob + breath;
  const bodyX = dir === 'side' ? 11 : 10;
  const bodyW = dir === 'side' ? 10 : 12;
  const bodyH = style === 'robe' ? 11 : 8;
  rect(bodyX, by, bodyW, bodyH - breath, out);
  rect(bodyX + bodyW - 2, by, 2, bodyH - breath, outD); // shaded side
  rect(bodyX, by, 1, bodyH - breath, outL);
  if (style === 'robe') {
    rect(bodyX - 1, by + 6, bodyW + 2, 5 - breath, out);
    rect(bodyX + bodyW - 1, by + 6, 2, 5 - breath, outD);
    rect(bodyX + Math.floor(bodyW / 2) - 1, by + 1, 2, bodyH - 1, acc); // trim
  } else if (style === 'armor') {
    rect(bodyX + 1, by + 1, bodyW - 2, 3, sh('#c8d0dc', 0));
    rect(bodyX + 1, by + 3, bodyW - 2, 1, '#8a94a6');
    rect(bodyX - 1, by, 3, 2, '#c8d0dc'); // pauldrons
    rect(bodyX + bodyW - 2, by, 3, 2, '#a3adbd');
    rect(bodyX, by + 6, bodyW, 1, acc);
  } else if (style === 'jacket') {
    if (dir === 'down') rect(bodyX + 4, by + 1, 4, bodyH - 2, acc);
    rect(bodyX, by + bodyH - 1, bodyW, 1, outD);
  } else if (style === 'cloak') {
    rect(bodyX, by, bodyW, 2, outD);
    if (dir === 'down') px(bodyX + bodyW / 2, by + 1, acc);
  } else {
    rect(bodyX, by + 5, bodyW, 1, acc); // belt
    if (dir === 'down') px(bodyX + bodyW / 2, by + 5, sh(acc, 0.4));
  }
  // collar / neck
  if (dir !== 'up') rect(14, by - 1, 4, 1, skinD);

  // ── arms ──
  const swing = walking ? stride : 0;
  if (dir === 'side') {
    rect(15 - swing * 2, by + 1, 3, 5, outD);
    rect(15 - swing * 2, by + 6, 3, 2, skin);
  } else {
    rect(8, by + 1 + swing, 2, 5, outL);
    rect(22, by + 1 - swing, 2, 5, outD);
    rect(8, by + 6 + swing, 2, 2, skin);
    rect(22, by + 6 - swing, 2, 2, skinD);
  }
  if (av.accessory === 'scarf') {
    rect(bodyX, by - 1, bodyW, 2, acc);
    if (dir !== 'up') rect(bodyX + 2, by + 1, 2, 3, sh(acc, -0.2));
  }

  // ── head ──
  const hy = 3 + bob;
  const headX = 8;
  const headW = 16;
  // rounded skull
  rect(headX + 2, hy + 3, headW - 4, 1, skin);
  rect(headX + 1, hy + 4, headW - 2, 1, skin);
  rect(headX, hy + 5, headW, 9, skin);
  rect(headX + 1, hy + 14, headW - 2, 1, skin);
  rect(headX + 3, hy + 15, headW - 6, 1, skin);
  rect(headX + headW - 2, hy + 6, 2, 8, skinD);
  rect(headX + 3, hy + 15, headW - 6, 1, skinD);

  if (dir === 'down' || dir === 'side') {
    const blink = !walking && f === 3;
    const eyes = dir === 'down' ? [11, 18] : [18];
    for (const ex of eyes) {
      if (blink) {
        rect(ex, hy + 11, 3, 1, sh(eye, -0.5));
        continue;
      }
      rect(ex, hy + 9, 3, 1, '#2a1a22'); // lash line
      rect(ex, hy + 10, 3, 3, eye);
      rect(ex, hy + 12, 3, 1, sh(eye, -0.35));
      px(ex + (dir === 'side' ? 1 : 0), hy + 10, '#ffffff'); // catch-light
      px(ex + 2, hy + 11, sh(eye, 0.45));
    }
    // brows
    for (const ex of eyes) rect(ex, hy + 8, 3, 1, hairD);
    // mouth & blush
    if (dir === 'down') {
      rect(15, hy + 14, 2, 1, sh(skin, -0.38));
      px(10, hy + 13, '#f49aa5');
      px(21, hy + 13, '#f49aa5');
    } else {
      px(21, hy + 14, sh(skin, -0.38));
      px(17, hy + 13, '#f49aa5');
    }
    if (av.accessory === 'glasses') {
      for (const ex of eyes) {
        rect(ex - 1, hy + 9, 5, 1, '#3b3b48');
        rect(ex - 1, hy + 13, 5, 1, '#3b3b48');
        rect(ex - 1, hy + 9, 1, 5, '#3b3b48');
        rect(ex + 3, hy + 9, 1, 5, '#3b3b48');
      }
      if (dir === 'down') rect(14, hy + 10, 4, 1, '#3b3b48');
    } else if (av.accessory === 'visor') {
      rect(dir === 'side' ? 15 : 9, hy + 9, dir === 'side' ? 9 : 14, 3, '#38e1f0');
      rect(dir === 'side' ? 15 : 9, hy + 9, dir === 'side' ? 9 : 14, 1, '#bff7ff');
    }
  }

  // ── hair ──
  if (hs === 'hood') {
    const hood = outD;
    rect(headX - 1, hy + 1, headW + 2, 6, hood);
    rect(headX - 1, hy + 7, 3, 10, hood);
    rect(headX + headW - 2, hy + 7, 3, 10, hood);
    rect(headX + 1, hy, headW - 2, 1, hood);
    rect(headX + 2, hy + 2, headW - 4, 1, sh(hood, 0.18));
    if (dir === 'up') rect(headX - 1, hy + 1, headW + 2, 16, hood);
    if (dir === 'side') rect(headX - 1, hy + 1, 9, 16, hood);
  } else if (hs !== 'none') {
    // cap
    rect(headX + 2, hy + 1, headW - 4, 1, hair);
    rect(headX + 1, hy + 2, headW - 2, 1, hair);
    rect(headX, hy + 3, headW, 4, hair);
    rect(headX - 1, hy + 4, 1, 3, hair);
    rect(headX + headW, hy + 4, 1, 3, hairD);
    rect(headX + 3, hy + 2, 5, 1, hairL); // highlight arc
    rect(headX + 2, hy + 3, 2, 1, hairL);
    rect(headX + headW - 3, hy + 3, 3, 4, hairD);
    if (dir === 'up') {
      rect(headX, hy + 3, headW, 13, hair);
      rect(headX + headW - 3, hy + 3, 3, 13, hairD);
      rect(headX + 4, hy + 5, 6, 1, hairL);
      for (const sx of [11, 15, 19]) rect(sx, hy + 8, 1, 7, hairD); // strands
      for (let x = headX; x < headX + headW; x++) if (x % 3 === 0) px(x, hy + 16, x > headX + headW - 4 ? hairD : hair);
    } else if (dir === 'down') {
      // bangs with jagged edge
      for (let x = headX; x < headX + headW; x++) {
        const len = [2, 3, 2, 1, 3, 2, 3, 1, 2, 3, 1, 3, 2, 1, 3, 2][x - headX];
        rect(x, hy + 7, 1, len, x > headX + headW - 4 ? hairD : hair);
      }
      // side locks
      const side = hs === 'short' || hs === 'spiky' ? 5 : hs === 'bob' ? 9 : 12;
      rect(headX - 1, hy + 5, 2, side, hair);
      rect(headX + headW - 1, hy + 5, 2, side, hairD);
    } else {
      // side view: hair covers the back of the head
      rect(headX, hy + 3, 8, hs === 'short' || hs === 'spiky' ? 9 : 12, hair);
      rect(headX, hy + 3, 2, 10, hairD);
      for (let x = headX + 8; x < headX + headW; x++) rect(x, hy + 7, 1, x % 2 ? 2 : 1, hair);
      if (hs === 'long') rect(headX - 1, hy + 10, 6, 12, hair);
      if (hs === 'bob') rect(headX - 1, hy + 10, 6, 5, hair);
    }
    if (hs === 'spiky') {
      for (const sx of [9, 13, 17, 21]) {
        px(sx, hy - 1, hair);
        rect(sx - 1, hy, 3, 1, hair);
      }
      px(13, hy - 1, hairL);
    }
  }
  // headwear
  if (av.accessory === 'headband') rect(headX, hy + 6, headW, 1, acc);
  if (av.accessory === 'crown') {
    rect(11, hy - 1, 10, 2, '#f5c542');
    for (const cx of [11, 15, 20]) px(cx, hy - 2, '#f5c542');
    px(15, hy, '#e0465a');
  }

  // ── outline (1px, coloured by the neighbour) ──
  const o: Grid = g.map((row) => row.slice());
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (g[y][x]) continue;
      const n = [g[y - 1]?.[x], g[y + 1]?.[x], g[y]?.[x - 1], g[y]?.[x + 1]].find((c) => c);
      if (n) o[y][x] = sh(n, -0.72);
    }
  return o;
}

const ROWS: [Dir, boolean][] = [
  ['down', false],
  ['down', true],
  ['up', true],
  ['side', true],
];

/** 4 columns × 4 rows (idle, walk down, walk up, walk side → right) chibi sprite sheet. */
export function chibiSheet(av: CharacterAvatarConfig): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = S * 4;
  c.height = S * 4;
  const g = c.getContext('2d')!;
  ROWS.forEach(([dir, walking], row) => {
    for (let f = 0; f < 4; f++) {
      const grid = frame(av, dir, f, walking);
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const col = grid[y][x];
          if (col) {
            g.fillStyle = col;
            g.fillRect(f * S + x, row * S + y, 1, 1);
          }
        }
    }
  });
  return c;
}

/**
 * SV battler made from the same chibi: side pose facing left (side-view battle convention),
 * scaled ×3 with nearest-neighbour so it stays crisp pixel art. Returns a PNG data URL.
 */
export function chibiBattler(av: CharacterAvatarConfig, scale = 3): string {
  const grid = frame(av, 'side', 0, false);
  const c = document.createElement('canvas');
  c.width = S * scale;
  c.height = S * scale;
  const g = c.getContext('2d')!;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const col = grid[y][x];
      if (!col) continue;
      g.fillStyle = col;
      // mirror: sheet side frames face right, battlers face left
      g.fillRect((S - 1 - x) * scale, y * scale, scale, scale);
    }
  return c.toDataURL('image/png');
}
