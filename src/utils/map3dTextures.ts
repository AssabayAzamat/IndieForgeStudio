/**
 * Procedural pixel-art textures for the 3D diorama map.
 *
 * The whole ground plane is painted into ONE canvas (16 texels per tile) instead of being built
 * from thousands of DOM tiles: this is both far faster and lets us blend materials, add shoreline
 * foam, ambient occlusion and cast shadows that per-tile divs could never show.
 */
import type { TileType } from '../types/game';
import type { Map3DThemeDef } from './map3dCatalog';

export const TEX = 16; // texels per tile

type RGB = [number, number, number];

const rgbCache = new Map<string, RGB>();
export function hexRgb(hex: string): RGB {
  const hit = rgbCache.get(hex);
  if (hit) return hit;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const v: RGB = [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  rgbCache.set(hex, v);
  return v;
}

/** Hue-shifted shade: negative → toward cool purple-black, positive → toward warm cream. */
export function shade(c: RGB, amt: number): RGB {
  if (amt === 0) return c;
  const t = amt < 0 ? [24, 20, 37] : [255, 246, 213];
  const k = Math.min(1, Math.abs(amt));
  return [c[0] + (t[0] - c[0]) * k, c[1] + (t[1] - c[1]) * k, c[2] + (t[2] - c[2]) * k];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export const rgbCss = (c: RGB, a = 1) =>
  a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** Fast deterministic hash → [0,1). */
export function hash(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise for large-scale colour patches. */
function valueNoise(x: number, y: number, s: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

type Mat =
  | 'grass'
  | 'flower'
  | 'sand'
  | 'marble'
  | 'wood'
  | 'flagstone'
  | 'tech'
  | 'cobble'
  | 'dirt'
  | 'carpet'
  | 'sandstone'
  | 'neon'
  | 'water';

const SOFT_GROUND = new Set<Mat>(['grass', 'flower', 'sand']);
const ERODIBLE = new Set<Mat>(['cobble', 'dirt', 'sandstone']);

function materialFor(tile: TileType, theme: Map3DThemeDef): Mat {
  if (tile === 'water') return 'water';
  if (tile === 'path' || tile === 'stone') return theme.pathStyle;
  if (tile === 'wood') return 'wood';
  if (tile === 'flower') return theme.floorStyle === 'grass' ? 'flower' : theme.floorStyle;
  return theme.floorStyle;
}

interface Palette {
  floorA: RGB;
  floorB: RGB;
  path: RGB;
  water: RGB;
  trim: RGB;
  wallTop: RGB;
  wood: RGB;
}

function texel(
  mat: Mat,
  gx: number,
  gy: number,
  lx: number,
  ly: number,
  cx: number,
  cy: number,
  p: Palette,
): RGB {
  const n = hash(gx, gy, 7);
  switch (mat) {
    case 'grass':
    case 'flower': {
      const patch = valueNoise(gx / 40, gy / 40, 3);
      let c = mix(p.floorB, p.floorA, patch);
      if (n < 0.09) c = shade(c, -0.14);
      else if (n > 0.93) c = shade(c, 0.12);
      // little grass tufts: light tip with a dark root below
      if (hash(gx, gy, 11) < 0.022) c = shade(c, 0.22);
      else if (hash(gx, gy - 1, 11) < 0.022) c = shade(c, -0.22);
      if (mat === 'flower') {
        for (let k = 0; k < 3; k++) {
          const fx = 2 + Math.floor(hash(cx, cy, 20 + k) * 12);
          const fy = 2 + Math.floor(hash(cx, cy, 30 + k) * 12);
          const d = Math.abs(lx - fx) + Math.abs(ly - fy);
          if (d === 0) return [254, 231, 97];
          if (d === 1) return k === 0 ? [246, 117, 122] : k === 1 ? [255, 255, 255] : [44, 232, 245];
        }
      }
      return c;
    }
    case 'sand': {
      const patch = valueNoise(gx / 32, gy / 32, 5);
      let c = mix(p.floorB, p.floorA, patch);
      const ripple = (gx + gy * 2 + Math.floor(valueNoise(gx / 20, gy / 20, 9) * 14)) % 12;
      if (ripple === 0) c = shade(c, 0.14);
      else if (ripple === 1) c = shade(c, -0.08);
      if (n < 0.05) c = shade(c, -0.12);
      return c;
    }
    case 'marble': {
      let c = (cx + cy) % 2 === 0 ? p.floorA : p.floorB;
      const vein = Math.abs(Math.sin(gx * 0.31 + gy * 0.67 + valueNoise(gx / 10, gy / 10, 4) * 7));
      if (vein < 0.07) c = shade(c, 0.22);
      if (lx === 0 || ly === 0) c = shade(c, 0.12);
      else if (lx === TEX - 1 || ly === TEX - 1) c = shade(c, -0.25);
      return c;
    }
    case 'wood': {
      const plank = Math.floor(gy / 4);
      let c = shade(p.wood, (hash(plank, 0, 2) - 0.5) * 0.18);
      if (gy % 4 === 3) return shade(c, -0.38);
      if ((gx + Math.floor(hash(plank, 1, 2) * 64)) % 40 === 0) return shade(c, -0.32);
      if (hash(gx >> 2, gy, 6) < 0.12) c = shade(c, -0.08);
      if (gy % 4 === 0) c = shade(c, 0.08);
      return c;
    }
    case 'flagstone': {
      const row = Math.floor(gy / 8);
      const off = row % 2 ? 4 : 0;
      const u = (gx + off) % 8;
      const v = gy % 8;
      const stone = hash(Math.floor((gx + off) / 8), row, 4);
      let c = shade((cx + cy) % 2 ? p.floorA : p.floorB, (stone - 0.5) * 0.22);
      if (u === 7 || v === 7) return shade(c, -0.45);
      if (u === 0 || v === 0) c = shade(c, 0.14);
      if (n < 0.06) c = shade(c, -0.15);
      return c;
    }
    case 'tech': {
      let c = (cx + cy) % 2 ? p.floorA : p.floorB;
      if (lx === 0 || ly === 0) c = mix(c, p.trim, 0.28);
      else if (lx === TEX - 1 || ly === TEX - 1) c = shade(c, -0.4);
      if ((lx === 3 || lx === 12) && (ly === 3 || ly === 12)) c = shade(c, -0.3);
      if (lx === 8 && ly === 8 && hash(cx, cy, 8) < 0.2) return p.trim;
      return c;
    }
    case 'cobble': {
      const row = Math.floor(gy / 4);
      const off = row % 2 ? 3 : 0;
      const u = (gx + off) % 6;
      const v = gy % 4;
      const stone = hash(Math.floor((gx + off) / 6), row, 1);
      let c = shade(p.path, (stone - 0.5) * 0.3);
      if (u === 5 || v === 3) return shade(p.path, -0.42);
      if (v === 0 && u < 4) c = shade(c, 0.16);
      if ((u === 0 && v === 2) || (u === 4 && v === 2)) c = shade(c, -0.12);
      return c;
    }
    case 'dirt': {
      const patch = valueNoise(gx / 18, gy / 18, 12);
      let c = shade(p.path, (patch - 0.5) * 0.22);
      if (n < 0.05) c = shade(c, -0.3);
      else if (n > 0.965) c = shade(c, 0.24);
      return c;
    }
    case 'carpet': {
      let c = p.path;
      const dx = Math.abs(lx - 7.5);
      const dy = Math.abs(ly - 7.5);
      if (Math.abs(dx + dy - 6) < 0.6) c = mix(c, p.trim, 0.45);
      if (n < 0.08) c = shade(c, -0.07);
      return c;
    }
    case 'sandstone': {
      const u = gx % 8;
      const v = gy % 8;
      let c = shade(p.path, (hash(gx >> 3, gy >> 3, 3) - 0.5) * 0.18);
      if (u === 7 || v === 7) return shade(c, -0.3);
      if (u === 0 || v === 0) c = shade(c, 0.12);
      if (n < 0.06) c = shade(c, -0.1);
      return c;
    }
    case 'neon': {
      let c = p.path;
      if (n < 0.08) c = shade(c, -0.1);
      if (ly === 7 || ly === 8) {
        if ((gx >> 2) % 2 === 0) return mix(c, p.trim, 0.65);
      }
      return c;
    }
    case 'water':
    default: {
      let c = p.water;
      const wave = (gx * 2 + gy * 5 + Math.floor(valueNoise(gx / 12, gy / 12, 13) * 22)) % 17;
      if (wave === 0 && ly % 4 === 1) c = shade(c, 0.32);
      else if (wave === 1 && ly % 4 === 1) c = shade(c, 0.16);
      if (hash(gx, gy, 17) > 0.996) c = [255, 255, 255];
      return c;
    }
  }
}

export interface FloorPaintInput {
  w: number;
  h: number;
  tiles: TileType[];
  elevations: number[];
  theme: Map3DThemeDef;
  showGrid: boolean;
}

/** Paints the entire ground plane (materials, transitions, foam, AO, cast shadows, grid). */
export function paintFloor(canvas: HTMLCanvasElement, input: FloorPaintInput) {
  const { w, h, tiles, elevations, theme, showGrid } = input;
  const W = w * TEX;
  const H = h * TEX;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal: Palette = {
    floorA: hexRgb(theme.floorEven),
    floorB: hexRgb(theme.floorOdd),
    path: hexRgb(theme.pathBg),
    water: hexRgb(theme.waterBg),
    trim: hexRgb(theme.trim),
    wallTop: hexRgb(theme.wallTop),
    // Wooden floors use the theme floor only when the whole theme is wooden (manor); otherwise real wood.
    wood: theme.floorStyle === 'wood' ? hexRgb(theme.floorEven) : hexRgb('#9a6a3e'),
  };

  const mats: Mat[] = new Array(w * h);
  for (let i = 0; i < w * h; i++) mats[i] = materialFor(tiles[i] || 'grass', theme);
  const matAt = (x: number, y: number): Mat | null =>
    x < 0 || y < 0 || x >= w || y >= h ? null : mats[y * w + x];
  const elevAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : elevations[y * w + x] || 0;

  const img = ctx.createImageData(W, H);
  const data = img.data;
  const foam: RGB = [235, 248, 255];

  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const mat = mats[cy * w + cx];
      const nN = matAt(cx, cy - 1);
      const nS = matAt(cx, cy + 1);
      const nW = matAt(cx - 1, cy);
      const nE = matAt(cx + 1, cy);
      const isWater = mat === 'water';
      const erodible = ERODIBLE.has(mat);
      // depth: water tiles fully surrounded by water are a bit darker
      const deep = isWater && nN === 'water' && nS === 'water' && nW === 'water' && nE === 'water';

      for (let ly = 0; ly < TEX; ly++) {
        for (let lx = 0; lx < TEX; lx++) {
          const gx = cx * TEX + lx;
          const gy = cy * TEX + ly;
          let useMat: Mat = mat;

          // Organic edges: soft ground (grass/sand) nibbles into paths so tiles don't look square.
          if (erodible) {
            const r = hash(gx, gy, 21);
            if (ly <= 1 && nN && SOFT_GROUND.has(nN) && r < (ly === 0 ? 0.55 : 0.2)) useMat = nN;
            else if (ly >= TEX - 2 && nS && SOFT_GROUND.has(nS) && r < (ly === TEX - 1 ? 0.55 : 0.2)) useMat = nS;
            else if (lx <= 1 && nW && SOFT_GROUND.has(nW) && r < (lx === 0 ? 0.55 : 0.2)) useMat = nW;
            else if (lx >= TEX - 2 && nE && SOFT_GROUND.has(nE) && r < (lx === TEX - 1 ? 0.55 : 0.2)) useMat = nE;
          }

          let c = texel(useMat, gx, gy, lx, ly, cx, cy, pal);

          if (isWater) {
            if (deep) c = shade(c, -0.12);
            // shoreline foam where water meets land
            let edge = 99;
            if (nN && nN !== 'water') edge = Math.min(edge, ly);
            if (nS && nS !== 'water') edge = Math.min(edge, TEX - 1 - ly);
            if (nW && nW !== 'water') edge = Math.min(edge, lx);
            if (nE && nE !== 'water') edge = Math.min(edge, TEX - 1 - lx);
            const wobble = hash(gx, gy, 31) < 0.35 ? 1 : 0;
            if (edge + wobble <= 0) c = mix(c, foam, 0.75);
            else if (edge + wobble <= 1) c = mix(c, foam, 0.35);
            else if (edge <= 3) c = shade(c, 0.06);
          } else {
            // dark wet bank next to water
            const bank =
              (ly === TEX - 1 && nS === 'water') ||
              (ly === 0 && nN === 'water') ||
              (lx === 0 && nW === 'water') ||
              (lx === TEX - 1 && nE === 'water');
            if (bank) c = shade(c, -0.3);
          }

          const o = (gy * W + gx) * 4;
          data[o] = c[0];
          data[o + 1] = c[1];
          data[o + 2] = c[2];
          data[o + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  // ── Cast shadows from raised terrain (sun from the north-west) ──
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = W;
  shadowCanvas.height = H;
  const sctx = shadowCanvas.getContext('2d');
  if (sctx) {
    sctx.fillStyle = '#000';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const e = elevations[y * w + x] || 0;
        if (e <= 0) continue;
        const off = Math.min(TEX * 1.4, e * TEX * 0.42);
        const x0 = x * TEX;
        const y0 = y * TEX;
        sctx.beginPath();
        sctx.moveTo(x0 + TEX, y0);
        sctx.lineTo(x0 + TEX + off, y0 + off);
        sctx.lineTo(x0 + TEX + off, y0 + TEX + off);
        sctx.lineTo(x0 + off, y0 + TEX + off);
        sctx.lineTo(x0, y0 + TEX);
        sctx.lineTo(x0, y0);
        sctx.closePath();
        sctx.fill();
      }
    }
    ctx.save();
    ctx.globalAlpha = 0.26;
    ctx.drawImage(shadowCanvas, 0, 0);
    ctx.restore();
  }

  // ── Ambient occlusion where flat ground meets a raised block ──
  const AO = 5;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((elevations[y * w + x] || 0) > 0) continue;
      const x0 = x * TEX;
      const y0 = y * TEX;
      const edges: [boolean, number, number, number, number, number, number, number, number][] = [
        [elevAt(x, y - 1) > 0, x0, y0, TEX, AO, x0, y0, x0, y0 + AO],
        [elevAt(x, y + 1) > 0, x0, y0 + TEX - AO, TEX, AO, x0, y0 + TEX, x0, y0 + TEX - AO],
        [elevAt(x - 1, y) > 0, x0, y0, AO, TEX, x0, y0, x0 + AO, y0],
        [elevAt(x + 1, y) > 0, x0 + TEX - AO, y0, AO, TEX, x0 + TEX, y0, x0 + TEX - AO, y0],
      ];
      for (const [on, rx, ry, rw, rh, gx0, gy0, gx1, gy1] of edges) {
        if (!on) continue;
        const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
        g.addColorStop(0, 'rgba(10,8,20,0.42)');
        g.addColorStop(1, 'rgba(10,8,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(rx, ry, rw, rh);
      }
    }
  }

  if (showGrid) {
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (let x = 1; x < w; x++) ctx.fillRect(x * TEX, 0, 1, H);
    for (let y = 1; y < h; y++) ctx.fillRect(0, y * TEX, W, 1);
  }
}

// ─────────────────────────── small repeating textures (data URLs) ───────────────────────────

const texCache = new Map<string, string>();

function makeTexture(key: string, size: number, painter: (x: number, y: number) => RGB): string {
  const hit = texCache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = painter(x, y);
      const o = (y * size + x) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = `url("${canvas.toDataURL()}")`;
  texCache.set(key, url);
  return url;
}

/** Top face of a raised terrain block. */
export function terrainTopTexture(theme: Map3DThemeDef, elev: number): string {
  const masonry = !theme.natural && elev >= 2;
  return makeTexture(`top:${theme.id}:${masonry ? 'm' : 'n'}`, TEX, (x, y) => {
    const base = hexRgb(theme.wallTop);
    if (masonry) {
      const row = y >> 2;
      const u = (x + (row % 2 ? 4 : 0)) % 8;
      let c = shade(base, (hash(x >> 3, row, 2) - 0.5) * 0.2);
      if (u === 7 || y % 4 === 3) return shade(base, -0.35);
      if (y % 4 === 0) c = shade(c, 0.12);
      return c;
    }
    let c = shade(base, (valueNoise(x / 6, y / 6, 4) - 0.5) * 0.18);
    const n = hash(x, y, 9);
    if (n < 0.1) c = shade(c, -0.14);
    else if (n > 0.92) c = shade(c, 0.16);
    return c;
  });
}

/**
 * Side face of a raised block. `vertical` = strata run along the element's Y axis
 * (needed for east/west faces whose local X axis points up).
 */
export function terrainSideTexture(theme: Map3DThemeDef, vertical: boolean): string {
  const masonry = !theme.natural;
  return makeTexture(`side:${theme.id}:${vertical ? 'v' : 'h'}`, TEX, (px, py) => {
    const x = vertical ? py : px;
    const y = vertical ? px : py;
    const base = hexRgb(theme.wallFront);
    if (masonry) {
      const row = y >> 2;
      const u = (x + (row % 2 ? 4 : 0)) % 8;
      let c = shade(base, (hash((x + (row % 2 ? 4 : 0)) >> 3, row, 5) - 0.5) * 0.22);
      if (u === 7 || y % 4 === 3) return mix(shade(base, -0.4), hexRgb(theme.trim), 0.12);
      if (y % 4 === 0) c = shade(c, 0.1);
      return c;
    }
    // rock strata with cracks
    const band = Math.floor((y + Math.floor(valueNoise(x / 5, 0, 6) * 3)) / 4);
    let c = shade(base, (hash(band, 0, 3) - 0.5) * 0.24);
    if ((y + Math.floor(valueNoise(x / 5, 0, 6) * 3)) % 4 === 0) c = shade(c, -0.18);
    const n = hash(x, y, 14);
    if (n < 0.07) c = shade(c, -0.25);
    else if (n > 0.95) c = shade(c, 0.15);
    return c;
  });
}

/** Building facade texture. */
export function wallTexture(kind: 'plaster' | 'siding' | 'stone' | 'brick', color: string, vertical: boolean): string {
  return makeTexture(`wall:${kind}:${color}:${vertical ? 'v' : 'h'}`, TEX, (px, py) => {
    const x = vertical ? py : px;
    const y = vertical ? px : py;
    const base = hexRgb(color);
    if (kind === 'siding') {
      if (y % 4 === 3) return shade(base, -0.22);
      if (y % 4 === 0) return shade(base, 0.08);
      return shade(base, (hash(x, y, 2) - 0.5) * 0.04);
    }
    if (kind === 'stone' || kind === 'brick') {
      const bh = kind === 'brick' ? 3 : 4;
      const bw = kind === 'brick' ? 6 : 8;
      const row = Math.floor(y / bh);
      const u = (x + (row % 2 ? bw / 2 : 0)) % bw;
      let c = shade(base, (hash(Math.floor((x + (row % 2 ? bw / 2 : 0)) / bw), row, 7) - 0.5) * 0.26);
      if (u === bw - 1 || y % bh === bh - 1) return shade(base, -0.3);
      if (y % bh === 0) c = shade(c, 0.1);
      return c;
    }
    // plaster: subtle stucco noise
    const n = hash(x, y, 4);
    return shade(base, n < 0.12 ? -0.06 : n > 0.9 ? 0.05 : 0);
  });
}

/** Roof shingles; rows run along the element's X axis (parallel to the ridge). */
export function roofTexture(color: string): string {
  return makeTexture(`roof:${color}`, TEX, (x, y) => {
    const base = hexRgb(color);
    const row = y >> 2;
    const u = (x + (row % 2 ? 2 : 0)) % 4;
    let c = shade(base, (hash((x + (row % 2 ? 2 : 0)) >> 2, row, 9) - 0.5) * 0.2);
    if (y % 4 === 3) return shade(base, -0.38);
    if (u === 3) c = shade(c, -0.15);
    if (y % 4 === 0) c = shade(c, 0.12);
    return c;
  });
}

/** Leafy texture for hedges. */
export function foliageTexture(color: string): string {
  return makeTexture(`leaf:${color}`, TEX, (x, y) => {
    const base = hexRgb(color);
    const n = hash(x, y, 3);
    const blob = valueNoise(x / 3, y / 3, 8);
    let c = shade(base, (blob - 0.5) * 0.4);
    if (n < 0.12) c = shade(c, -0.25);
    else if (n > 0.9) c = shade(c, 0.25);
    return c;
  });
}
