/**
 * Low-poly, pixel-textured models for every map object type. Units: 1 = one map cell, Y is up.
 * Each builder returns a Group centred on its footprint with the floor at y = 0. Geometries and
 * materials are cached and shared, so a town of hundreds of props costs a few dozen GPU buffers.
 */
import * as THREE from 'three';
import { buildVoxelObject, type VoxelModel } from './voxel';
import {
  barkTex,
  canvasTexture,
  cobbleTex,
  facadeTex,
  grassTex,
  leafTex,
  metalTex,
  roofTex,
  shade,
  slabTex,
  TEX,
  wallTex,
  waterTex,
  woodTex,
} from './textures';

export interface BoxSpec {
  wallFront: string;
  wallSide: string;
  roofTop: string;
  roofTrim: string;
  heightFactor: number;
  windows: number;
  hasDoor: boolean;
  isFence?: boolean;
  isHedge?: boolean;
  wallTexture?: string;
  roof?: 'gable' | 'flat';
  chimney?: boolean;
  awning?: string;
}

export interface ModelOptions {
  type: string;
  fw: number;
  fh: number;
  heightPx: number;
  box?: BoxSpec;
  /** Fence / hedge neighbours in world space: N=1, E=2, S=4, W=8. */
  conn?: number;
  /** Fence orientation when it has no neighbours. */
  alongZ?: boolean;
  customImage?: HTMLImageElement | null;
  /** Workshop-made voxel model (custom objects). */
  voxel?: VoxelModel;
  night?: boolean;
}

const matCache = new Map<string, THREE.Material>();
const geoCache = new Map<string, THREE.BufferGeometry>();

export function lambert(key: string, make: () => THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  let m = matCache.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) {
    m = new THREE.MeshLambertMaterial(make());
    matCache.set(key, m);
  }
  return m;
}
const color = (c: string) => lambert(`c:${c}`, () => ({ color: new THREE.Color(c) }));
const textured = (key: string, map: THREE.Texture, tint = '#ffffff', extra: THREE.MeshLambertMaterialParameters = {}) =>
  lambert(`t:${key}:${tint}:${JSON.stringify(extra)}`, () => ({ map, color: new THREE.Color(tint), ...extra }));

function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
const box = (w: number, h: number, d: number) => geo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt: number, rb: number, h: number, seg = 10) =>
  geo(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const cone = (r: number, h: number, seg = 9) => geo(`cone:${r}:${h}:${seg}`, () => new THREE.ConeGeometry(r, h, seg));
const sphere = (r: number, seg = 8) => geo(`sph:${r}:${seg}`, () => new THREE.IcosahedronGeometry(r, 1));

function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  return o;
}

/** Box whose texture repeats once per cell on every face (so walls/hedges don't stretch). */
function tiledBox(w: number, h: number, d: number): THREE.BoxGeometry {
  return geo(`tbox:${w}:${h}:${d}`, () => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    // faces: +x,-x,+y,-y,+z,-z (4 verts each)
    const dims: [number, number][] = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
    for (let f = 0; f < 6; f++) {
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
      }
    }
    uv.needsUpdate = true;
    return g;
  });
}

// ─────────────────────────────────────── buildings ───────────────────────────────────────
function building(o: ModelOptions): THREE.Group {
  const s = o.box!;
  const grp = new THREE.Group();
  const W = o.fw * 0.96;
  const D = o.fh * 0.9;
  const floors = Math.max(1, Math.round(s.heightFactor / 0.9));
  const H = s.heightFactor * 0.82;
  const kind = s.wallTexture || 'plaster';
  const winFront = Math.max(1, s.windows || Math.round(o.fw * 0.8));
  const front = facadeTex(kind, s.wallFront, '#f8f4ea', o.fw, floors, winFront + (s.hasDoor ? 1 : 0), s.hasDoor, !!o.night);
  const back = facadeTex(kind, s.wallFront, '#f8f4ea', o.fw, floors, winFront, false, !!o.night);
  const side = facadeTex(kind, s.wallSide, '#e9e1d0', o.fh, floors, Math.max(1, o.fh - 1), false, !!o.night);
  const mats = [
    textured(`fac-side-${side.uuid}`, side),
    textured(`fac-side-${side.uuid}`, side),
    color(shade(s.roofTop, -0.3)),
    color('#3a3a3a'),
    textured(`fac-front-${front.uuid}`, front),
    textured(`fac-back-${back.uuid}`, back),
  ];
  grp.add(mesh(box(W, H, D), mats, 0, H / 2, 0));
  // base / plinth
  grp.add(mesh(box(W + 0.06, 0.08, D + 0.06), color(shade(s.wallSide, -0.35)), 0, 0.04, 0));

  const roofMat = textured(`roof-${s.roofTop}`, roofTex(s.roofTop));
  const trimMat = color(s.roofTrim);
  if (s.roof === 'flat') {
    grp.add(mesh(box(W + 0.12, 0.12, D + 0.12), trimMat, 0, H + 0.06, 0));
    grp.add(mesh(box(W, 0.04, D), roofMat, 0, H + 0.14, 0));
  } else {
    const over = 0.16;
    const rise = Math.min(1.1, D * 0.55);
    const hw = D / 2 + over;
    const slope = Math.hypot(hw, rise);
    const ang = Math.atan2(rise, hw);
    // two roof planes (textured, tiled along the ridge)
    const planeGeo = geo(`roofplane:${W}:${slope}`, () => {
      const g = new THREE.BoxGeometry(W + over * 2, 0.07, slope);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W + over * 2), uv.getY(i) * slope * 1.4);
      uv.needsUpdate = true;
      return g;
    });
    const front2 = mesh(planeGeo, roofMat, 0, H + rise / 2, hw / 2 - over / 2 + over / 2);
    front2.position.z = (hw - 0.0) / 2;
    front2.rotation.x = ang;
    const back2 = mesh(planeGeo, roofMat, 0, H + rise / 2, -hw / 2);
    back2.rotation.x = -ang;
    grp.add(front2, back2);
    // gable triangles
    const tri = geo(`gable:${D}:${rise}`, () => {
      const shape = new THREE.Shape();
      shape.moveTo(-D / 2, 0);
      shape.lineTo(D / 2, 0);
      shape.lineTo(0, rise);
      shape.closePath();
      const g = new THREE.ShapeGeometry(shape);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i));
      return g;
    });
    const gableMat = lambert(`gable:${s.wallSide}:${kind}`, () => ({
      map: wallTex(kind, s.wallSide),
      side: THREE.DoubleSide,
    }));
    for (const sx of [-1, 1]) {
      const t = mesh(tri, gableMat, (sx * W) / 2, H, 0);
      t.rotation.y = (sx * Math.PI) / 2;
      grp.add(t);
    }
    // ridge cap
    grp.add(mesh(box(W + over * 2 + 0.02, 0.08, 0.12), trimMat, 0, H + rise + 0.02, 0));
    // eave trim
    for (const sz of [-1, 1]) grp.add(mesh(box(W + over * 2, 0.06, 0.06), trimMat, 0, H - 0.02, sz * hw));
  }
  if (s.chimney) {
    const cx = W * 0.28;
    const ch = mesh(tiledBox(0.26, 0.9, 0.26), textured('chimney', wallTex('brick', '#9a4b37')), cx, H + 0.55, -D * 0.12);
    grp.add(ch);
    grp.add(mesh(box(0.32, 0.06, 0.32), color('#4b2a20'), cx, H + 1.02, -D * 0.12));
  }
  if (s.awning) {
    const awningCol = s.awning;
    const stripes = canvasTexture(`awning:${awningCol}`, 16, 8, (g, w, h) => {
      for (let x = 0; x < w; x += 4) {
        g.fillStyle = x % 8 ? '#f8f4ea' : awningCol;
        g.fillRect(x, 0, 4, h);
      }
      g.fillStyle = 'rgba(0,0,0,.25)';
      g.fillRect(0, h - 1, w, 1);
    });
    const aw = mesh(box(W + 0.1, 0.05, 0.45), lambert(`awning:${awningCol}`, () => ({ map: stripes })), 0, Math.min(H * 0.55, 0.85), D / 2 + 0.2);
    aw.rotation.x = 0.35;
    grp.add(aw);
    return grp;
  }
  // little porch lamp & awning over the door
  if (s.hasDoor) {
    grp.add(mesh(box(0.5, 0.04, 0.22), trimMat, 0, Math.min(H * 0.62, 0.78), D / 2 + 0.11));
  }
  return grp;
}

/** Fence segment that grows rails towards connected neighbours. */
function fence(o: ModelOptions): THREE.Group {
  const s = o.box!;
  const grp = new THREE.Group();
  if (o.type === 'stone_wall') return stoneWall(o);
  const iron = o.type === 'iron_fence';
  const H = Math.max(0.35, s.heightFactor * 0.9);
  const postMat = iron ? textured('stonepost', slabTex('#cbd5e1', 'post')) : textured(`wood-${s.wallFront}`, woodTex(s.wallFront));
  const railMat = iron ? textured('iron', metalTex('#334155')) : textured(`wood-${s.roofTop}`, woodTex(s.roofTop));
  const conn = o.conn ?? 0;
  const dirs: [number, number, number][] = [
    [1, 0, -1], // N
    [2, 1, 0], // E
    [4, 0, 1], // S
    [8, -1, 0], // W
  ];
  let active = dirs.filter((d) => conn & d[0]);
  if (!active.length) active = o.alongZ ? [dirs[0], dirs[2]] : [dirs[1], dirs[3]];
  // centre post
  grp.add(mesh(iron ? box(0.18, H + 0.08, 0.18) : cyl(0.07, 0.08, H + 0.06, 8), postMat, 0, (H + 0.06) / 2, 0));
  if (iron) grp.add(mesh(box(0.22, 0.05, 0.22), color('#e2e8f0'), 0, H + 0.1, 0));
  for (const [, dx, dz] of active) {
    const len = 0.5;
    const along = dx !== 0;
    for (const y of iron ? [0.1, H - 0.08] : [H * 0.35, H * 0.75]) {
      const rail = mesh(box(along ? len : 0.05, 0.05, along ? 0.05 : len), railMat, (dx * len) / 2, y, (dz * len) / 2);
      grp.add(rail);
    }
    // pickets / bars
    const n = iron ? 4 : 2;
    for (let k = 1; k <= n; k++) {
      const t = (k / (n + 1)) * len;
      const bar = iron
        ? mesh(box(0.03, H - 0.12, 0.03), railMat, dx * t, (H - 0.12) / 2 + 0.06, dz * t)
        : mesh(box(along ? 0.1 : 0.04, H * 0.92, along ? 0.04 : 0.1), postMat, dx * t, (H * 0.92) / 2, dz * t);
      grp.add(bar);
      if (!iron) {
        const tip = mesh(cone(0.06, 0.1, 4), postMat, dx * t, H * 0.92 + 0.04, dz * t);
        grp.add(tip);
      } else {
        grp.add(mesh(cone(0.03, 0.08, 4), color('#cbd5e1'), dx * t, H - 0.02, dz * t));
      }
    }
  }
  return grp;
}

function stoneWall(o: ModelOptions): THREE.Group {
  const s = o.box!;
  const grp = new THREE.Group();
  const H = s.heightFactor * 0.9;
  const conn = o.conn ?? 0;
  const mat = textured(`swall-${s.wallFront}`, wallTex('stone', s.wallFront));
  const cap = textured(`swallcap-${s.roofTop}`, slabTex(s.roofTop, 'cap'));
  const ext = (bit: number) => (conn & bit ? 0.5 : 0.17);
  const horiz = conn & 10 || (!conn && !o.alongZ);
  const vert = conn & 5 || (!conn && o.alongZ);
  const T = 0.34;
  if (horiz) {
    const x0 = conn ? -ext(8) : -0.5;
    const x1 = conn ? ext(2) : 0.5;
    grp.add(mesh(tiledBox(+(x1 - x0).toFixed(3), +H.toFixed(3), T), mat, (x0 + x1) / 2, H / 2, 0));
    grp.add(mesh(box(+(x1 - x0).toFixed(3), 0.07, T + 0.06), cap, (x0 + x1) / 2, H + 0.035, 0));
  }
  if (vert) {
    const z0 = conn ? -ext(1) : -0.5;
    const z1 = conn ? ext(4) : 0.5;
    grp.add(mesh(tiledBox(T, +H.toFixed(3), +(z1 - z0).toFixed(3)), mat, 0, H / 2, (z0 + z1) / 2));
    grp.add(mesh(box(T + 0.06, 0.07, +(z1 - z0).toFixed(3)), cap, 0, H + 0.035, (z0 + z1) / 2));
  }
  return grp;
}

function hedge(o: ModelOptions): THREE.Group {
  const s = o.box!;
  const grp = new THREE.Group();
  const H = s.heightFactor * 0.95;
  const conn = o.conn ?? 0;
  const mat = textured(`hedge-${s.wallFront}`, leafTex(s.wallFront));
  const ext = (bit: number) => (conn & bit ? 0.5 : 0.42);
  const x0 = -ext(8);
  const x1 = ext(2);
  const z0 = -ext(1);
  const z1 = ext(4);
  const g = tiledBox(+(x1 - x0).toFixed(3), +H.toFixed(3), +(z1 - z0).toFixed(3));
  grp.add(mesh(g, mat, (x0 + x1) / 2, H / 2, (z0 + z1) / 2));
  // soft top
  const top = mesh(tiledBox(+(x1 - x0 - 0.06).toFixed(3), 0.08, +(z1 - z0 - 0.06).toFixed(3)), textured(`hedgetop-${s.roofTop}`, leafTex(s.roofTop)), (x0 + x1) / 2, H + 0.03, (z0 + z1) / 2);
  grp.add(top);
  return grp;
}

// ─────────────────────────────────────── nature ───────────────────────────────────────
function pine(scale = 1): THREE.Group {
  const grp = new THREE.Group();
  grp.add(mesh(cyl(0.07, 0.1, 0.5, 6), textured('bark', barkTex('#6b4428')), 0, 0.25, 0));
  const leaf = lambert('pineleaf', () => ({ map: leafTex('#2f9e57'), flatShading: true }));
  const tiers: [number, number, number][] = [
    [0.48, 0.75, 0.62],
    [0.38, 0.65, 0.98],
    [0.26, 0.55, 1.3],
  ];
  for (const [r, h, y] of tiers) {
    const c = mesh(cone(r, h, 8), leaf, 0, y, 0);
    c.rotation.y = r * 7;
    grp.add(c);
  }
  grp.scale.setScalar(scale * 1.15);
  return grp;
}

function roundTree(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(mesh(cyl(0.08, 0.12, 0.7, 6), textured('bark', barkTex('#6b4428')), 0, 0.35, 0));
  const leaf = lambert('roundleaf', () => ({ map: leafTex('#3fae4a'), flatShading: true }));
  const blobs: [number, number, number, number][] = [
    [0, 1.05, 0, 0.5],
    [0.28, 0.9, 0.1, 0.36],
    [-0.26, 0.92, -0.08, 0.36],
    [0.05, 1.32, -0.05, 0.34],
  ];
  for (const [x, y, z, r] of blobs) grp.add(mesh(sphere(r), leaf, x, y, z));
  return grp;
}

function cherryTree(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(mesh(cyl(0.07, 0.11, 0.75, 6), textured('darkbark', barkTex('#5a3b2e')), 0, 0.37, 0));
  const leaf = lambert('cherryleaf', () => ({ map: leafTex('#f2a7c3'), flatShading: true }));
  const blobs: [number, number, number, number][] = [
    [0, 1.05, 0, 0.46],
    [0.3, 0.92, 0.12, 0.32],
    [-0.28, 0.95, -0.1, 0.34],
    [0.06, 1.3, -0.06, 0.3],
  ];
  for (const [x, y, z, r] of blobs) grp.add(mesh(sphere(r), leaf, x, y, z));
  return grp;
}

function bush(): THREE.Group {
  const grp = new THREE.Group();
  const leaf = lambert('bushleaf', () => ({ map: leafTex('#3f9b45'), flatShading: true }));
  const blobs: [number, number, number, number][] = [
    [0, 0.22, 0, 0.3],
    [0.2, 0.18, 0.1, 0.22],
    [-0.2, 0.17, -0.06, 0.22],
  ];
  for (const [x, y, z, r] of blobs) grp.add(mesh(sphere(r), leaf, x, y, z));
  grp.add(mesh(sphere(0.05), color('#f43f5e'), 0.12, 0.42, 0.18, false));
  grp.add(mesh(sphere(0.05), color('#f43f5e'), -0.18, 0.33, 0.2, false));
  return grp;
}

function rock(): THREE.Group {
  const grp = new THREE.Group();
  const m = lambert('rock', () => ({ map: slabTex('#9b968c', 'rock'), flatShading: true }));
  const r1 = mesh(geo('rock1', () => new THREE.DodecahedronGeometry(0.32, 0)), m, 0, 0.2, 0);
  r1.scale.set(1.2, 0.75, 1);
  r1.rotation.y = 0.6;
  const r2 = mesh(geo('rock2', () => new THREE.DodecahedronGeometry(0.18, 0)), m, 0.3, 0.1, 0.18);
  grp.add(r1, r2);
  return grp;
}

function tallGrass(): THREE.Group {
  const grp = new THREE.Group();
  const tex = canvasTexture(
    'tallgrass',
    16,
    16,
    (g, w, h, r) => {
      for (let i = 0; i < 14; i++) {
        const x = Math.floor(r() * w);
        const len = 6 + Math.floor(r() * 9);
        for (let k = 0; k < len; k++) {
          g.fillStyle = k < 2 ? '#a8d46f' : k < len / 2 ? '#5fa83f' : '#3f7d2c';
          g.fillRect(x + (k > len - 3 ? 0 : Math.round(Math.sin(k * 0.6) * 0.6)), h - len + k, 1, 1);
        }
      }
    },
    false,
  );
  const m = lambert('tallgrass', () => ({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const p = mesh(geo('tgplane', () => new THREE.PlaneGeometry(0.8, 0.5)), m, 0, 0.25, 0, false);
    p.rotation.y = a;
    grp.add(p);
  }
  return grp;
}

function logProp(): THREE.Group {
  const grp = new THREE.Group();
  const l = mesh(cyl(0.16, 0.16, 0.85, 10), textured('bark', barkTex('#6b4428')), 0, 0.16, 0);
  l.rotation.z = Math.PI / 2;
  grp.add(l);
  for (const x of [-0.43, 0.43]) {
    const end = mesh(cyl(0.15, 0.15, 0.01, 10), color('#d9b27c'), x, 0.16, 0, false);
    end.rotation.z = Math.PI / 2;
    grp.add(end);
  }
  return grp;
}

function mushrooms(): THREE.Group {
  const grp = new THREE.Group();
  const list: [number, number, number][] = [
    [0, 0, 1],
    [0.18, 0.12, 0.7],
    [-0.16, 0.1, 0.6],
  ];
  for (const [x, z, s] of list) {
    grp.add(mesh(cyl(0.04 * s, 0.05 * s, 0.16 * s, 6), color('#f5efe0'), x, 0.08 * s, z));
    grp.add(mesh(geo(`mcap${s}`, () => new THREE.SphereGeometry(0.11 * s, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), color('#d9363e'), x, 0.15 * s, z));
    grp.add(mesh(sphere(0.018 * s), color('#ffffff'), x + 0.04 * s, 0.24 * s, z + 0.03 * s, false));
  }
  return grp;
}

function well(): THREE.Group {
  const grp = new THREE.Group();
  const stone = lambert('wellstone', () => ({ map: wallTex('stone', '#a9a196'), side: THREE.DoubleSide }));
  grp.add(mesh(geo('wellwall', () => new THREE.CylinderGeometry(0.36, 0.38, 0.42, 14, 1, true)), stone, 0, 0.21, 0));
  const water = lambert('wellwater', () => ({ map: waterTex('#2b6fa8') }));
  const ws = mesh(geo('welldisc', () => new THREE.CircleGeometry(0.34, 14)), water, 0, 0.3, 0, false);
  ws.rotation.x = -Math.PI / 2;
  grp.add(ws);
  const wood = textured('wellwood', woodTex('#8b5a2b'));
  for (const x of [-0.32, 0.32]) grp.add(mesh(box(0.06, 0.9, 0.06), wood, x, 0.65, 0));
  const roofM = textured('roof-#a33a2a', roofTex('#a33a2a'));
  for (const sz of [-1, 1]) {
    const r = mesh(box(0.86, 0.04, 0.42), roofM, 0, 1.18, sz * 0.15);
    r.rotation.x = sz * 0.6;
    grp.add(r);
  }
  const crank = mesh(cyl(0.04, 0.04, 0.66, 6), wood, 0, 0.88, 0);
  crank.rotation.z = Math.PI / 2;
  grp.add(crank);
  grp.add(mesh(box(0.12, 0.12, 0.12), wood, 0.05, 0.62, 0));
  return grp;
}

function cart(): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('cartwood', woodTex('#a0703c'));
  grp.add(mesh(box(0.8, 0.08, 0.55), wood, 0, 0.35, 0));
  for (const z of [-0.26, 0.26]) grp.add(mesh(box(0.8, 0.16, 0.04), wood, 0, 0.47, z));
  grp.add(mesh(box(0.04, 0.16, 0.55), wood, -0.38, 0.47, 0));
  for (const z of [-0.32, 0.32]) {
    const wh = mesh(geo('cartwheel', () => new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12)), color('#5b3a1e'), 0.08, 0.2, z);
    wh.rotation.x = Math.PI / 2;
    grp.add(wh);
  }
  const shaft = mesh(box(0.5, 0.04, 0.04), wood, 0.6, 0.3, 0.12);
  shaft.rotation.z = -0.3;
  grp.add(shaft);
  const produce: [number, number, string][] = [
    [-0.15, -0.1, '#e94b3c'],
    [0.05, 0.08, '#f2a93b'],
    [0.2, -0.05, '#8bc34a'],
    [-0.05, 0.1, '#e94b3c'],
  ];
  for (const [x, z, c] of produce) grp.add(mesh(sphere(0.09), color(c), x, 0.47, z));
  return grp;
}

function signpost(): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('signwood', woodTex('#9a6a3a'));
  grp.add(mesh(box(0.08, 1.0, 0.08), wood, 0, 0.5, 0));
  const a = mesh(box(0.5, 0.14, 0.04), wood, 0.18, 0.82, 0);
  const b = mesh(box(0.46, 0.14, 0.04), wood, -0.16, 0.62, 0.02);
  b.rotation.y = 0.5;
  grp.add(a, b);
  grp.add(mesh(cone(0.07, 0.1, 4), wood, 0, 1.04, 0));
  return grp;
}

function marketStall(): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('stallwood', woodTex('#9a6a3a'));
  grp.add(mesh(box(0.9, 0.42, 0.5), wood, 0, 0.21, 0.1));
  const posts: [number, number][] = [
    [-0.42, -0.2],
    [0.42, -0.2],
    [-0.42, 0.32],
    [0.42, 0.32],
  ];
  for (const [x, z] of posts) grp.add(mesh(box(0.05, 1.05, 0.05), wood, x, 0.52, z));
  const stripes = canvasTexture('stallroof', 16, 8, (g, w, h) => {
    for (let x = 0; x < w; x += 4) {
      g.fillStyle = x % 8 ? '#f8f4ea' : '#2f8f6a';
      g.fillRect(x, 0, 4, h);
    }
  });
  const roof = mesh(box(1.0, 0.05, 0.7), lambert('stallroof', () => ({ map: stripes })), 0, 1.08, 0.05);
  roof.rotation.x = 0.25;
  grp.add(roof);
  for (let i = 0; i < 6; i++) grp.add(mesh(sphere(0.07), color(['#f59e0b', '#ef4444', '#84cc16'][i % 3]), -0.3 + (i % 3) * 0.3, 0.47, i < 3 ? 0 : 0.2));
  return grp;
}

function mailbox(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(mesh(box(0.06, 0.5, 0.06), color('#5b3a1e'), 0, 0.25, 0));
  grp.add(mesh(box(0.22, 0.2, 0.34), color('#2f6fb8'), 0, 0.6, 0));
  const top = mesh(geo('mbtop', () => new THREE.CylinderGeometry(0.11, 0.11, 0.34, 10, 1, false, 0, Math.PI)), color('#2f6fb8'), 0, 0.7, 0);
  top.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  grp.add(top);
  grp.add(mesh(box(0.03, 0.14, 0.03), color('#e0465a'), 0.13, 0.72, 0.1));
  return grp;
}

function planter(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(mesh(cyl(0.26, 0.2, 0.3, 10), color('#b5651d'), 0, 0.15, 0));
  grp.add(mesh(cyl(0.24, 0.24, 0.02, 10), color('#4a3426'), 0, 0.3, 0));
  const leaf = lambert('planterleaf', () => ({ map: leafTex('#4caf50'), flatShading: true }));
  grp.add(mesh(sphere(0.2), leaf, 0, 0.42, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    grp.add(mesh(sphere(0.06), color(['#ff6b9a', '#ffd166', '#c084fc'][i % 3]), Math.cos(a) * 0.15, 0.52, Math.sin(a) * 0.15, false));
  }
  return grp;
}

// ─────────────────────────────────────── props ───────────────────────────────────────
function streetlamp(night: boolean): THREE.Group {
  const grp = new THREE.Group();
  const iron = textured('lampiron', metalTex('#2f4858'));
  grp.add(mesh(cyl(0.12, 0.16, 0.12, 8), iron, 0, 0.06, 0));
  grp.add(mesh(cyl(0.035, 0.05, 1.25, 6), iron, 0, 0.7, 0));
  grp.add(mesh(box(0.5, 0.04, 0.04), iron, 0, 1.25, 0));
  const glow = lambert(`lampglass:${night}`, () => ({ color: '#fff3c4', emissive: new THREE.Color(night ? '#ffd27a' : '#6b5a2a') }));
  for (const x of [-0.24, 0, 0.24]) {
    grp.add(mesh(box(0.11, 0.16, 0.11), glow, x, x === 0 ? 1.42 : 1.33, 0, false));
    grp.add(mesh(cone(0.09, 0.08, 4), iron, x, x === 0 ? 1.54 : 1.45, 0));
  }
  return grp;
}

function fountain(o: ModelOptions): THREE.Group {
  const grp = new THREE.Group();
  const R = Math.min(o.fw, o.fh) * 0.46;
  const stone = textured('fstone', slabTex('#cfd6de', 'fstone'));
  const stoneDS = lambert('fstone-ds', () => ({ map: slabTex('#cfd6de', 'fstone'), side: THREE.DoubleSide }));
  const wallGeo = geo(`basin:${R}`, () => new THREE.CylinderGeometry(R, R + 0.05, 0.32, 24, 1, true));
  grp.add(mesh(wallGeo, stoneDS, 0, 0.16, 0));
  grp.add(mesh(geo(`basinlip:${R}`, () => new THREE.TorusGeometry(R - 0.02, 0.06, 6, 24)), stone, 0, 0.32, 0).rotateX(Math.PI / 2));
  const water = lambert('fwater', () => ({ map: waterTex('#3aa6e0'), color: '#d8f3ff', emissive: new THREE.Color('#1f7fb8'), emissiveIntensity: 0.35 }));
  const wsurf = mesh(geo(`basinwater:${R}`, () => new THREE.CircleGeometry(R - 0.03, 24)), water, 0, 0.24, 0, false);
  wsurf.rotation.x = -Math.PI / 2;
  wsurf.userData.water = true;
  grp.add(wsurf);
  grp.add(mesh(cyl(0.12, 0.16, 0.7, 10), stone, 0, 0.5, 0));
  grp.add(mesh(cyl(R * 0.45, R * 0.3, 0.1, 14), stone, 0, 0.85, 0));
  const spray = lambert('spray', () => ({ color: '#e0f7ff', transparent: true, opacity: 0.7, emissive: new THREE.Color('#5fb8e0') }));
  const sp = mesh(cone(0.12, 0.45, 8), spray, 0, 1.1, 0, false);
  sp.rotation.x = Math.PI;
  grp.add(sp);
  return grp;
}

function crate(): THREE.Group {
  const grp = new THREE.Group();
  const tex = canvasTexture('crate', TEX, TEX, (g, w, h) => {
    g.drawImage(woodTex('#b98545').image as HTMLCanvasElement, 0, 0);
    g.fillStyle = '#7a4f26';
    g.fillRect(0, 0, w, 3);
    g.fillRect(0, h - 3, w, 3);
    g.fillRect(0, 0, 3, h);
    g.fillRect(w - 3, 0, 3, h);
    for (let k = 0; k < w; k++) g.fillRect(k, k, 3, 3);
  });
  grp.add(mesh(box(0.7, 0.62, 0.7), textured('crate', tex), 0, 0.31, 0));
  return grp;
}

function barrel(): THREE.Group {
  const grp = new THREE.Group();
  const tex = canvasTexture('barrel', TEX, TEX, (g, w, h) => {
    g.drawImage(woodTex('#a86b38').image as HTMLCanvasElement, 0, 0);
    g.fillStyle = '#4b5563';
    g.fillRect(0, 5, w, 2);
    g.fillRect(0, h - 7, w, 2);
  });
  grp.add(mesh(cyl(0.3, 0.27, 0.66, 12), textured('barrel', tex), 0, 0.33, 0));
  grp.add(mesh(cyl(0.27, 0.27, 0.02, 12), color('#8b5a2b'), 0, 0.665, 0));
  return grp;
}

function bench(): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('benchwood', woodTex('#b07a42'));
  const iron = color('#2d3748');
  grp.add(mesh(box(0.86, 0.06, 0.3), wood, 0, 0.32, 0.05));
  grp.add(mesh(box(0.86, 0.26, 0.05), wood, 0, 0.5, -0.11));
  for (const x of [-0.36, 0.36]) grp.add(mesh(box(0.05, 0.32, 0.3), iron, x, 0.16, 0.02));
  return grp;
}

function flowerbed(): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('bedwood', woodTex('#9a5f30'));
  grp.add(mesh(tiledBox(0.9, 0.18, 0.9), wood, 0, 0.09, 0));
  grp.add(mesh(tiledBox(0.82, 0.04, 0.82), textured('bedsoil', grassTex('#4e9a3a', true)), 0, 0.19, 0));
  const cols = ['#ff6b9a', '#ffd166', '#f43f5e', '#ffffff', '#c084fc'];
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 0.26;
    const z = (Math.floor(i / 3) - 1) * 0.26;
    grp.add(mesh(sphere(0.07), color(cols[i % cols.length]), x, 0.28, z, false));
    grp.add(mesh(sphere(0.08), color('#3f9e45'), x + 0.04, 0.22, z + 0.04, false));
  }
  return grp;
}

function bridge(): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('bridgewood', woodTex('#a0703c'));
  grp.add(mesh(tiledBox(1, 0.1, 0.8), wood, 0, 0.12, 0));
  for (const z of [-0.38, 0.38]) {
    grp.add(mesh(box(1, 0.05, 0.05), wood, 0, 0.42, z));
    for (const x of [-0.45, 0, 0.45]) grp.add(mesh(box(0.06, 0.36, 0.06), wood, x, 0.26, z));
  }
  return grp;
}

function stairs(): THREE.Group {
  const grp = new THREE.Group();
  const st = textured('stairstone', slabTex('#c9c3b6', 'stair'));
  for (let i = 0; i < 4; i++) grp.add(mesh(box(0.9, 0.12 * (i + 1), 0.22), st, 0, 0.06 * (i + 1), 0.33 - i * 0.22));
  return grp;
}

function pillar(): THREE.Group {
  const grp = new THREE.Group();
  const m = textured('pillar', slabTex('#e7e2d6', 'pillar'));
  grp.add(mesh(box(0.5, 0.14, 0.5), m, 0, 0.07, 0));
  grp.add(mesh(cyl(0.16, 0.18, 1.25, 12), m, 0, 0.76, 0));
  grp.add(mesh(box(0.46, 0.14, 0.46), m, 0, 1.45, 0));
  return grp;
}

function statue(): THREE.Group {
  const grp = new THREE.Group();
  const stone = lambert('statue', () => ({ map: slabTex('#b8bcc4', 'statue'), flatShading: true }));
  grp.add(mesh(box(0.56, 0.3, 0.56), stone, 0, 0.15, 0));
  grp.add(mesh(cyl(0.16, 0.2, 0.5, 8), stone, 0, 0.55, 0)); // body
  grp.add(mesh(sphere(0.13), stone, 0, 0.92, 0)); // head
  grp.add(mesh(box(0.5, 0.08, 0.12), stone, 0, 0.72, 0)); // shoulders
  const sword = mesh(box(0.04, 0.7, 0.04), stone, 0.22, 0.6, 0.08);
  grp.add(sword);
  grp.add(mesh(box(0.3, 0.4, 0.05), stone, -0.24, 0.6, 0.06)); // shield
  return grp;
}

function stainedGlass(): THREE.Group {
  const grp = new THREE.Group();
  const frame = textured('sgframe', slabTex('#a8a29e', 'sgframe'));
  grp.add(mesh(box(0.9, 1.6, 0.16), frame, 0, 0.8, -0.3));
  const tex = canvasTexture('stained', TEX, TEX * 2, (g, w, h, r) => {
    const cols = ['#e11d48', '#2563eb', '#f59e0b', '#10b981', '#a855f7'];
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 6) {
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      g.fillRect(x, y, 6, 6);
    }
    g.fillStyle = '#1f1f1f';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 1, h);
  }, false);
  const glass = lambert('stainedglass', () => ({ map: tex, emissive: new THREE.Color('#553355'), emissiveMap: tex }));
  grp.add(mesh(box(0.66, 1.3, 0.02), glass, 0, 0.8, -0.21, false));
  return grp;
}

function throne(): THREE.Group {
  const grp = new THREE.Group();
  const gold = color('#d4a017');
  const red = color('#9f1239');
  grp.add(mesh(box(0.7, 0.4, 0.6), gold, 0, 0.2, 0));
  grp.add(mesh(box(0.6, 0.08, 0.5), red, 0, 0.44, 0.02));
  grp.add(mesh(box(0.7, 1.0, 0.12), gold, 0, 0.8, -0.26));
  grp.add(mesh(box(0.5, 0.8, 0.04), red, 0, 0.8, -0.19));
  grp.add(mesh(cone(0.08, 0.2, 4), gold, 0, 1.4, -0.26));
  return grp;
}

function fireplace(night: boolean): THREE.Group {
  const grp = new THREE.Group();
  const brick = textured('fpbrick', wallTex('brick', '#8b4c39'));
  grp.add(mesh(tiledBox(0.9, 0.9, 0.4), brick, 0, 0.45, -0.25));
  grp.add(mesh(box(1, 0.08, 0.5), color('#57534e'), 0, 0.92, -0.22));
  grp.add(mesh(box(0.46, 0.4, 0.05), color('#1c1917'), 0, 0.28, -0.04, false));
  const fire = lambert(`fire:${night}`, () => ({ color: '#ffb347', emissive: new THREE.Color('#ff6a00') }));
  grp.add(mesh(cone(0.12, 0.26, 6), fire, 0, 0.2, -0.02, false));
  return grp;
}

function arch(): THREE.Group {
  const grp = new THREE.Group();
  const m = textured('arch', slabTex('#d6d0c4', 'arch'));
  for (const x of [-0.38, 0.38]) grp.add(mesh(box(0.2, 1.3, 0.3), m, x, 0.65, 0));
  const top = mesh(geo('archtorus', () => new THREE.TorusGeometry(0.38, 0.1, 6, 12, Math.PI)), m, 0, 1.3, 0);
  grp.add(top);
  return grp;
}

function portal(): THREE.Group {
  const grp = new THREE.Group();
  const ring = lambert('portalring', () => ({ color: '#a78bfa', emissive: new THREE.Color('#7c3aed') }));
  const t = mesh(geo('portaltorus', () => new THREE.TorusGeometry(0.38, 0.06, 8, 24)), ring, 0, 0.6, 0, false);
  grp.add(t);
  const inner = lambert('portalinner', () => ({ color: '#c4b5fd', emissive: new THREE.Color('#6d28d9'), transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
  const disc = mesh(geo('portaldisc', () => new THREE.CircleGeometry(0.34, 20)), inner, 0, 0.6, 0, false);
  disc.userData.spin = true;
  grp.add(disc);
  grp.add(mesh(cyl(0.45, 0.5, 0.08, 16), color('#4c1d95'), 0, 0.04, 0));
  return grp;
}

function furniture(type: string, night: boolean): THREE.Group {
  const grp = new THREE.Group();
  const wood = textured('furnwood', woodTex('#8b5a2b'));
  switch (type) {
    case 'table':
      grp.add(mesh(box(0.8, 0.06, 0.6), wood, 0, 0.42, 0));
      for (const [x, z] of [[-0.34, -0.24], [0.34, -0.24], [-0.34, 0.24], [0.34, 0.24]]) grp.add(mesh(box(0.06, 0.4, 0.06), wood, x, 0.2, z));
      break;
    case 'sofa':
      grp.add(mesh(box(0.86, 0.26, 0.5), color('#7c2d12'), 0, 0.17, 0.04));
      grp.add(mesh(box(0.86, 0.34, 0.14), color('#6b2410'), 0, 0.4, -0.2));
      for (const x of [-0.43, 0.43]) grp.add(mesh(box(0.1, 0.32, 0.5), color('#6b2410'), x, 0.2, 0.04));
      break;
    case 'bed':
      grp.add(mesh(box(0.8, 0.26, 0.95), wood, 0, 0.13, 0));
      grp.add(mesh(box(0.76, 0.1, 0.9), color('#eef2ff'), 0, 0.3, 0.02));
      grp.add(mesh(box(0.76, 0.08, 0.6), color('#4f46e5'), 0, 0.34, 0.16));
      grp.add(mesh(box(0.5, 0.08, 0.2), color('#ffffff'), 0, 0.38, -0.3));
      grp.add(mesh(box(0.8, 0.6, 0.06), wood, 0, 0.3, -0.47));
      break;
    case 'bookshelf': {
      const books = canvasTexture('books', TEX, TEX, (g, w, h, r) => {
        g.fillStyle = '#5b3a1e';
        g.fillRect(0, 0, w, h);
        const cols = ['#b91c1c', '#1d4ed8', '#15803d', '#ca8a04', '#7e22ce', '#f5f5f4'];
        for (let row = 0; row < 3; row++) {
          let x = 2;
          while (x < w - 3) {
            const bw = 2 + Math.floor(r() * 3);
            g.fillStyle = cols[Math.floor(r() * cols.length)];
            g.fillRect(x, row * 10 + 2 + Math.floor(r() * 2), bw, 8);
            x += bw;
          }
          g.fillStyle = '#3b2412';
          g.fillRect(0, row * 10 + 10, w, 2);
        }
      });
      grp.add(mesh(box(0.86, 1.3, 0.34), [wood, wood, wood, wood, textured('books', books), wood], 0, 0.65, -0.28));
      break;
    }
    case 'cabinet':
      grp.add(mesh(box(0.8, 1.1, 0.4), wood, 0, 0.55, -0.25));
      grp.add(mesh(box(0.02, 1.0, 0.02), color('#3b2412'), 0, 0.55, -0.04));
      for (const x of [-0.06, 0.06]) grp.add(mesh(box(0.04, 0.04, 0.04), color('#fcd34d'), x, 0.6, -0.03));
      break;
    case 'clock':
      grp.add(mesh(box(0.36, 1.35, 0.28), wood, 0, 0.67, -0.3));
      grp.add(mesh(cyl(0.13, 0.13, 0.03, 16), color('#fef3c7'), 0, 1.15, -0.15));
      break;
    case 'mirror':
      grp.add(mesh(box(0.56, 1.0, 0.06), color('#b8860b'), 0, 0.75, -0.4));
      grp.add(mesh(box(0.46, 0.88, 0.02), lambert('mirrorglass', () => ({ color: '#bfe3f2', emissive: new THREE.Color('#2a4a5a') })), 0, 0.75, -0.36));
      break;
    case 'desk_lamp': {
      grp.add(mesh(cyl(0.1, 0.12, 0.05, 10), color('#374151'), 0, 0.025, 0));
      grp.add(mesh(cyl(0.02, 0.02, 0.36, 6), color('#374151'), 0, 0.2, 0));
      const shadeM = lambert(`lampshade:${night}`, () => ({ color: '#fde68a', emissive: new THREE.Color(night ? '#f59e0b' : '#4a3a10') }));
      grp.add(mesh(cone(0.16, 0.18, 10), shadeM, 0, 0.44, 0));
      break;
    }
    case 'chest':
      grp.add(mesh(box(0.66, 0.38, 0.46), wood, 0, 0.19, 0));
      grp.add(mesh(geo('chestlid', () => new THREE.CylinderGeometry(0.23, 0.23, 0.66, 10, 1, false, 0, Math.PI)), wood, 0, 0.38, 0));
      (grp.children[grp.children.length - 1] as THREE.Mesh).rotation.z = Math.PI / 2;
      grp.add(mesh(box(0.7, 0.06, 0.5), color('#d4a017'), 0, 0.36, 0));
      grp.add(mesh(box(0.1, 0.12, 0.04), color('#fcd34d'), 0, 0.33, 0.24));
      break;
    case 'carpet':
      grp.add(mesh(box(0.96, 0.03, 0.96), textured('rug', canvasTexture('rugtex', TEX, TEX, (g, w, h) => {
        g.fillStyle = '#9f1239';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#fbbf24';
        g.fillRect(2, 2, w - 4, 1);
        g.fillRect(2, h - 3, w - 4, 1);
        g.fillRect(2, 2, 1, h - 4);
        g.fillRect(w - 3, 2, 1, h - 4);
        g.fillRect(w / 2 - 3, h / 2 - 3, 6, 6);
      })), 0, 0.015, 0, false));
      break;
    case 'plushie':
      grp.add(mesh(sphere(0.2), color('#f9a8d4'), 0, 0.2, 0));
      grp.add(mesh(sphere(0.15), color('#f9a8d4'), 0, 0.48, 0));
      for (const x of [-0.1, 0.1]) grp.add(mesh(sphere(0.06), color('#f472b6'), x, 0.62, 0));
      break;
    default:
      grp.add(mesh(box(0.6, 0.5, 0.6), wood, 0, 0.25, 0));
  }
  return grp;
}

/** Flat image standing upright (uploaded custom objects). */
function customSprite(img: HTMLImageElement | null | undefined, heightPx: number): THREE.Group {
  const grp = new THREE.Group();
  if (!img) {
    grp.add(mesh(box(0.6, 0.6, 0.6), color('#a78bfa'), 0, 0.3, 0));
    return grp;
  }
  const h = Math.max(0.5, heightPx / 42);
  const w = (h * (img.naturalWidth || 1)) / (img.naturalHeight || 1);
  const tex = new THREE.Texture(img);
  tex.needsUpdate = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  const m = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
  const plane = mesh(new THREE.PlaneGeometry(w, h), m, 0, h / 2, 0);
  plane.userData.billboard = true;
  plane.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.4 });
  grp.add(plane);
  return grp;
}

export function buildModel(o: ModelOptions): THREE.Group {
  if (o.box) {
    if (o.box.isFence) return fence(o);
    if (o.box.isHedge) return hedge(o);
    return building(o);
  }
  switch (o.type) {
    case 'tree':
      return pine();
    case 'round_tree':
      return roundTree();
    case 'cherry_tree':
      return cherryTree();
    case 'bush':
      return bush();
    case 'rock':
      return rock();
    case 'tall_grass':
      return tallGrass();
    case 'log':
      return logProp();
    case 'mushroom':
      return mushrooms();
    case 'well':
      return well();
    case 'cart':
      return cart();
    case 'signpost':
      return signpost();
    case 'market_stall':
      return marketStall();
    case 'mailbox':
      return mailbox();
    case 'planter':
      return planter();
    case 'streetlamp':
      return streetlamp(!!o.night);
    case 'fountain':
      return fountain(o);
    case 'crate':
      return crate();
    case 'barrel':
      return barrel();
    case 'bench':
      return bench();
    case 'flowerbed':
      return flowerbed();
    case 'bridge':
      return bridge();
    case 'stairs':
      return stairs();
    case 'pillar':
      return pillar();
    case 'statue':
      return statue();
    case 'stained_glass':
      return stainedGlass();
    case 'throne':
      return throne();
    case 'fireplace':
      return fireplace(!!o.night);
    case 'arch':
      return arch();
    case 'portal':
      return portal();
    case 'custom':
      return o.voxel ? buildVoxelObject(o.voxel) : customSprite(o.customImage, o.heightPx);
    default:
      return furniture(o.type, !!o.night);
  }
}

export function disposeModelCaches() {
  matCache.forEach((m) => m.dispose());
  matCache.clear();
  geoCache.forEach((g) => g.dispose());
  geoCache.clear();
}

export { cobbleTex };
