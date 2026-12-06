/**
 * Derives the other character images from one uploaded portrait:
 *  - a palette + hair length → fed into the modular pixel-sprite engine (walking sprite in 4 directions),
 *  - a pixel-art SV battler made from the cut-out art itself.
 */
import type { CharacterAvatarConfig, HairStyle, OutfitStyle } from '../types/game';
import { buildMask, compose, loadCutoutWork } from './removeBackground';

const hex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

function hsl(r: number, g: number, b: number) {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const mx = Math.max(R, G, B);
  const mn = Math.min(R, G, B);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

const isSkin = (r: number, g: number, b: number) => {
  const c = hsl(r, g, b);
  return r > g && g >= b * 0.85 && c.h >= 4 && c.h <= 33 && c.s > 0.15 && c.l > 0.63 && c.l < 0.96;
};

/** Dominant colour among the pixels accepted by `pick` (4-bit buckets, averaged). */
function dominant(
  data: Uint8ClampedArray,
  w: number,
  y0: number,
  y1: number,
  pick: (r: number, g: number, b: number, x: number, y: number) => boolean,
  exclude: string[] = [],
): { color: string; count: number } | null {
  const m = new Map<number, number[]>();
  const rows = Math.floor(data.length / 4 / w);
  for (let y = Math.max(0, Math.round(y0)), ye = Math.min(rows, Math.round(y1)); y < ye; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 200) continue;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      if (!pick(r, g, b, x, y)) continue;
      const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const e = m.get(k) || [0, 0, 0, 0];
      e[0]++;
      e[1] += r;
      e[2] += g;
      e[3] += b;
      m.set(k, e);
    }
  }
  // Merge nearby buckets by picking the best bucket and averaging its 3x3x3 neighbourhood.
  let bestK = -1;
  let bestN = 0;
  for (const [k, e] of m) {
    let n = 0;
    for (const [k2, e2] of m) {
      const dr = Math.abs((k >> 8) - (k2 >> 8));
      const dg = Math.abs(((k >> 4) & 15) - ((k2 >> 4) & 15));
      const db = Math.abs((k & 15) - (k2 & 15));
      if (dr <= 1 && dg <= 1 && db <= 1) n += e2[0];
    }
    if (n > bestN && !exclude.some((ex) => ex === hex(e[1] / e[0], e[2] / e[0], e[3] / e[0]))) {
      bestN = n;
      bestK = k;
    }
  }
  if (bestK < 0) return null;
  let n = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [k2, e2] of m) {
    const dr = Math.abs((bestK >> 8) - (k2 >> 8));
    const dg = Math.abs(((bestK >> 4) & 15) - ((k2 >> 4) & 15));
    const db = Math.abs((bestK & 15) - (k2 & 15));
    if (dr <= 1 && dg <= 1 && db <= 1) {
      n += e2[0];
      r += e2[1];
      g += e2[2];
      b += e2[3];
    }
  }
  return { color: hex(r / n, g / n, b / n), count: bestN };
}

const hexRgb = (a: string) => {
  const A = parseInt(a.slice(1), 16);
  return [(A >> 16) & 255, (A >> 8) & 255, A & 255];
};

const dist = (a: string, r: number, g: number, b: number) => {
  const A = parseInt(a.slice(1), 16);
  return Math.abs(((A >> 16) & 255) - r) + Math.abs(((A >> 8) & 255) - g) + Math.abs((A & 255) - b);
};

export interface DerivedCharacterArt {
  avatar: Partial<CharacterAvatarConfig>;
  themeColor: string;
  battlerDataUrl: string | null;
}

export async function deriveFromPortrait(dataUrl: string): Promise<DerivedCharacterArt | null> {
  const work = await loadCutoutWork(dataUrl);
  if (!work) return null;
  // Cut the figure out only when the background is clearly flat; otherwise analyse the whole image.
  const mask = work.borderUniformity > 0.8 ? buildMask(work, 30) : new Uint8ClampedArray(work.w * work.h).fill(255);
  const img = compose(work, mask);
  const { width: w, height: h, data } = img;

  // Figure bounds.
  let top = h;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 200) {
        if (y < top) top = y;
        bottom = y;
        break;
      }
    }
  }
  if (bottom < 0) return null;
  const fh = bottom - top + 1;

  // Face = the densest band of skin columns in the upper half (isolates the face from raised hands / neck).
  const colSkin = new Float32Array(w);
  let skinN = 0;
  const yScan1 = top + fh * 0.5;
  for (let y = top; y < yScan1; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] > 200 && isSkin(data[o], data[o + 1], data[o + 2])) {
        colSkin[x]++;
        skinN++;
      }
    }
  }
  // smooth and find the peak column
  const sm = new Float32Array(w);
  const rad = Math.max(2, Math.round(w * 0.04));
  let peak = 0;
  let peakX = Math.round(w / 2);
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -rad; k <= rad; k++) acc += colSkin[Math.min(w - 1, Math.max(0, x + k))];
    sm[x] = acc;
    if (acc > peak) {
      peak = acc;
      peakX = x;
    }
  }
  let fx0 = peakX;
  let fx1 = peakX;
  while (fx0 > 0 && sm[fx0 - 1] > peak * 0.25) fx0--;
  while (fx1 < w - 1 && sm[fx1 + 1] > peak * 0.25) fx1++;
  let fy0 = h;
  let fy1 = -1;
  for (let y = top; y < yScan1; y++) {
    let n = 0;
    for (let x = fx0; x <= fx1; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] > 200 && isSkin(data[o], data[o + 1], data[o + 2])) n++;
    }
    if (n > (fx1 - fx0 + 1) * 0.15) {
      if (y < fy0) fy0 = y;
      fy1 = y;
    }
  }
  const skin = dominant(data, w, top, top + fh * 0.6, (r, g, b) => isSkin(r, g, b))?.color || '#f2c9a5';
  const hasFace = skinN > 50 && fx1 > fx0 && fy1 > fy0;
  // The skin box of anime art often spans neck & hands; keep a face-shaped box around the top of it.
  if (hasFace && fx1 - fx0 > w * 0.6) {
    const cx = (fx0 + fx1) / 2;
    fx0 = Math.round(cx - w * 0.2);
    fx1 = Math.round(cx + w * 0.2);
  }
  const faceW = hasFace ? fx1 - fx0 : w * 0.3;
  const faceCx = hasFace ? (fx0 + fx1) / 2 : w / 2;
  const faceTop = hasFace ? fy0 : top + fh * 0.1;
  const faceBottom = hasFace ? Math.min(fy1, faceTop + faceW * 1.2) : top + fh * 0.35;
  const faceH = Math.max(4, faceBottom - faceTop);
  const nearFace = (x: number, k: number) => Math.abs(x - faceCx) < faceW * k;

  // Background colour (if the picture still has one): sampled from the outer border; excluded from hair/outfit.
  const borderPick = (_r: number, _g: number, _b: number, x: number, y: number) => x < 3 || x >= w - 3 || y < 3 || y >= h - 3;
  const bgTop = dominant(data, w, 0, h, borderPick);
  const bgCol = bgTop && bgTop.count > (w + h) * 2 ? bgTop.color : null;
  const notBg = (r: number, g: number, b: number) => !bgCol || dist(bgCol, r, g, b) > 60;
  // Hair: dominant non-skin colour just above / around the top of the face (robust to busy backgrounds).
  const notSkin = (r: number, g: number, b: number) => !isSkin(r, g, b) && notBg(r, g, b);
  const hair =
    dominant(data, w, Math.max(top, faceTop - faceH * 0.45), faceTop + faceH * 0.2, (r, g, b, x) => notSkin(r, g, b) && nearFace(x, 0.75))?.color ||
    dominant(data, w, top, Math.max(top + 4, faceTop + faceH * 0.25), notSkin)?.color ||
    '#5a3a24';
  const isHair = (r: number, g: number, b: number) => dist(hair, r, g, b) < 80;

  // Outfit: dominant non-skin, non-hair colour on the torso under the face.
  const torso0 = Math.round(faceBottom + (bottom - faceBottom) * 0.15);
  const torso1 = Math.round(faceBottom + (bottom - faceBottom) * 0.75);
  const outfit =
    dominant(data, w, torso0, torso1, (r, g, b, x) => notSkin(r, g, b) && !isHair(r, g, b) && nearFace(x, 1.1))?.color ||
    dominant(data, w, torso0, torso1, (r, g, b) => !isSkin(r, g, b) && !isHair(r, g, b))?.color ||
    '#3b82f6';
  // Accent: a vivid detail (tie, ribbon, trim) beats a muddy edge colour.
  const vivid = (r: number, g: number, b: number) => {
    const c = hsl(r, g, b);
    return c.s > 0.4 && c.l > 0.2 && c.l < 0.8;
  };
  const accent =
    dominant(data, w, Math.round(faceBottom), bottom, (r, g, b) => vivid(r, g, b) && notSkin(r, g, b) && !isHair(r, g, b) && dist(outfit, r, g, b) > 90)
      ?.color ||
    dominant(
      data,
      w,
      torso0,
      bottom,
      (r, g, b) => notSkin(r, g, b) && !isHair(r, g, b) && dist(outfit, r, g, b) > 120,
    )?.color || outfit;

  // Eyes: most saturated, non-skin, non-hair colour inside the face box.
  let eye = '#3b2a20';
  if (hasFace) {
    let bestS = 0;
    const ey0 = Math.round(faceTop + (faceBottom - faceTop) * 0.3);
    const ey1 = Math.round(faceTop + (faceBottom - faceTop) * 0.75);
    for (let y = ey0; y < ey1; y += 1) {
      for (let x = fx0; x <= fx1; x += 1) {
        const o = (y * w + x) * 4;
        if (data[o + 3] < 200) continue;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        if (isSkin(r, g, b) || isHair(r, g, b)) continue;
        const c = hsl(r, g, b);
        const score = c.s * (c.l > 0.15 && c.l < 0.8 ? 1 : 0.2);
        if (score > bestS) {
          bestS = score;
          eye = hex(r, g, b);
        }
      }
    }
  }

  // Hair length: hair-coloured pixels beside/below the face.
  let below = 0;
  let total = 0;
  const lowY = Math.round(faceBottom + (bottom - faceBottom) * 0.1);
  const lowY1 = Math.round(faceBottom + (bottom - faceBottom) * 0.45);
  // Look only at the strips beside the face / shoulders where long hair falls.
  let side = 0;
  let sideTotal = 0;
  for (let y = lowY; y < lowY1; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 200 || !notBg(data[o], data[o + 1], data[o + 2])) continue;
      const dx = Math.abs(x - faceCx);
      if (dx > faceW * 1.25) continue;
      total++;
      const hairPx = isHair(data[o], data[o + 1], data[o + 2]);
      if (hairPx) below++;
      if (dx > faceW * 0.45) {
        sideTotal++;
        if (hairPx) side++;
      }
    }
  }
  // Also: hair level with the lower face (bob / long frame the cheeks).
  let cheek = 0;
  let cheekTotal = 0;
  for (let y = Math.round(faceTop + faceH * 0.5); y < faceBottom; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.abs(x - faceCx);
      if (dx < faceW * 0.5 || dx > faceW * 0.9) continue;
      const o = (y * w + x) * 4;
      if (data[o + 3] < 200 || !notBg(data[o], data[o + 1], data[o + 2])) continue;
      cheekTotal++;
      if (isHair(data[o], data[o + 1], data[o + 2])) cheek++;
    }
  }
  const hairShare = total ? below / total : 0;
  const sideShare = sideTotal ? side / sideTotal : 0;
  const cheekShare = cheekTotal ? cheek / cheekTotal : 0;
  const hairStyle: HairStyle =
    sideShare > 0.12 || hairShare > 0.1 ? 'long' : cheekShare > 0.25 || hairShare > 0.04 ? 'bob' : 'short';

  // Outfit style from the torso: armour = grey/metal, robe = long single colour to the bottom, otherwise casual/jacket.
  const oc = hsl(...(hexRgb(outfit) as [number, number, number]));
  const accentDiff = dist(outfit, ...(hexRgb(accent) as [number, number, number]));
  const outfitStyle: OutfitStyle = oc.s < 0.12 && oc.l > 0.35 && oc.l < 0.75 ? 'armor' : oc.l < 0.25 && accentDiff > 120 ? 'jacket' : 'casual';

  return {
    avatar: { skinTone: skin, hairColor: hair, eyeColor: eye, outfitColor: outfit, accentColor: accent, hairStyle, outfitStyle, accessory: 'none' },
    themeColor: accent !== outfit ? accent : outfit,
    battlerDataUrl: pixelate(img, top, bottom),
  };
}

/** Pixel-art battler: downscale to ~72 px tall, reduce the palette, hard alpha and a dark outline. */
function pixelate(img: ImageData, top: number, bottom: number): string | null {
  const full = document.createElement('canvas');
  full.width = img.width;
  full.height = img.height;
  full.getContext('2d')!.putImageData(img, 0, 0);
  let left = img.width;
  let right = -1;
  for (let y = top; y <= bottom; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 128) {
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  if (right < left) return null;
  const H = 72;
  const k = H / (bottom - top + 1);
  const W = Math.max(8, Math.round((right - left + 1) * k));
  const small = document.createElement('canvas');
  small.width = W + 2;
  small.height = H + 2;
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(full, left, top, right - left + 1, bottom - top + 1, 1, 1, W, H);
  const id = sctx.getImageData(0, 0, W + 2, H + 2);
  const p = id.data;
  // Palette: 24 most common 4-bit colours.
  const counts = new Map<number, number[]>();
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 128) continue;
    const key = ((p[i] >> 4) << 8) | ((p[i + 1] >> 4) << 4) | (p[i + 2] >> 4);
    const e = counts.get(key) || [0, 0, 0, 0];
    e[0]++;
    e[1] += p[i];
    e[2] += p[i + 1];
    e[3] += p[i + 2];
    counts.set(key, e);
  }
  const palette = [...counts.values()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 24)
    .map((e) => [e[1] / e[0], e[2] / e[0], e[3] / e[0]]);
  const solid = new Uint8Array((W + 2) * (H + 2));
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    if (p[i + 3] < 128) {
      p[i + 3] = 0;
      continue;
    }
    let best = palette[0];
    let bd = Infinity;
    for (const c of palette) {
      const d = (c[0] - p[i]) ** 2 + (c[1] - p[i + 1]) ** 2 + (c[2] - p[i + 2]) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    p[i] = best[0];
    p[i + 1] = best[1];
    p[i + 2] = best[2];
    p[i + 3] = 255;
    solid[j] = 1;
  }
  // 1px dark outline around the silhouette.
  const SW = W + 2;
  for (let y = 0; y < H + 2; y++) {
    for (let x = 0; x < SW; x++) {
      const j = y * SW + x;
      if (solid[j]) continue;
      const n =
        (x > 0 && solid[j - 1]) || (x < SW - 1 && solid[j + 1]) || (y > 0 && solid[j - SW]) || (y < H + 1 && solid[j + SW]);
      if (n) {
        p[j * 4] = 28;
        p[j * 4 + 1] = 20;
        p[j * 4 + 2] = 34;
        p[j * 4 + 3] = 255;
      }
    }
  }
  sctx.putImageData(id, 0, 0);
  return small.toDataURL('image/png');
}
