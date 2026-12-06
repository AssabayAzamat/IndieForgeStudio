import * as THREE from 'three';

/**
 * Custom 3D objects made in the Object Workshop. Everything users bring in (hand-built, image, 5 photos,
 * Blender .glb, MagicaVoxel .vox) ends up as one of these voxel models, so it always matches the
 * blocky, flat-lit look of the built-in objects.
 */
export interface VoxelModel {
  id: string;
  name: string;
  /** Grid size in voxels: x = width, y = height, z = depth. */
  sx: number;
  sy: number;
  sz: number;
  /** Voxels per map tile (8 = a 1×1 object is 8 voxels wide). */
  res: number;
  palette: string[];
  /** Run-length encoded cells, pairs of [paletteIndex + 1 (0 = empty), count], order x → z → y. */
  rle: number[];
  footprintW: number;
  footprintH: number;
  solid: boolean;
  /** Bumped on every save so placed copies on maps rebuild. */
  rev: number;
  thumb?: string;
  category?: string;
  createdAt?: number;
}

/** ENDESGA-32 — the palette the whole editor UI and built-in art are drawn in. */
export const STYLE_PALETTE = [
  '#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633',
  '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
  '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
  '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569',
];

export const idx3 = (m: { sx: number; sz: number }, x: number, y: number, z: number) => (y * m.sz + z) * m.sx + x;

export function decodeVoxels(m: VoxelModel): Uint8Array {
  const n = m.sx * m.sy * m.sz;
  const out = new Uint8Array(n);
  let p = 0;
  for (let i = 0; i + 1 < m.rle.length && p < n; i += 2) {
    const v = m.rle[i];
    const c = Math.min(m.rle[i + 1], n - p);
    if (v) out.fill(v, p, p + c);
    p += c;
  }
  return out;
}

export function encodeVoxels(cells: Uint8Array): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < cells.length) {
    const v = cells[i];
    let j = i + 1;
    while (j < cells.length && cells[j] === v) j++;
    out.push(v, j - i);
    i = j;
  }
  return out;
}

// ── shared library (editor sets it from the project; exported games set it from PROJECT) ──
let LIB = new Map<string, VoxelModel>();
export function setVoxelLibrary(list: VoxelModel[] | undefined | null) {
  const next = new Map<string, VoxelModel>();
  for (const m of list || []) if (m && m.id) next.set(m.id, m);
  LIB = next;
}
export const getVoxelModel = (id: string | undefined | null) => (id ? LIB.get(id) : undefined);

// ── meshing ──
const FACES: { n: [number, number, number]; c: [number, number, number][]; shade: number }[] = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.86 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.86 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.6 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.93 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.93 },
];

const hash = (x: number, y: number, z: number) => {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/**
 * Builds a single mesh with only the visible faces, per-vertex ambient occlusion and a tiny per-voxel
 * brightness jitter (reads as hand-painted texture, like the built-in models).
 * The model sits on y = 0, centred on x/z; `unit` = world size of one voxel.
 */
export function voxelGeometry(m: VoxelModel, cells: Uint8Array, unit: number, center = true): THREE.BufferGeometry {
  const { sx, sy, sz } = m;
  const solid = (x: number, y: number, z: number) =>
    x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz && cells[idx3(m, x, y, z)] !== 0;
  const cols = m.palette.map((c) => new THREE.Color(c));
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const ind: number[] = [];
  const ox = center ? -sx / 2 : 0;
  const oz = center ? -sz / 2 : 0;
  const tmp = new THREE.Color();
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const v = cells[idx3(m, x, y, z)];
        if (!v) continue;
        const base = cols[v - 1] || cols[0] || new THREE.Color('#ff00ff');
        const jitter = 0.95 + hash(x, y, z) * 0.08;
        for (const f of FACES) {
          const [nx, ny, nz] = f.n;
          if (solid(x + nx, y + ny, z + nz)) continue;
          const start = pos.length / 3;
          const ao: number[] = [];
          for (const [cx, cy, cz] of f.c) {
            // neighbours around this corner, on the outside of the face
            const dx = cx ? 1 : -1, dy = cy ? 1 : -1, dz = cz ? 1 : -1;
            const px = x + nx, py = y + ny, pz = z + nz;
            let s1: boolean, s2: boolean, cr: boolean;
            if (nx) { s1 = solid(px, y + dy, z); s2 = solid(px, y, z + dz); cr = solid(px, y + dy, z + dz); }
            else if (ny) { s1 = solid(x + dx, py, z); s2 = solid(x, py, z + dz); cr = solid(x + dx, py, z + dz); }
            else { s1 = solid(x + dx, y, pz); s2 = solid(x, y + dy, pz); cr = solid(x + dx, y + dy, pz); }
            const occ = s1 && s2 ? 3 : (s1 ? 1 : 0) + (s2 ? 1 : 0) + (cr ? 1 : 0);
            const a = 1 - occ * 0.14;
            ao.push(a);
            pos.push((x + cx + ox) * unit, (y + cy) * unit, (z + cz + oz) * unit);
            nor.push(nx, ny, nz);
            tmp.copy(base).multiplyScalar(f.shade * jitter * a);
            col.push(tmp.r, tmp.g, tmp.b);
          }
          // flip the quad diagonal so AO interpolates without the classic anisotropy artefact
          if (ao[0] + ao[2] > ao[1] + ao[3]) ind.push(start, start + 1, start + 2, start, start + 2, start + 3);
          else ind.push(start + 1, start + 2, start + 3, start + 1, start + 3, start);
        }
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(ind);
  g.computeBoundingSphere();
  return g;
}

let voxMat: THREE.MeshLambertMaterial | null = null;
export const voxelMaterial = () => (voxMat ||= new THREE.MeshLambertMaterial({ vertexColors: true }));

const meshCache = new Map<string, THREE.BufferGeometry>();
/** Map-ready model (cached per model revision). */
export function buildVoxelObject(m: VoxelModel): THREE.Group {
  const key = `${m.id}#${m.rev}`;
  let g = meshCache.get(key);
  if (!g) {
    for (const k of meshCache.keys()) if (k.startsWith(m.id + '#')) { meshCache.get(k)!.dispose(); meshCache.delete(k); }
    g = voxelGeometry(m, decodeVoxels(m), 1 / (m.res || 8));
    meshCache.set(key, g);
  }
  const grp = new THREE.Group();
  const mesh = new THREE.Mesh(g, voxelMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  grp.add(mesh);
  return grp;
}

// ── colour helpers used by the converters ──
const toLab = (r: number, g: number, b: number) => {
  // cheap perceptual-ish space (weighted RGB) — good enough to snap to 32 colours
  return [r * 0.3, g * 0.59, b * 0.11, r, g, b];
};
export function nearestIndex(palette: string[], r: number, g: number, b: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const c = parseInt(palette[i].slice(1), 16);
    const pr = (c >> 16) & 255, pg = (c >> 8) & 255, pb = c & 255;
    const dr = r - pr, dg = g - pg, db = b - pb;
    const rm = (r + pr) / 2;
    const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
    if (d < bd) { bd = d; best = i; }
  }
  void toLab;
  return best;
}

/** Small palette (k-means) for "keep original colours" mode. */
export function kmeansPalette(samples: [number, number, number][], k = 16): string[] {
  if (!samples.length) return STYLE_PALETTE.slice();
  const step = Math.max(1, Math.floor(samples.length / 4000));
  const pts = samples.filter((_, i) => i % step === 0);
  let cent = Array.from({ length: Math.min(k, pts.length) }, (_, i) => pts[Math.floor((i * pts.length) / Math.min(k, pts.length))].slice() as [number, number, number]);
  for (let it = 0; it < 8; it++) {
    const acc = cent.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0, bd = Infinity;
      cent.forEach((c, i) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; bi = i; } });
      const a = acc[bi]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++;
    }
    cent = cent.map((c, i) => (acc[i][3] ? [acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3]] : c)) as [number, number, number][];
  }
  const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return [...new Set(cent.map((c) => `#${hex(c[0])}${hex(c[1])}${hex(c[2])}`))];
}
