/**
 * Cut-out tools for character art drawn on a flat background (typical for AI art or renders on white).
 *
 *  - buildMask:   flood-fills from the image border through background-coloured pixels and
 *                 gives edge pixels a soft alpha proportional to how different they are.
 *  - wandErase:   removes one connected region of similar colour (for gaps between arm and body etc.).
 *  - compose:     applies the mask and "decontaminates" edge pixels (un-blends the background colour),
 *                 which is what removes the white halo around hair.
 *  - trim:        crops empty margins so the sprite stands on the bottom of its box.
 */

export interface CutoutWork {
  w: number;
  h: number;
  /** Original pixels (RGBA). */
  src: Uint8ClampedArray;
  /** Background colour detected on the border. */
  bg: [number, number, number];
  /** Share of border pixels that match the background (0..1). */
  borderUniformity: number;
}

const MAX_SIDE = 1400;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

function borderIndices(w: number, h: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) out.push(y * w, y * w + w - 1);
  return out;
}

/** Perceptual-ish RGB distance (0..~255). */
function colorDist(px: Uint8ClampedArray, o: number, r: number, g: number, b: number): number {
  const dr = px[o] - r;
  const dg = px[o + 1] - g;
  const db = px[o + 2] - b;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11) * 1.7;
}

export async function loadCutoutWork(dataUrl: string): Promise<CutoutWork | null> {
  const img = await loadImage(dataUrl);
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const src = ctx.getImageData(0, 0, w, h).data;

  const hist = new Map<number, { n: number; r: number; g: number; b: number }>();
  const border = borderIndices(w, h);
  for (const i of border) {
    const o = i * 4;
    if (src[o + 3] < 16) continue;
    const key = ((src[o] >> 4) << 8) | ((src[o + 1] >> 4) << 4) | (src[o + 2] >> 4);
    const e = hist.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += src[o];
    e.g += src[o + 1];
    e.b += src[o + 2];
    hist.set(key, e);
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const e of hist.values()) if (!best || e.n > best.n) best = e;
  const bg: [number, number, number] = best ? [best.r / best.n, best.g / best.n, best.b / best.n] : [255, 255, 255];
  let uniform = 0;
  for (const i of border) if (src[i * 4 + 3] < 16 || colorDist(src, i * 4, bg[0], bg[1], bg[2]) < 30) uniform++;
  return { w, h, src, bg, borderUniformity: best ? uniform / border.length : 1 };
}

/** Alpha mask (0..255) for the whole image at the given tolerance. */
export function buildMask(work: CutoutWork, tolerance: number): Uint8ClampedArray {
  const { w, h, src, bg } = work;
  const mask = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = src[i * 4 + 3];
  const isBg = new Uint8Array(w * h);
  const near = (i: number) => src[i * 4 + 3] < 16 || colorDist(src, i * 4, bg[0], bg[1], bg[2]) < tolerance;
  const stack: number[] = [];
  for (const i of borderIndices(w, h)) {
    if (!isBg[i] && near(i)) {
      isBg[i] = 1;
      stack.push(i);
    }
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0 && !isBg[i - 1] && near(i - 1)) (isBg[i - 1] = 1), stack.push(i - 1);
    if (x < w - 1 && !isBg[i + 1] && near(i + 1)) (isBg[i + 1] = 1), stack.push(i + 1);
    if (i >= w && !isBg[i - w] && near(i - w)) (isBg[i - w] = 1), stack.push(i - w);
    if (i < w * (h - 1) && !isBg[i + w] && near(i + w)) (isBg[i + w] = 1), stack.push(i + w);
  }
  featherInto(work, mask, isBg, tolerance);
  return mask;
}

/** Sets alpha 0 on `isBg` and a soft alpha on the 2px band of foreground pixels next to it. */
function featherInto(work: CutoutWork, mask: Uint8ClampedArray, isBg: Uint8Array, tolerance: number) {
  const { w, h, src, bg } = work;
  const band = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (isBg[i]) {
      mask[i] = 0;
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    let d = 0;
    for (let dy = -2; dy <= 2 && !d; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        if (isBg[yy * w + xx]) {
          d = Math.max(Math.abs(dx), Math.abs(dy));
          break;
        }
      }
    }
    band[i] = d;
  }
  for (let i = 0; i < w * h; i++) {
    if (!band[i]) continue;
    const dist = colorDist(src, i * 4, bg[0], bg[1], bg[2]);
    // How "foreground" the colour is: background-like edge pixels become translucent.
    const a = Math.max(0, Math.min(1, (dist - tolerance * 0.45) / (tolerance * 1.4)));
    const ring = band[i] === 1 ? 1 : 0.5; // outer ring is softened more
    mask[i] = Math.round(mask[i] * Math.min(1, a + (1 - ring) * 0.6));
  }
}

/** Removes the connected region of colour similar to the clicked pixel. */
export function wandErase(work: CutoutWork, mask: Uint8ClampedArray, x0: number, y0: number, tolerance: number) {
  const { w, h, src } = work;
  const x = Math.max(0, Math.min(w - 1, Math.round(x0)));
  const y = Math.max(0, Math.min(h - 1, Math.round(y0)));
  const s = (y * w + x) * 4;
  const r = src[s];
  const g = src[s + 1];
  const b = src[s + 2];
  const hit = new Uint8Array(w * h);
  const stack = [y * w + x];
  hit[y * w + x] = 1;
  const near = (i: number) => colorDist(src, i * 4, r, g, b) < tolerance;
  while (stack.length) {
    const i = stack.pop()!;
    const xx = i % w;
    if (xx > 0 && !hit[i - 1] && near(i - 1)) (hit[i - 1] = 1), stack.push(i - 1);
    if (xx < w - 1 && !hit[i + 1] && near(i + 1)) (hit[i + 1] = 1), stack.push(i + 1);
    if (i >= w && !hit[i - w] && near(i - w)) (hit[i - w] = 1), stack.push(i - w);
    if (i < w * (h - 1) && !hit[i + w] && near(i + w)) (hit[i + w] = 1), stack.push(i + w);
  }
  const tmp = { ...work, bg: [r, g, b] as [number, number, number] };
  featherInto(tmp, mask, hit, tolerance);
}

/**
 * Removes background-coloured "holes" enclosed by the figure (gaps between hair strands, between arm
 * and body). Uses a tight tolerance and ignores tiny specks so eye highlights / small details survive.
 */
export function removeEnclosed(work: CutoutWork, mask: Uint8ClampedArray, tolerance: number, minSize = 60) {
  const { w, h, src, bg } = work;
  const tight = Math.max(8, tolerance * 0.6);
  const seen = new Uint8Array(w * h);
  const near = (i: number) => mask[i] > 0 && colorDist(src, i * 4, bg[0], bg[1], bg[2]) < tight;
  const holes = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !near(start)) continue;
    const comp: number[] = [start];
    seen[start] = 1;
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k];
      const x = i % w;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1];
      for (const j of nb) {
        if (j >= 0 && !seen[j] && near(j)) {
          seen[j] = 1;
          comp.push(j);
        }
      }
    }
    if (comp.length >= minSize) for (const i of comp) holes[i] = 1;
  }
  featherInto(work, mask, holes, tolerance);
}

/** Paints the mask with a soft round brush: erase (alpha → 0) or restore (alpha → original). */
export function brush(work: CutoutWork, mask: Uint8ClampedArray, cx: number, cy: number, radius: number, restore: boolean) {
  const { w, h, src } = work;
  const r2 = radius * radius;
  for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(h - 1, Math.ceil(cy + radius)); y++) {
    for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(w - 1, Math.ceil(cx + radius)); x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 > r2) continue;
      const i = y * w + x;
      const k = Math.min(1, (1 - Math.sqrt(d2) / radius) * 2.5); // hard core, soft rim
      const target = restore ? src[i * 4 + 3] : 0;
      mask[i] = Math.round(mask[i] + (target - mask[i]) * k);
    }
  }
}

/** Applies the mask to the original pixels, un-blending the background colour from soft edges. */
export function compose(work: CutoutWork, mask: Uint8ClampedArray): ImageData {
  const { w, h, src, bg } = work;
  const out = new ImageData(w, h);
  const o = out.data;
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const a = mask[i] / 255;
    o[p + 3] = mask[i];
    if (a <= 0) continue;
    if (a >= 0.999 || src[p + 3] < 255) {
      o[p] = src[p];
      o[p + 1] = src[p + 1];
      o[p + 2] = src[p + 2];
      continue;
    }
    const k = Math.max(a, 0.2);
    o[p] = Math.max(0, Math.min(255, (src[p] - (1 - k) * bg[0]) / k));
    o[p + 1] = Math.max(0, Math.min(255, (src[p + 1] - (1 - k) * bg[1]) / k));
    o[p + 2] = Math.max(0, Math.min(255, (src[p + 2] - (1 - k) * bg[2]) / k));
  }
  return out;
}

/** Crops transparent margins and returns a PNG data URL (null when nothing is left). */
export function trimToDataUrl(img: ImageData): string | null {
  const { width: w, height: h, data } = img;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const full = document.createElement('canvas');
  full.width = w;
  full.height = h;
  full.getContext('2d')!.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d')!.drawImage(full, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

export interface CutoutResult {
  dataUrl: string;
  borderUniformity: number;
  removedShare: number;
}

export async function analyseAndCutout(src: string, tolerance = 30): Promise<CutoutResult | null> {
  const work = await loadCutoutWork(src);
  if (!work) return null;
  const mask = buildMask(work, tolerance);
  let removed = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] === 0) removed++;
  const dataUrl = trimToDataUrl(compose(work, mask));
  if (!dataUrl) return null;
  return { dataUrl, borderUniformity: work.borderUniformity, removedShare: removed / mask.length };
}

/** Auto mode used right after an upload: only cuts when the border is clearly one flat colour. */
export async function autoCutoutIfFlatBackground(src: string): Promise<string | null> {
  try {
    const r = await analyseAndCutout(src);
    if (!r || r.borderUniformity < 0.82 || r.removedShare < 0.04 || r.removedShare > 0.92) return null;
    return r.dataUrl;
  } catch {
    return null;
  }
}
