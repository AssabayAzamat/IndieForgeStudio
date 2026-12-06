import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  STYLE_PALETTE,
  decodeVoxels,
  encodeVoxels,
  idx3,
  kmeansPalette,
  nearestIndex,
  voxelGeometry,
  voxelMaterial,
  type VoxelModel,
} from '../engine3d/voxel';

/** Everything the converters build before it becomes a saved model. */
export interface VoxelDraft {
  sx: number;
  sy: number;
  sz: number;
  res: number;
  palette: string[];
  cells: Uint8Array;
}

export type ColorMode = 'style' | 'original';
export const MAX_H = 64;

export const newId = () => `vox_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function draftToModel(d: VoxelDraft, base: Partial<VoxelModel> & { name: string }): VoxelModel {
  const trimmed = trimPalette(d);
  return {
    id: base.id || newId(),
    name: base.name,
    sx: d.sx,
    sy: d.sy,
    sz: d.sz,
    res: d.res,
    palette: trimmed.palette,
    rle: encodeVoxels(trimmed.cells),
    footprintW: Math.max(1, Math.ceil(d.sx / d.res)),
    footprintH: Math.max(1, Math.ceil(d.sz / d.res)),
    solid: base.solid ?? true,
    rev: (base.rev || 0) + 1,
    thumb: base.thumb,
    category: base.category,
    createdAt: base.createdAt || Date.now(),
  };
}

export const modelToDraft = (m: VoxelModel): VoxelDraft => ({ sx: m.sx, sy: m.sy, sz: m.sz, res: m.res, palette: m.palette.slice(), cells: decodeVoxels(m) });

/** Keeps the palette as-is (so editing stays stable) but drops nothing — only guarantees indexes are valid. */
function trimPalette(d: VoxelDraft): { palette: string[]; cells: Uint8Array } {
  const max = d.palette.length;
  const cells = d.cells.map((v) => (v > max ? 1 : v));
  return { palette: d.palette.slice(0, 255), cells };
}

export function emptyDraft(fw = 1, fd = 1, res = 8, h = 12): VoxelDraft {
  const sx = fw * res, sz = fd * res, sy = Math.min(MAX_H, h);
  return { sx, sy, sz, res, palette: STYLE_PALETTE.slice(), cells: new Uint8Array(sx * sy * sz) };
}

/** Changes the grid size, keeping existing voxels anchored at the bottom centre. */
export function resizeDraft(d: VoxelDraft, sx: number, sy: number, sz: number): VoxelDraft {
  const out = new Uint8Array(sx * sy * sz);
  const ox = Math.floor((sx - d.sx) / 2), oz = Math.floor((sz - d.sz) / 2);
  for (let y = 0; y < Math.min(sy, d.sy); y++)
    for (let z = 0; z < d.sz; z++)
      for (let x = 0; x < d.sx; x++) {
        const v = d.cells[idx3(d, x, y, z)];
        const nx = x + ox, nz = z + oz;
        if (v && nx >= 0 && nz >= 0 && nx < sx && nz < sz) out[(y * sz + nz) * sx + nx] = v;
      }
  return { ...d, sx, sy, sz, cells: out };
}

// ───────────────────────── templates ─────────────────────────
const P = (hex: string) => STYLE_PALETTE.indexOf(hex) + 1;

export function templateDraft(kind: 'empty' | 'crate' | 'house' | 'tree' | 'barrel' | 'lamp' | 'rock'): VoxelDraft {
  const set = (d: VoxelDraft, x: number, y: number, z: number, c: number) => {
    if (x >= 0 && y >= 0 && z >= 0 && x < d.sx && y < d.sy && z < d.sz) d.cells[idx3(d, x, y, z)] = c;
  };
  if (kind === 'crate') {
    const d = emptyDraft(1, 1, 8, 8);
    for (let y = 0; y < 6; y++) for (let z = 1; z < 7; z++) for (let x = 1; x < 7; x++) {
      const edge = [x === 1 || x === 6, y === 0 || y === 5, z === 1 || z === 6].filter(Boolean).length >= 2;
      set(d, x, y, z, edge ? P('#733e39') : (x + y + z) % 3 === 0 ? P('#b86f50') : P('#c28569'));
    }
    return d;
  }
  if (kind === 'barrel') {
    const d = emptyDraft(1, 1, 8, 9);
    for (let y = 0; y < 7; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) {
      const r = Math.hypot(x - 3.5, z - 3.5);
      const rad = y === 0 || y === 6 ? 2.6 : 3.1;
      if (r <= rad) set(d, x, y, z, y === 1 || y === 5 ? P('#5a6988') : r > rad - 1 ? P('#b86f50') : P('#733e39'));
    }
    return d;
  }
  if (kind === 'rock') {
    const d = emptyDraft(1, 1, 8, 7);
    for (let y = 0; y < 6; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) {
      const r = Math.hypot((x - 3.5) / 3.6, (y + 0.5) / 5, (z - 3.5) / 3.2);
      if (r <= 1) set(d, x, y, z, y > 3 ? P('#c0cbdc') : (x * 7 + z * 3 + y) % 5 ? P('#8b9bb4') : P('#5a6988'));
    }
    return d;
  }
  if (kind === 'lamp') {
    const d = emptyDraft(1, 1, 8, 20);
    for (let y = 0; y < 16; y++) { set(d, 3, y, 3, P('#3a4466')); set(d, 4, y, 3, P('#3a4466')); set(d, 3, y, 4, P('#3a4466')); set(d, 4, y, 4, P('#3a4466')); }
    for (let z = 2; z < 6; z++) for (let x = 2; x < 6; x++) { set(d, x, 0, z, P('#262b44')); set(d, x, 19, z, P('#262b44')); }
    for (let y = 16; y < 19; y++) for (let z = 2; z < 6; z++) for (let x = 2; x < 6; x++) set(d, x, y, z, P('#fee761'));
    return d;
  }
  if (kind === 'tree') {
    const d = emptyDraft(1, 1, 8, 18);
    for (let y = 0; y < 7; y++) for (let z = 3; z < 5; z++) for (let x = 3; x < 5; x++) set(d, x, y, z, P('#733e39'));
    for (let y = 5; y < 18; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) {
      if (Math.hypot(x - 3.5, (y - 11) * 0.75, z - 3.5) <= 4.1) set(d, x, y, z, (x + y * 2 + z) % 4 === 0 ? P('#3e8948') : y > 13 ? P('#63c74d') : P('#3e8948') + ((x * 3 + z) % 3 === 0 ? 0 : 0));
    }
    return d;
  }
  if (kind === 'house') {
    const d = emptyDraft(2, 2, 8, 22);
    const W = 16, D = 16;
    for (let y = 0; y < 11; y++) for (let z = 1; z < D - 1; z++) for (let x = 1; x < W - 1; x++) {
      const wall = x === 1 || x === W - 2 || z === 1 || z === D - 2;
      if (!wall) continue;
      const beam = (x === 1 || x === W - 2) && (z === 1 || z === D - 2);
      let c = beam || y === 0 || y === 10 ? P('#733e39') : P('#ead4aa');
      if (z === D - 2 && x >= 7 && x <= 8 && y >= 1 && y <= 6) c = P('#3e2731');
      if (z === D - 2 && (x === 3 || x === 4 || x === 11 || x === 12) && y >= 4 && y <= 6) c = P('#2ce8f5');
      if ((x === 1 || x === W - 2) && (z === 6 || z === 7 || z === 9 || z === 10) && y >= 4 && y <= 6) c = P('#2ce8f5');
      set(d, x, y, z, c);
    }
    for (let k = 0; k < 9; k++) for (let x = 0; x < W; x++) {
      const y = 11 + k;
      for (const z of [k, D - 1 - k]) set(d, x, y, z, (x + k) % 2 ? P('#be4a2f') : P('#a22633'));
      if (k === 8) for (let z = k; z <= D - 1 - k; z++) set(d, x, y, z, P('#733e39'));
      for (let z = k + 1; z < D - 1 - k; z++) if (x === 0 || x === W - 1) set(d, x, y, z, P('#ead4aa'));
    }
    for (let y = 15; y < 22; y++) for (let z = 11; z < 13; z++) for (let x = 11; x < 13; x++) set(d, x, y, z, P('#5a6988'));
    return d;
  }
  return emptyDraft(1, 1, 8, 12);
}

// ───────────────────────── images & photos ─────────────────────────
export async function loadImage(file: File | string): Promise<HTMLImageElement> {
  const url = typeof file === 'string' ? file : await new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => bad(r.error);
    r.readAsDataURL(file);
  });
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => bad(new Error('image'));
    img.src = url;
  });
}

/** A photo scaled to a working size, plus everything the mask editor needs. */
export interface PhotoWork {
  W: number;
  H: number;
  px: Uint8ClampedArray;
  hasAlpha: boolean;
  /** Only this rectangle can contain the object (x0, y0, x1, y1 inclusive). */
  rect: [number, number, number, number];
  /** User strokes: 1 = always object, 2 = always background. */
  paint: Uint8Array;
  tolerance: number;
}

export interface MaskResult {
  fg: Uint8Array;
  /** Share of the rectangle covered by the object. */
  frac: number;
  /** Share of the rectangle border that is object (high = background not separated). */
  edge: number;
  bbox: [number, number, number, number] | null;
  problem: '' | 'no_bg' | 'edges' | 'empty' | 'ragged';
}

export function preparePhoto(img: HTMLImageElement, max = 360): PhotoWork {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const W = Math.max(8, Math.round(img.naturalWidth * k)), H = Math.max(8, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data;
  let hasAlpha = false;
  for (let i = 3; i < px.length; i += 16) if (px[i] < 200) { hasAlpha = true; break; }
  return { W, H, px, hasAlpha, rect: [0, 0, W - 1, H - 1], paint: new Uint8Array(W * H), tolerance: 45 };
}

/**
 * Object mask: the background is everything connected to the edge of the rectangle whose colour is
 * close to one of the edge colours (several clusters, so sky + table + wall all count). Inside
 * details with background-like colours stay object (they aren't connected). Small specks are dropped,
 * then the user's brush strokes win.
 */
export function computeMask(p: PhotoWork): MaskResult {
  const { W, H, px, rect, paint } = p;
  const [rx0, ry0, rx1, ry1] = rect;
  const N = W * H;
  const fg = new Uint8Array(N);
  const inRect = (x: number, y: number) => x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1;
  const userRect = rx0 > W * 0.02 || ry0 > H * 0.02 || rx1 < W * 0.98 || ry1 < H * 0.98;
  if (p.hasAlpha) {
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) if (px[(y * W + x) * 4 + 3] > 110) fg[y * W + x] = 1;
  } else if (userRect) {
    colourModelMask(p, fg);
  } else {
    // edge colour clusters
    const border: [number, number, number][] = [];
    const take = (x: number, y: number) => { const i = (y * W + x) * 4; border.push([px[i], px[i + 1], px[i + 2]]); };
    for (let x = rx0; x <= rx1; x++) { take(x, ry0); take(x, ry1); }
    for (let y = ry0; y <= ry1; y++) { take(rx0, y); take(rx1, y); }
    const cents = kmeansPalette(border, 5).map((h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; });
    const tol2 = p.tolerance * p.tolerance;
    const isBg = (i: number) => {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      for (const c of cents) if ((r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2 < tol2) return true;
      return false;
    };
    const bg = new Uint8Array(N);
    const q = new Int32Array(N);
    let qh = 0, qt = 0;
    const seed = (x: number, y: number) => { const i = y * W + x; if (!bg[i] && paint[i] !== 1 && isBg(i)) { bg[i] = 1; q[qt++] = i; } };
    for (let x = rx0; x <= rx1; x++) { seed(x, ry0); seed(x, ry1); }
    for (let y = ry0; y <= ry1; y++) { seed(rx0, y); seed(rx1, y); }
    for (let i = 0; i < N; i++) if (paint[i] === 2 && inRect(i % W, (i / W) | 0) && !bg[i]) { bg[i] = 1; q[qt++] = i; }
    while (qh < qt) {
      const i = q[qh++];
      const x = i % W, y = (i / W) | 0;
      const nb = [x > rx0 ? i - 1 : -1, x < rx1 ? i + 1 : -1, y > ry0 ? i - W : -1, y < ry1 ? i + W : -1];
      for (const j of nb) {
        if (j < 0 || bg[j] || paint[j] === 1) continue;
        // grow over background-coloured pixels, or across a very smooth step (gradient sky / shadow)
        const d = Math.abs(px[i * 4] - px[j * 4]) + Math.abs(px[i * 4 + 1] - px[j * 4 + 1]) + Math.abs(px[i * 4 + 2] - px[j * 4 + 2]);
        if (isBg(j) || d < p.tolerance * 0.18) { bg[j] = 1; q[qt++] = j; }
      }
    }
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) { const i = y * W + x; if (!bg[i]) fg[i] = 1; }
  }
  for (let i = 0; i < N; i++) {
    if (paint[i] === 1 && inRect(i % W, (i / W) | 0)) fg[i] = 1;
    else if (paint[i] === 2) fg[i] = 0;
  }
  // keep the big pieces only (drops noise like grass blades or dust)
  const lab = new Int32Array(N).fill(-1);
  const sizes: number[] = [];
  const st = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (!fg[s] || lab[s] >= 0) continue;
    const id = sizes.length;
    let sp = 0, n = 0;
    st[sp++] = s; lab[s] = id;
    while (sp) {
      const i = st[--sp]; n++;
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && fg[i - 1] && lab[i - 1] < 0) { lab[i - 1] = id; st[sp++] = i - 1; }
      if (x < W - 1 && fg[i + 1] && lab[i + 1] < 0) { lab[i + 1] = id; st[sp++] = i + 1; }
      if (y > 0 && fg[i - W] && lab[i - W] < 0) { lab[i - W] = id; st[sp++] = i - W; }
      if (y < H - 1 && fg[i + W] && lab[i + W] < 0) { lab[i + W] = id; st[sp++] = i + W; }
    }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  const rectArea = (rx1 - rx0 + 1) * (ry1 - ry0 + 1);
  const keep = sizes.map((n) => n >= Math.max(big * 0.08, rectArea * 0.002));
  let cnt = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) {
    if (fg[i] && !keep[lab[i]] && paint[i] !== 1) fg[i] = 0;
    if (fg[i]) { cnt++; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  // fill holes: background pockets that don't reach the box edge belong to the object
  {
    const out = new Uint8Array(N);
    const q2 = new Int32Array(N);
    let h2 = 0, t2 = 0;
    const s2 = (x: number, y: number) => { const i = y * W + x; if (!fg[i] && !out[i] && paint[i] !== 2) { out[i] = 1; q2[t2++] = i; } };
    for (let x = rx0; x <= rx1; x++) { s2(x, ry0); s2(x, ry1); }
    for (let y = ry0; y <= ry1; y++) { s2(rx0, y); s2(rx1, y); }
    for (let i = 0; i < N; i++) if (paint[i] === 2 && !out[i]) { out[i] = 1; q2[t2++] = i; }
    while (h2 < t2) {
      const i = q2[h2++];
      const x = i % W, y = (i / W) | 0;
      if (x > rx0 && !fg[i - 1] && !out[i - 1]) { out[i - 1] = 1; q2[t2++] = i - 1; }
      if (x < rx1 && !fg[i + 1] && !out[i + 1]) { out[i + 1] = 1; q2[t2++] = i + 1; }
      if (y > ry0 && !fg[i - W] && !out[i - W]) { out[i - W] = 1; q2[t2++] = i - W; }
      if (y < ry1 && !fg[i + W] && !out[i + W]) { out[i + W] = 1; q2[t2++] = i + W; }
    }
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) { const i = y * W + x; if (!fg[i] && !out[i]) { fg[i] = 1; cnt++; } }
  }
  // outline length vs area: a clean object has a smooth outline, a landscape gives lace
  let perim = 0;
  for (let i = 0; i < N; i++) {
    if (!fg[i]) continue;
    const x = i % W, y = (i / W) | 0;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || !fg[i - 1] || !fg[i + 1] || !fg[i - W] || !fg[i + W]) perim++;
  }
  const pieces = sizes.filter((n, i) => keep[i] && n > 0).length;
  const ragged = cnt > 0 && (perim / Math.sqrt(cnt) > 15 || pieces > 4);
  let edgeOn = 0, edgeN = 0;
  const e = (x: number, y: number) => { edgeN++; if (fg[y * W + x]) edgeOn++; };
  for (let x = rx0; x <= rx1; x++) { e(x, ry0); e(x, ry1); }
  for (let y = ry0; y <= ry1; y++) { e(rx0, y); e(rx1, y); }
  const frac = cnt / rectArea, edge = edgeOn / Math.max(1, edgeN);
  const painted = paint.some((v) => v);
  let problem: MaskResult['problem'] = '';
  if (cnt < rectArea * 0.01) problem = 'empty';
  else if (!p.hasAlpha && !painted && frac > 0.82) problem = 'no_bg';
  else if (!p.hasAlpha && !painted && !userRect && edge > 0.45) problem = 'edges';
  else if (!p.hasAlpha && !painted && ragged) problem = 'ragged';
  return { fg, frac, edge, bbox: x1 >= 0 ? [x0, y0, x1, y1] : null, problem };
}

const hexRgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/**
 * Box mode (a simplified GrabCut): colours outside the box (and along its edge) describe the
 * background, the middle of the box describes the object; every pixel joins the closer model, the
 * models are re-learned a few times, then the mask is smoothed. Brush strokes are hard constraints.
 */
function colourModelMask(p: PhotoWork, fg: Uint8Array) {
  const { W, H, px, rect, paint } = p;
  const [rx0, ry0, rx1, ry1] = rect;
  const rw = rx1 - rx0 + 1, rh = ry1 - ry0 + 1;
  const band = Math.max(2, Math.round(Math.min(rw, rh) * 0.03));
  const ix0 = rx0 + rw * 0.3, ix1 = rx1 - rw * 0.3, iy0 = ry0 + rh * 0.25, iy1 = ry1 - rh * 0.2;
  const col = (i: number): [number, number, number] => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const inRect = (x: number, y: number) => x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1;
  const bgS: [number, number, number][] = [];
  const fgS: [number, number, number][] = [];
  const step = Math.max(1, Math.floor(Math.sqrt((W * H) / 20000)));
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    const i = y * W + x;
    if (paint[i] === 2 || !inRect(x, y)) bgS.push(col(i));
    else if (paint[i] === 1) fgS.push(col(i));
    else if (x - rx0 < band || rx1 - x < band || y - ry0 < band || ry1 - y < band) bgS.push(col(i));
    else if (x >= ix0 && x <= ix1 && y >= iy0 && y <= iy1) fgS.push(col(i));
  }
  let bgC = kmeansPalette(bgS, 8).map(hexRgb);
  let fgC = kmeansPalette(fgS, 8).map(hexRgb);
  const near = (c: number[][], r: number, g: number, b: number) => {
    let m = Infinity;
    for (const k of c) { const d = (r - k[0]) ** 2 + (g - k[1]) ** 2 + (b - k[2]) ** 2; if (d < m) m = d; }
    return m;
  };
  // tolerance slider biases towards the background (higher = stricter object)
  const bias = 0.55 + (p.tolerance / 140) * 0.9;
  for (let it = 0; it < 3; it++) {
    const nf: [number, number, number][] = [], nb: [number, number, number][] = [];
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
      const i = y * W + x;
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      const on = paint[i] === 1 ? 1 : paint[i] === 2 ? 0 : near(fgC, r, g, b) * bias < near(bgC, r, g, b) ? 1 : 0;
      fg[i] = on;
      if ((x + y) % (step * 2) === 0) (on ? nf : nb).push([r, g, b]);
    }
    if (nf.length > 20) fgC = kmeansPalette(nf, 8).map(hexRgb);
    if (nb.length > 20) bgC = kmeansPalette(nb.concat(bgS.filter((_, k) => k % 2 === 0)), 8).map(hexRgb);
  }
  // smooth: two 3×3 majority passes
  for (let pass = 0; pass < 2; pass++) {
    const prev = fg.slice();
    for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) {
      const i = y * W + x;
      if (paint[i]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (inRect(xx, yy)) n += prev[yy * W + xx];
      }
      fg[i] = n >= 5 ? 1 : 0;
    }
  }
}

interface Mask {
  w: number;
  h: number;
  on: Uint8Array;
  rgb: Uint8ClampedArray;
}

/** Crops the photo to the object and resamples it to a w × h grid (majority vote + average colour). */
function maskToGrid(p: PhotoWork, m: MaskResult, w: number, h: number): Mask {
  const { W, px, fg } = { W: p.W, px: p.px, fg: m.fg };
  const [x0, y0, x1, y1] = m.bbox || [0, 0, p.W - 1, p.H - 1];
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const on = new Uint8Array(w * h);
  const rgb = new Uint8ClampedArray(w * h * 3);
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const sx0 = x0 + Math.floor((u * cw) / w), sx1 = Math.max(x0 + Math.floor(((u + 1) * cw) / w), sx0 + 1);
    const sy0 = y0 + Math.floor((v * ch) / h), sy1 = Math.max(y0 + Math.floor(((v + 1) * ch) / h), sy0 + 1);
    let n = 0, f = 0, r = 0, g = 0, b = 0;
    for (let y = sy0; y < Math.min(sy1, y1 + 1); y++) for (let x = sx0; x < Math.min(sx1, x1 + 1); x++) {
      n++;
      const i = y * W + x;
      if (!fg[i]) continue;
      f++; r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2];
    }
    const k = v * w + u;
    if (n && f / n >= 0.4) {
      on[k] = 1;
      rgb[k * 3] = r / f; rgb[k * 3 + 1] = g / f; rgb[k * 3 + 2] = b / f;
    }
  }
  return { w, h, on, rgb };
}

const bboxAspect = (m: MaskResult, p: PhotoWork) => {
  const b = m.bbox || [0, 0, p.W - 1, p.H - 1];
  return (b[3] - b[1] + 1) / Math.max(1, b[2] - b[0] + 1);
};

export interface PreparedView {
  photo: PhotoWork;
  mask: MaskResult;
}
export interface PhotoSet {
  front: PreparedView;
  back?: PreparedView | null;
  left?: PreparedView | null;
  right?: PreparedView | null;
  top?: PreparedView | null;
}

/**
 * Photos → voxels (visual hull): every view removes voxels outside its silhouette, then each visible
 * voxel is coloured from the first view that sees it. With only a front photo the object is extruded
 * `depth` voxels deep (image → object). Each photo is cropped to its object, so framing doesn't matter.
 */
export function photosToDraft(p: PhotoSet, opt: { fw: number; fd: number; res: number; colors: ColorMode; depth?: number }): VoxelDraft {
  const sx = opt.fw * opt.res;
  const sy = Math.max(2, Math.min(MAX_H, Math.round(sx * bboxAspect(p.front.mask, p.front.photo))));
  const fullD = opt.fd * opt.res;
  const side = p.left || p.right;
  let sz: number;
  if (side) sz = Math.max(1, Math.min(fullD, Math.round(sy / bboxAspect(side.mask, side.photo))));
  else if (p.top) sz = Math.max(1, Math.min(fullD, Math.round(sx * bboxAspect(p.top.mask, p.top.photo))));
  else sz = Math.max(1, Math.min(fullD, opt.depth || Math.ceil(opt.res / 2)));
  const grid = (v: PreparedView | null | undefined, w: number, h: number) => (v ? maskToGrid(v.photo, v.mask, w, h) : null);
  const front = grid(p.front, sx, sy)!;
  const back = grid(p.back, sx, sy);
  const left = grid(p.left, sz, sy);
  const right = grid(p.right, sz, sy);
  const top = grid(p.top, sx, sz);
  const d: VoxelDraft = { sx, sy, sz, res: opt.res, palette: [], cells: new Uint8Array(sx * sy * sz) };
  const occ = new Uint8Array(sx * sy * sz);
  const at = (m: Mask, u: number, v: number) => m.on[v * m.w + u];
  for (let y = 0; y < sy; y++) {
    const v = sy - 1 - y;
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      let keep = at(front, x, v);
      if (keep && back) keep = at(back, sx - 1 - x, v);
      if (keep && left) keep = at(left, z, v);
      if (keep && right) keep = at(right, sz - 1 - z, v);
      if (keep && top) keep = at(top, x, z);
      if (keep) occ[idx3(d, x, y, z)] = 1;
    }
  }
  // colour: march from each view, first hit takes that view's pixel
  const acc = new Float32Array(sx * sy * sz * 4);
  const add = (i: number, m: Mask, u: number, v: number) => {
    const k = (v * m.w + u) * 3;
    acc[i * 4] += m.rgb[k]; acc[i * 4 + 1] += m.rgb[k + 1]; acc[i * 4 + 2] += m.rgb[k + 2]; acc[i * 4 + 3] += 1;
  };
  const march = (m: Mask | null, uvLen: [number, number], ray: (u: number, v: number, t: number) => [number, number, number], steps: number) => {
    if (!m) return;
    for (let v = 0; v < uvLen[1]; v++) for (let u = 0; u < uvLen[0]; u++) {
      if (!m.on[v * m.w + u]) continue;
      for (let t = 0; t < steps; t++) {
        const i = idx3(d, ...ray(u, v, t));
        if (occ[i]) { add(i, m, u, v); break; }
      }
    }
  };
  march(front, [sx, sy], (u, v, t) => [u, sy - 1 - v, sz - 1 - t], sz);
  march(back, [sx, sy], (u, v, t) => [sx - 1 - u, sy - 1 - v, t], sz);
  march(left, [sz, sy], (u, v, t) => [t, sy - 1 - v, u], sx);
  march(right, [sz, sy], (u, v, t) => [sx - 1 - t, sy - 1 - v, sz - 1 - u], sx);
  march(top, [sx, sz], (u, v, t) => [u, sy - 1 - t, v], sy);
  // voxels nobody saw directly take the front colour of their column
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = idx3(d, x, y, z);
    if (!occ[i] || acc[i * 4 + 3]) continue;
    const k = ((sy - 1 - y) * front.w + x) * 3;
    acc[i * 4] = front.rgb[k]; acc[i * 4 + 1] = front.rgb[k + 1]; acc[i * 4 + 2] = front.rgb[k + 2]; acc[i * 4 + 3] = 1;
  }
  return finishColors(d, occ, acc, opt.colors);
}

function finishColors(d: VoxelDraft, occ: Uint8Array, acc: Float32Array, mode: ColorMode): VoxelDraft {
  const samples: [number, number, number][] = [];
  for (let i = 0; i < occ.length; i++) if (occ[i] && acc[i * 4 + 3]) samples.push([acc[i * 4] / acc[i * 4 + 3], acc[i * 4 + 1] / acc[i * 4 + 3], acc[i * 4 + 2] / acc[i * 4 + 3]]);
  const palette = mode === 'style' ? STYLE_PALETTE.slice() : kmeansPalette(samples, 16);
  // colour → palette index, with a small cache
  const cache = new Map<number, number>();
  for (let i = 0; i < occ.length; i++) {
    if (!occ[i]) continue;
    const n = acc[i * 4 + 3] || 1;
    let r = acc[i * 4] / n, g = acc[i * 4 + 1] / n, b = acc[i * 4 + 2] / n;
    if (mode === 'style') {
      // a touch more saturation so photos land on the bright pixel-art colours instead of greys
      const avg = (r + g + b) / 3;
      r = avg + (r - avg) * 1.25; g = avg + (g - avg) * 1.25; b = avg + (b - avg) * 1.25;
    }
    const key = ((Math.max(0, Math.min(255, r)) >> 2) << 12) | ((Math.max(0, Math.min(255, g)) >> 2) << 6) | (Math.max(0, Math.min(255, b)) >> 2);
    let pi = cache.get(key);
    if (pi === undefined) { pi = nearestIndex(palette, r, g, b); cache.set(key, pi); }
    d.cells[i] = pi + 1;
  }
  d.palette = palette;
  return d;
}

// ───────────────────────── Blender (.glb / .gltf) ─────────────────────────
export async function glbToDraft(data: ArrayBuffer, opt: { fw: number; fd: number; res: number; colors: ColorMode; maxH?: number }): Promise<VoxelDraft> {
  const gltf = await new Promise<{ scene: THREE.Object3D }>((ok, bad) => new GLTFLoader().parse(data, '', ok as never, bad));
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  if (!isFinite(size.x) || size.length() === 0) throw new Error('empty model');
  const maxH = Math.min(MAX_H, opt.maxH || MAX_H);
  const tx = opt.fw * opt.res, tz = opt.fd * opt.res;
  const s = Math.min(tx / Math.max(size.x, 1e-6), tz / Math.max(size.z, 1e-6), maxH / Math.max(size.y, 1e-6));
  const sx = Math.max(1, Math.min(tx, Math.ceil(size.x * s))), sz = Math.max(1, Math.min(tz, Math.ceil(size.z * s))), sy = Math.max(1, Math.min(maxH, Math.ceil(size.y * s)));
  const d: VoxelDraft = { sx: tx, sy, sz: tz, res: opt.res, palette: [], cells: new Uint8Array(tx * sy * tz) };
  const ox = Math.floor((tx - sx) / 2), oz = Math.floor((tz - sz) / 2);
  const occ = new Uint8Array(d.cells.length);
  const acc = new Float32Array(d.cells.length * 4);
  const texCache = new Map<THREE.Texture, ImageData | null>();
  const texData = (t: THREE.Texture | null | undefined): ImageData | null => {
    if (!t || !t.image) return null;
    if (texCache.has(t)) return texCache.get(t)!;
    let out: ImageData | null = null;
    try {
      const im = t.image as CanvasImageSource & { width: number; height: number };
      const c = document.createElement('canvas');
      c.width = Math.min(512, im.width); c.height = Math.min(512, im.height);
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(im, 0, 0, c.width, c.height);
      out = g.getImageData(0, 0, c.width, c.height);
    } catch { out = null; }
    texCache.set(t, out);
    return out;
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const uv = geo.getAttribute('uv');
    const vc = geo.getAttribute('color');
    const index = geo.getIndex();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = (mats[gr.materialIndex ?? 0] || mats[0]) as THREE.MeshStandardMaterial;
      const base = mat && mat.color ? mat.color : new THREE.Color('#c0cbdc');
      const tex = texData(mat && mat.map);
      for (let t = gr.start; t + 2 < gr.start + gr.count; t += 3) {
        const i0 = index ? index.getX(t) : t, i1 = index ? index.getX(t + 1) : t + 1, i2 = index ? index.getX(t + 2) : t + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld).sub(box.min).multiplyScalar(s);
        b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld).sub(box.min).multiplyScalar(s);
        c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld).sub(box.min).multiplyScalar(s);
        // sample a hair inside the surface so faces lying exactly on voxel borders don't flicker between two cells
        const nrm = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize().multiplyScalar(-0.02);
        const len = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        const n = Math.min(400, Math.max(1, Math.ceil(len * 2)));
        for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
          const w1 = i / n, w2 = j / n, w0 = 1 - w1 - w2;
          p.set(a.x * w0 + b.x * w1 + c.x * w2, a.y * w0 + b.y * w1 + c.y * w2, a.z * w0 + b.z * w1 + c.z * w2).add(nrm);
          const vx = Math.min(sx - 1, Math.floor(p.x)) + ox, vy = Math.min(sy - 1, Math.floor(p.y)), vz = Math.min(sz - 1, Math.floor(p.z)) + oz;
          if (vx < 0 || vy < 0 || vz < 0) continue;
          col.copy(base);
          if (tex && uv) {
            let u = uv.getX(i0) * w0 + uv.getX(i1) * w1 + uv.getX(i2) * w2;
            let v = uv.getY(i0) * w0 + uv.getY(i1) * w1 + uv.getY(i2) * w2;
            u -= Math.floor(u); v -= Math.floor(v);
            const px = Math.min(tex.width - 1, Math.floor(u * tex.width)), py = Math.min(tex.height - 1, Math.floor(v * tex.height));
            const k = (py * tex.width + px) * 4;
            col.multiply(new THREE.Color().setRGB(tex.data[k] / 255, tex.data[k + 1] / 255, tex.data[k + 2] / 255, THREE.SRGBColorSpace));
          }
          if (vc) col.multiply(new THREE.Color(vc.getX(i0) * w0 + vc.getX(i1) * w1 + vc.getX(i2) * w2, vc.getY(i0) * w0 + vc.getY(i1) * w1 + vc.getY(i2) * w2, vc.getZ(i0) * w0 + vc.getZ(i1) * w1 + vc.getZ(i2) * w2));
          const srgb = col.clone().convertLinearToSRGB();
          const k = idx3(d, vx, vy, vz);
          occ[k] = 1;
          acc[k * 4] += srgb.r * 255; acc[k * 4 + 1] += srgb.g * 255; acc[k * 4 + 2] += srgb.b * 255; acc[k * 4 + 3] += 1;
        }
      }
    }
  });
  return finishColors(d, occ, acc, opt.colors);
}

// ───────────────────────── MagicaVoxel (.vox) ─────────────────────────
export function voxToDraft(buf: ArrayBuffer, opt: { colors: ColorMode; res: number }): VoxelDraft {
  const dv = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (tag(0) !== 'VOX ') throw new Error('not a .vox file');
  let size: [number, number, number] | null = null;
  let xyzi: [number, number, number, number][] = [];
  let rgba: number[] | null = null;
  let o = 8;
  const walk = (end: number) => {
    while (o + 12 <= end) {
      const id = tag(o), n = dv.getUint32(o + 4, true), kids = dv.getUint32(o + 8, true);
      const body = o + 12;
      if (id === 'SIZE' && !size) size = [dv.getUint32(body, true), dv.getUint32(body + 4, true), dv.getUint32(body + 8, true)];
      else if (id === 'XYZI' && !xyzi.length) {
        const cnt = dv.getUint32(body, true);
        xyzi = Array.from({ length: cnt }, (_, i) => [dv.getUint8(body + 4 + i * 4), dv.getUint8(body + 5 + i * 4), dv.getUint8(body + 6 + i * 4), dv.getUint8(body + 7 + i * 4)]);
      } else if (id === 'RGBA') rgba = Array.from({ length: 256 }, (_, i) => dv.getUint32(body + i * 4, true));
      o = body + n;
      if (id === 'MAIN') walk(o + kids);
      else o += kids;
    }
  };
  walk(buf.byteLength);
  if (!size) throw new Error('no SIZE chunk');
  const [vx, vy, vz] = size as [number, number, number];
  const sx = Math.min(64, vx), sz = Math.min(64, vy), sy = Math.min(MAX_H, vz);
  const d: VoxelDraft = { sx, sy, sz, res: opt.res, palette: [], cells: new Uint8Array(sx * sy * sz) };
  const occ = new Uint8Array(d.cells.length), acc = new Float32Array(d.cells.length * 4);
  for (const [x, y, z, ci] of xyzi) {
    if (x >= sx || y >= sz || z >= sy) continue;
    const k = idx3(d, x, z, sz - 1 - y);
    const c = rgba ? (rgba as number[])[(ci - 1) & 255] : 0xff8b9bb4;
    occ[k] = 1;
    acc[k * 4] = c & 255; acc[k * 4 + 1] = (c >> 8) & 255; acc[k * 4 + 2] = (c >> 16) & 255; acc[k * 4 + 3] = 1;
  }
  return finishColors(d, occ, acc, opt.colors);
}

// ───────────────────────── thumbnails ─────────────────────────
let thumbR: THREE.WebGLRenderer | null = null;
export function renderVoxelThumb(m: VoxelModel | VoxelDraft, px = 112): string {
  try {
    if (!thumbR) {
      thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbR.setPixelRatio(1);
    }
    thumbR.setSize(px, px, false);
    const cells = 'cells' in m ? m.cells : decodeVoxels(m);
    const geo = voxelGeometry(m as VoxelModel, cells, 1);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#5a6988', 1.6));
    const sun = new THREE.DirectionalLight('#fff4dd', 1.6);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    scene.add(new THREE.Mesh(geo, voxelMaterial()));
    const span = Math.max(m.sx, m.sy, m.sz);
    const cam = new THREE.OrthographicCamera(-span * 0.62, span * 0.62, span * 0.62, -span * 0.62, 0.1, span * 10);
    cam.position.set(span * 1.6, m.sy / 2 + span * 1.25, span * 1.9);
    cam.lookAt(0, m.sy * 0.45, 0);
    thumbR.setClearColor(0x000000, 0);
    thumbR.render(scene, cam);
    const url = thumbR.domElement.toDataURL('image/png');
    geo.dispose();
    return url;
  } catch {
    return '';
  }
}
export function disposeThumbRenderer() {
  thumbR?.dispose();
  thumbR = null;
}

export const countVoxels = (d: VoxelDraft) => d.cells.reduce((n, v) => n + (v ? 1 : 0), 0);
export const readFileBuffer = (f: File) => f.arrayBuffer();
