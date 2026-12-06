/**
 * IndieForge WebGL map engine. One instance drives one canvas: terrain (merged into a handful of
 * draw calls), pixel-textured models, billboard characters with real shadows, animated water,
 * weather particles and a tilt-shift "diorama" post effect. Used both by the editor (via the React
 * wrapper) and by exported games (bundled as an IIFE), so what you build is exactly what ships.
 */
import * as THREE from 'three';
import { getVoxelModel } from './voxel';
import { MAP3D_OBJECT_CATALOG, MAP3D_THEMES, type Map3DThemeDef } from '../utils/map3dCatalog';
import { buildModel, lambert } from './models';
import {
  carpetTex,
  cliffTex,
  cobbleTex,
  dirtTex,
  grassTex,
  marbleTex,
  sandTex,
  slabTex,
  techTex,
  waterTex,
  woodTex,
} from './textures';

export const ELEV = 0.5; // world units per elevation level
const WATER_DROP = 0.2;
const SKIRT = 1.1;

export interface EngineObject {
  id: string;
  objectType: string;
  label?: string;
  customImageDataUrl?: string;
  customModelId?: string;
  x: number;
  y: number;
  zLevel: number;
  footprintW?: number;
  footprintH?: number;
  rotationDeg: number;
  scale?: number;
  hidden?: boolean;
  opacity?: number;
  noShadow?: boolean;
}

export interface EngineScene {
  id: string;
  gridWidth: number;
  gridHeight: number;
  tiles: string[];
  tileElevations?: number[];
  collisions?: boolean[];
  objects3d?: EngineObject[];
  map3dTheme?: string;
  map3dDof?: boolean;
  map3dWeather?: 'none' | 'snow' | 'petals';
  triggers?: { x: number; y: number }[];
}

export interface EngineActor {
  key: string;
  x: number;
  y: number;
  /** 4-column sprite sheet (rows: idle, walk down, walk up, walk side) or a single image. */
  sheet: CanvasImageSource | string | null;
  rows: number;
  cols: number;
  row: number;
  flip: boolean;
  walking: boolean;
  tag?: string;
  /** Snap instead of gliding (scene change / teleport). */
  snap?: boolean;
}

export interface EngineCamera {
  yaw: number; // degrees
  tilt: number; // degrees from vertical (0 = top-down)
  zoom: number; // 1 = fit board
  panX: number; // screen px
  panY: number;
  follow?: { x: number; y: number } | null;
}

export interface EngineOverlays {
  hover?: { x: number; y: number } | null;
  hoverSize?: { w: number; h: number };
  dragBox?: { x1: number; y1: number; x2: number; y2: number } | null;
  selectionBox?: { x1: number; y1: number; x2: number; y2: number } | null;
  selectedIds?: string[];
  ghost?: EngineObject[] | null;
  grid?: boolean;
  collisions?: boolean;
  triggers?: boolean;
}

export interface EngineOptions {
  quality?: 'low' | 'high';
  transparentBg?: boolean;
}

export interface PickResult {
  cell: { x: number; y: number } | null;
  objId: string | null;
  actorKey: string | null;
}

interface ThemeLook {
  sun: string;
  sunI: number;
  sky: string;
  ground: string;
  hemiI: number;
  fog: string;
  night: boolean;
}
const LOOKS: Record<string, ThemeLook> = {
  town: { sun: '#fff1d6', sunI: 2.2, sky: '#cfe8ff', ground: '#5b6b45', hemiI: 0.95, fog: '#9fc6e6', night: false },
  cliffs: { sun: '#fff4dc', sunI: 2.3, sky: '#d0efff', ground: '#4f6b40', hemiI: 1.0, fog: '#a9d6ef', night: false },
  forest: { sun: '#ffeccc', sunI: 2.0, sky: '#bfe6d0', ground: '#3f6b35', hemiI: 1.1, fog: '#8fb9a0', night: false },
  desert: { sun: '#fff0cf', sunI: 2.6, sky: '#ffe2b3', ground: '#c9a15a', hemiI: 1.2, fog: '#e8c993', night: false },
  palace: { sun: '#ffe6bf', sunI: 1.7, sky: '#e8d9ff', ground: '#4a3f5a', hemiI: 1.05, fog: '#3a2f4d', night: false },
  manor: { sun: '#ffd9a8', sunI: 1.3, sky: '#c9b3d6', ground: '#3a2a30', hemiI: 0.85, fog: '#2b1620', night: true },
  dungeon: { sun: '#a8c0ff', sunI: 0.9, sky: '#6b7aa8', ground: '#1c1f2e', hemiI: 0.6, fog: '#0b0f1a', night: true },
  cyber: { sun: '#d9b3ff', sunI: 1.0, sky: '#7a5cff', ground: '#1a1030', hemiI: 0.75, fog: '#120a24', night: true },
};

// ─────────────────────────────────────── geometry builder ───────────────────────────────────────
class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  /** Quad from 4 corners (any winding) facing `n`. */
  quad(p: number[][], n: number[], uvs: number[][]) {
    const [a, b, c] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    if (flip) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  build(): THREE.BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// ─────────────────────────────────────── post effect ───────────────────────────────────────
const POST_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const POST_FRAG = `
uniform sampler2D tDiffuse; uniform vec2 dir; uniform float amount; uniform float focus; uniform float finalPass;
varying vec2 vUv;
void main(){
  float d = abs(vUv.y - focus);
  float r = smoothstep(0.14, 0.55, d) * amount;
  vec4 c = vec4(0.0); float tot = 0.0;
  for (int i = -4; i <= 4; i++) { float fi = float(i); float w = exp(-fi*fi/9.0); c += texture2D(tDiffuse, vUv + dir * fi * r) * w; tot += w; }
  c /= tot;
  if (finalPass > 0.5) {
    float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    c.rgb = mix(vec3(l), c.rgb, 1.12);
    vec2 q = vUv - 0.5; c.rgb *= 1.0 - dot(q, q) * 0.45;
  }
  gl_FragColor = c;
  #include <colorspace_fragment>
}`;

// ─────────────────────────────────────── the world ───────────────────────────────────────
export class MapWorld {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
  private sun = new THREE.DirectionalLight('#ffffff', 2);
  private hemi = new THREE.HemisphereLight('#ffffff', '#444444', 1);
  private terrain = new THREE.Group();
  private objects = new THREE.Group();
  private actorsGroup = new THREE.Group();
  private overlays = new THREE.Group();
  private ghosts = new THREE.Group();
  private weather: THREE.Points | null = null;
  private objMap = new Map<string, { sig: string; grp: THREE.Group }>();
  private actorMap = new Map<string, ActorNode>();
  private images = new Map<string, HTMLImageElement>();
  private data: EngineScene | null = null;
  private dataSig = '';
  private theme: Map3DThemeDef = MAP3D_THEMES[0];
  private look: ThemeLook = LOOKS.town;
  private heights: number[] = [];
  private w = 1;
  private h = 1;
  private cam: EngineCamera = { yaw: 0, tilt: 42, zoom: 1, panX: 0, panY: 0 };
  private target = new THREE.Vector3();
  private targetGoal = new THREE.Vector3();
  private dof = false;
  private rtA: THREE.WebGLRenderTarget | null = null;
  private rtB: THREE.WebGLRenderTarget | null = null;
  private post: THREE.ShaderMaterial;
  private postScene = new THREE.Scene();
  private postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private raf = 0;
  private alive = true;
  private visible = true;
  private ro: ResizeObserver | null = null;
  private io: IntersectionObserver | null = null;
  private waterMats: THREE.Material[] = [];
  private spinners: THREE.Object3D[] = [];
  private lastTick = 0;
  private lastW = -1;
  private lastH = -1;
  private frameTick = 0;
  private overlaysState: EngineOverlays = {};
  private gridLines: THREE.LineSegments | null = null;
  private collisionMesh: THREE.Mesh | null = null;
  private triggerMesh: THREE.Mesh | null = null;
  private quality: 'low' | 'high';
  private raycaster = new THREE.Raycaster();
  /** Called each frame with the projector so the host can position HTML labels. */
  onFrame: ((project: (x: number, y: number, z: number) => { x: number; y: number }) => void) | null = null;

  constructor(host: HTMLElement, opts: EngineOptions = {}) {
    this.quality = opts.quality || 'high';
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;';
    host.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: !!opts.transparentBg, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.quality === 'high' ? 2048 : 1024, this.quality === 'high' ? 2048 : 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.terrain, this.objects, this.actorsGroup, this.ghosts, this.overlays);

    this.post = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        dir: { value: new THREE.Vector2() },
        amount: { value: 2.6 },
        focus: { value: 0.5 },
        finalPass: { value: 0 },
      },
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.io = new IntersectionObserver((e) => {
      this.visible = e.some((x) => x.isIntersecting);
    });
    this.io.observe(host);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ── public API ──────────────────────────────────────────────────────────────────────────────
  setScene(s: EngineScene) {
    const theme = MAP3D_THEMES.find((t) => t.id === (s.map3dTheme || 'town')) || MAP3D_THEMES[0];
    const terrainSig = [s.id, s.gridWidth, s.gridHeight, s.map3dTheme, s.tiles.join(','), (s.tileElevations || []).join(',')].join('|');
    this.theme = theme;
    this.look = LOOKS[theme.id] || LOOKS.town;
    this.dof = !!s.map3dDof;
    const firstScene = !this.data || this.data.id !== s.id;
    this.data = s;
    this.w = Math.max(1, s.gridWidth || 1);
    this.h = Math.max(1, s.gridHeight || 1);
    if (terrainSig !== this.dataSig) {
      this.dataSig = terrainSig;
      this.buildTerrain();
      this.applyLook();
      this.rebuildOverlays();
    }
    this.syncObjects(s.objects3d || []);
    this.setWeather(s.map3dWeather || 'none');
    if (firstScene) this.target.copy(this.computeTarget());
    this.refreshOverlays();
    this.dirtyShadow();
  }

  setCamera(c: EngineCamera) {
    this.cam = c;
    this.targetGoal.copy(this.computeTarget());
  }

  setActors(list: EngineActor[]) {
    const seen = new Set<string>();
    for (const a of list) {
      seen.add(a.key);
      let n = this.actorMap.get(a.key);
      if (!n) {
        n = new ActorNode(a.key);
        this.actorMap.set(a.key, n);
        this.actorsGroup.add(n.root);
        a.snap = true;
      }
      n.update(a, this.heightAt(a.x, a.y), (src) => this.image(src));
    }
    for (const [k, n] of this.actorMap) {
      if (!seen.has(k)) {
        this.actorsGroup.remove(n.root);
        n.dispose();
        this.actorMap.delete(k);
      }
    }
    this.dirtyShadow();
  }

  setOverlays(o: EngineOverlays) {
    const prev = this.overlaysState;
    this.overlaysState = o;
    if (prev.ghost !== o.ghost) this.syncGhosts(o.ghost || []);
    this.refreshOverlays();
  }

  /** Ray-cast the terrain (cell), objects and characters under a client point. */
  pick(clientX: number, clientY: number, terrainOnly = false): PickResult {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const out: PickResult = { cell: null, objId: null, actorKey: null };
    if (!terrainOnly) {
      const hitA = this.raycaster.intersectObjects(this.actorsGroup.children, true).find((h) => (h.object as THREE.Mesh).userData.actorKey);
      if (hitA) out.actorKey = hitA.object.userData.actorKey;
      const hitO = this.raycaster.intersectObjects(this.objects.children, true)[0];
      if (hitO) {
        let o: THREE.Object3D | null = hitO.object;
        while (o && !o.userData.objId) o = o.parent;
        if (o) out.objId = o.userData.objId;
      }
    }
    const hitT = this.raycaster.intersectObjects(this.terrain.children, false).find((h) => h.object.userData.pickable);
    let p: THREE.Vector3 | null = hitT ? hitT.point.clone() : null;
    if (hitT && hitT.face && Math.abs(hitT.face.normal.y) < 0.5) p!.addScaledVector(hitT.face.normal, -0.02);
    if (!p) {
      // fall back to the ground plane (outside the board while dragging)
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const v = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, v)) p = v;
    }
    if (p) {
      const x = Math.floor(p.x);
      const y = Math.floor(p.z);
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) out.cell = { x, y };
    }
    return out;
  }

  /** World units per screen pixel at the camera target (for panning). */
  unitsPerPixel(): number {
    const dist = this.camera.position.distanceTo(this.target);
    return (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / Math.max(1, this.canvas.clientHeight);
  }

  snapshot(): string {
    this.render();
    return this.canvas.toDataURL('image/png');
  }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.io?.disconnect();
    for (const n of this.actorMap.values()) n.dispose();
    this.clearGroup(this.terrain, true);
    this.rtA?.dispose();
    this.rtB?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  // ── internals ───────────────────────────────────────────────────────────────────────────────
  private image(src: string): HTMLImageElement | null {
    let img = this.images.get(src);
    if (!img) {
      img = new Image();
      img.onload = () => {
        this.dirtyShadow();
        if (this.data) this.syncObjects(this.data.objects3d || [], true);
      };
      img.src = src;
      this.images.set(src, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  private dirtyShadow() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  heightAt(x: number, y: number): number {
    const cx = Math.min(this.w - 1, Math.max(0, Math.floor(x)));
    const cy = Math.min(this.h - 1, Math.max(0, Math.floor(y)));
    const i = cy * this.w + cx;
    const t = this.data?.tiles[i];
    const top = this.heights[i] ?? 0;
    return t === 'water' ? top + WATER_DROP * 0.6 : top;
  }

  private elevOf(i: number): number {
    const s = this.data!;
    const te = s.tileElevations;
    if (te && typeof te[i] === 'number') return te[i];
    return s.tiles[i] === 'wall' ? 2 : 0;
  }

  private topMaterial(tile: string, elev: number): { key: string; mat: THREE.Material; span: number } {
    const th = this.theme;
    // natural greens are toned towards olive so the diorama reads as painted, not neon
    const g0 = new THREE.Color(th.floorEven).lerp(new THREE.Color('#7fa650'), 0.4).getHexString();
    const gTop = new THREE.Color(th.wallTop).lerp(new THREE.Color('#6f9748'), 0.35).getHexString();
    const L = (key: string, map: THREE.Texture, span: number, extra: THREE.MeshLambertMaterialParameters = {}) => ({
      key,
      span,
      mat: lambert(`top:${key}`, () => ({ map, ...extra })),
    });
    const floor = () => {
      switch (th.floorStyle) {
        case 'sand':
          return L(`sand${th.floorEven}`, sandTex(th.floorEven), 2);
        case 'marble':
          return L(`marble${th.floorEven}`, marbleTex(th.floorEven, th.floorOdd), 2);
        case 'wood':
          return L(`wood${th.floorEven}`, woodTex(th.floorEven), 1);
        case 'flagstone':
          return L(`flag${th.floorEven}`, slabTex(th.floorEven), 1);
        case 'tech':
          return L(`tech${th.floorEven}`, techTex(th.floorEven), 1);
        default:
          return L(`grass${g0}`, grassTex('#' + g0), 2);
      }
    };
    switch (tile) {
      case 'path':
        switch (th.pathStyle) {
          case 'dirt':
            return L(`dirt${th.pathBg}`, dirtTex(th.pathBg), 1);
          case 'carpet':
            return L(`carpet${th.pathBg}`, carpetTex(th.pathBg, th.trim), 1);
          case 'sandstone':
            return L(`sstone${th.pathBg}`, slabTex(th.pathBg, 'sstone'), 1);
          case 'neon':
            return L(`neon${th.pathBg}`, techTex(th.pathBg), 1);
          default:
            return L(`cobble${th.pathBg}`, cobbleTex(th.pathBg), 1);
        }
      case 'water':
        return {
          key: 'water',
          span: 2,
          mat: lambert(`water:${th.waterBg}`, () => ({ map: waterTex(th.waterBg).clone(), emissive: new THREE.Color(th.waterBg), emissiveIntensity: 0.25 })),
        };
      case 'stone':
        return L('stone', slabTex('#b9b3a8'), 1);
      case 'wood':
        return L('woodfloor', woodTex('#a8743f'), 1);
      case 'flower':
        return th.natural ? L(`flowers${g0}`, grassTex('#' + g0, true), 2) : floor();
      case 'wall':
        return th.natural ? L(`grass${gTop}`, grassTex('#' + gTop), 2) : L(`walltop${th.wallTop}`, slabTex(th.wallTop, 'walltop'), 1);
      default:
        if (elev > 0 && !th.natural) return L(`walltop${th.wallTop}`, slabTex(th.wallTop, 'walltop'), 1);
        return floor();
    }
  }

  private buildTerrain() {
    const s = this.data!;
    const w = this.w;
    const h = this.h;
    const th = this.theme;
    this.clearGroup(this.terrain, false);
    this.waterMats = [];
    const N = w * h;
    const elevs = new Array<number>(N);
    const heights = new Array<number>(N);
    for (let i = 0; i < N; i++) {
      elevs[i] = this.elevOf(i);
      heights[i] = elevs[i] * ELEV - (s.tiles[i] === 'water' ? WATER_DROP : 0);
    }
    this.heights = heights;
    const builders = new Map<string, { b: GeoBuilder; mat: THREE.Material; pick: boolean; shadow: boolean }>();
    const B = (key: string, mat: THREE.Material, pick = true, shadow = true) => {
      let e = builders.get(key);
      if (!e) {
        e = { b: new GeoBuilder(), mat, pick, shadow };
        builders.set(key, e);
      }
      return e.b;
    };
    const earth = th.natural ? th.wallFront : th.wallFront;
    const sideMat = lambert(`side:${earth}:${th.natural}`, () => ({ map: cliffTex(earth, th.wallTop, th.natural) }));
    const skirtMat = lambert(`skirt:${earth}`, () => ({ map: cliffTex(earth, th.wallTop, th.natural), color: new THREE.Color('#c9c2b8') }));
    const lipCol = '#' + new THREE.Color(th.floorEven).lerp(new THREE.Color('#7fa650'), 0.4).getHexString();
    const lipMat = lambert(`lip:${lipCol}`, () => ({ map: grassTex(lipCol) }));
    const hAt = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -SKIRT : heights[y * w + x]);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const top = heights[i];
        const tile = s.tiles[i] || 'grass';
        const tm = this.topMaterial(tile, elevs[i]);
        if (tile === 'water' && !this.waterMats.includes(tm.mat)) this.waterMats.push(tm.mat);
        const k = 1 / tm.span;
        B(tm.key, tm.mat).quad(
          [
            [x, top, y],
            [x, top, y + 1],
            [x + 1, top, y + 1],
            [x + 1, top, y],
          ],
          [0, 1, 0],
          [
            [x * k, -y * k],
            [x * k, -(y + 1) * k],
            [(x + 1) * k, -(y + 1) * k],
            [(x + 1) * k, -y * k],
          ],
        );
        // Side faces where a neighbour is lower.
        const sides: [number, number, number[][], number[]][] = [
          [x, y - 1, [[x + 1, y], [x, y]], [0, 0, -1]],
          [x, y + 1, [[x, y + 1], [x + 1, y + 1]], [0, 0, 1]],
          [x - 1, y, [[x, y], [x, y + 1]], [-1, 0, 0]],
          [x + 1, y, [[x + 1, y + 1], [x + 1, y]], [1, 0, 0]],
        ];
        for (const [nx, ny, [[ax, az], [bx, bz]], n] of sides) {
          const nb = hAt(nx, ny);
          if (nb >= top - 0.001) continue;
          const outer = nx < 0 || ny < 0 || nx >= w || ny >= h;
          const lip = th.natural && tile !== 'water' && top - nb > 0.2 ? 0.07 : 0;
          const yt = top - lip;
          const u0 = n[0] !== 0 ? az : ax;
          const u1 = n[0] !== 0 ? bz : bx;
          B(outer ? 'skirt' : 'side', outer ? skirtMat : sideMat, !outer).quad(
            [
              [ax, nb, az],
              [bx, nb, bz],
              [bx, yt, bz],
              [ax, yt, az],
            ],
            n,
            [
              [u0, nb],
              [u1, nb],
              [u1, yt],
              [u0, yt],
            ],
          );
          if (lip) {
            B('lip', lipMat).quad(
              [
                [ax + n[0] * 0.02, yt - 0.01, az + n[2] * 0.02],
                [bx + n[0] * 0.02, yt - 0.01, bz + n[2] * 0.02],
                [bx, top, bz],
                [ax, top, az],
              ],
              n,
              [
                [u0, 0],
                [u1, 0],
                [u1, 0.1],
                [u0, 0.1],
              ],
            );
          }
        }
      }
    }
    for (const [key, e] of builders) {
      const g = e.b.build();
      if (!g) continue;
      const m = new THREE.Mesh(g, e.mat);
      m.receiveShadow = true;
      m.castShadow = e.shadow && key !== 'water';
      m.userData.pickable = e.pick;
      m.userData.merged = true;
      m.matrixAutoUpdate = false;
      this.terrain.add(m);
    }
    // Legacy decorative tiles become real models.
    for (let i = 0; i < N; i++) {
      const t = s.tiles[i];
      const type = t === 'tree' ? 'tree' : t === 'chest' ? 'chest' : t === 'portal' ? 'portal' : t === 'campfire' ? 'fireplace' : null;
      if (!type) continue;
      const grp = buildModel({ type, fw: 1, fh: 1, heightPx: 40, night: this.look.night });
      grp.position.set((i % w) + 0.5, heights[i], Math.floor(i / w) + 0.5);
      this.terrain.add(grp);
    }
    // Sun & shadow camera cover the whole board.
    const R = Math.max(w, h) * 0.75 + 4;
    const sc = this.sun.shadow.camera;
    sc.left = -R;
    sc.right = R;
    sc.top = R;
    sc.bottom = -R;
    sc.near = 0.5;
    sc.far = R * 4;
    sc.updateProjectionMatrix();
    this.sun.target.position.set(w / 2, 0, h / 2);
    this.sun.position.set(w / 2 - R * 0.55, R * 1.6, h / 2 + R * 0.9);
  }

  private applyLook() {
    const L = this.look;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemiI;
    const top = this.theme.skyTop;
    const bottom = this.theme.skyBottom;
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, bottom);
    grad.addColorStop(0.55, top);
    grad.addColorStop(1, new THREE.Color(top).lerp(new THREE.Color('#ffffff'), 0.25).getStyle());
    g.fillStyle = grad;
    g.fillRect(0, 0, 2, 256);
    const prev = this.scene.background as THREE.Texture | null;
    if (prev && (prev as THREE.Texture).isTexture) prev.dispose();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = tex;
    const span = Math.max(this.w, this.h);
    this.scene.fog = new THREE.Fog(new THREE.Color(top), span * 2.4, span * 5);
  }

  private objSig(o: EngineObject, conn: number | undefined): string {
    const img = o.customImageDataUrl ? (this.image(o.customImageDataUrl) ? 'img1' : 'img0') + o.customImageDataUrl.length : '';
    const vox = getVoxelModel(o.customModelId);
    return [o.objectType, o.footprintW, o.footprintH, conn, img, this.look.night, o.noShadow, vox ? vox.id + '#' + vox.rev : ''].join('|');
  }

  private linkIndex(list: EngineObject[]): Set<string> {
    const set = new Set<string>();
    for (const o of list) {
      const b = MAP3D_OBJECT_CATALOG.find((c) => c.type === o.objectType)?.box3d;
      if (b && (b.isFence || b.isHedge)) set.add(`${o.objectType}@${o.zLevel}:${o.x},${o.y}`);
    }
    return set;
  }

  private makeObject(o: EngineObject, links: Set<string>): { grp: THREE.Group; sig: string } {
    const meta = MAP3D_OBJECT_CATALOG.find((c) => c.type === o.objectType);
    const fw = o.footprintW || meta?.footprintW || 1;
    const fh = o.footprintH || meta?.footprintH || 1;
    const linkable = meta?.box3d && (meta.box3d.isFence || meta.box3d.isHedge);
    let conn: number | undefined;
    if (linkable) {
      const has = (x: number, y: number) => links.has(`${o.objectType}@${o.zLevel}:${x},${y}`);
      conn = (has(o.x, o.y - 1) ? 1 : 0) | (has(o.x + 1, o.y) ? 2 : 0) | (has(o.x, o.y + 1) ? 4 : 0) | (has(o.x - 1, o.y) ? 8 : 0);
    }
    const sig = this.objSig(o, conn);
    const grp = new THREE.Group();
    const model = buildModel({
      type: o.objectType,
      fw,
      fh,
      heightPx: meta?.heightPx || 40,
      box: meta?.box3d as never,
      conn,
      alongZ: o.rotationDeg === 90 || o.rotationDeg === 270,
      customImage: o.customImageDataUrl ? this.image(o.customImageDataUrl) : null,
      voxel: getVoxelModel(o.customModelId),
      night: this.look.night,
    });
    if (o.noShadow) model.traverse((m) => (m.castShadow = false));
    grp.add(model);
    grp.userData.objId = o.id;
    grp.userData.linkable = !!linkable;
    return { grp, sig };
  }

  private placeObject(grp: THREE.Group, o: EngineObject) {
    const meta = MAP3D_OBJECT_CATALOG.find((c) => c.type === o.objectType);
    const fw = o.footprintW || meta?.footprintW || 1;
    const fh = o.footprintH || meta?.footprintH || 1;
    const swap = o.rotationDeg === 90 || o.rotationDeg === 270;
    const ew = swap ? fh : fw;
    const eh = swap ? fw : fh;
    const base = this.heightAt(o.x, o.y);
    grp.position.set(o.x + ew / 2, base + (o.zLevel || 0) * ELEV, o.y + eh / 2);
    grp.rotation.y = grp.userData.linkable ? 0 : (-(o.rotationDeg || 0) * Math.PI) / 180;
    grp.scale.setScalar(o.scale || 1);
    grp.visible = !o.hidden;
    grp.updateMatrixWorld(true);
  }

  private syncObjects(list: EngineObject[], force = false) {
    const links = this.linkIndex(list);
    const seen = new Set<string>();
    this.spinners = [];
    for (const o of list) {
      seen.add(o.id);
      let e = this.objMap.get(o.id);
      const meta = MAP3D_OBJECT_CATALOG.find((c) => c.type === o.objectType);
      const linkable = meta?.box3d && (meta.box3d.isFence || meta.box3d.isHedge);
      let connPart: number | undefined;
      if (linkable) {
        const has = (x: number, y: number) => links.has(`${o.objectType}@${o.zLevel}:${x},${y}`);
        connPart = (has(o.x, o.y - 1) ? 1 : 0) | (has(o.x + 1, o.y) ? 2 : 0) | (has(o.x, o.y + 1) ? 4 : 0) | (has(o.x - 1, o.y) ? 8 : 0);
      }
      const sig = this.objSig(o, connPart);
      if (!e || e.sig !== sig || force) {
        if (e) this.objects.remove(e.grp);
        const made = this.makeObject(o, links);
        e = { sig: made.sig, grp: made.grp };
        this.objMap.set(o.id, e);
        this.objects.add(e.grp);
      }
      this.placeObject(e.grp, o);
      this.applyOpacity(e.grp, o.opacity ?? 1);
      e.grp.traverse((c) => {
        if (c.userData.spin || c.userData.water) this.spinners.push(c);
      });
    }
    for (const [id, e] of this.objMap) {
      if (!seen.has(id)) {
        this.objects.remove(e.grp);
        this.objMap.delete(id);
      }
    }
    this.dirtyShadow();
  }

  private ghostMats = new Map<string, THREE.Material>();
  private ghostify(m: THREE.Material, opacity: number): THREE.Material {
    const key = `${m.uuid}:${opacity}`;
    let g = this.ghostMats.get(key);
    if (!g) {
      g = m.clone();
      g.transparent = true;
      g.opacity = opacity;
      g.depthWrite = opacity > 0.9;
      this.ghostMats.set(key, g);
    }
    return g;
  }
  private applyOpacity(grp: THREE.Group, opacity: number) {
    const cur = grp.userData.opacity ?? 1;
    if (cur === opacity) return;
    grp.userData.opacity = opacity;
    grp.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      if (!m.userData.baseMat) m.userData.baseMat = m.material;
      const base = m.userData.baseMat as THREE.Material | THREE.Material[];
      m.material = opacity >= 1 ? base : Array.isArray(base) ? base.map((b) => this.ghostify(b, opacity)) : this.ghostify(base, opacity);
      m.castShadow = opacity >= 0.9;
    });
  }

  private syncGhosts(list: EngineObject[]) {
    this.clearGroup(this.ghosts, false);
    if (!list.length) return;
    const all = [...(this.data?.objects3d || []), ...list];
    const links = this.linkIndex(all);
    for (const o of list) {
      const { grp } = this.makeObject(o, links);
      this.placeObject(grp, o);
      grp.userData.objId = undefined;
      grp.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        m.material = Array.isArray(m.material) ? m.material.map((b) => this.ghostify(b, 0.6)) : this.ghostify(m.material, 0.6);
      });
      this.ghosts.add(grp);
    }
  }

  private setWeather(kind: 'none' | 'snow' | 'petals') {
    if (this.weather && this.weather.userData.kind === kind) return;
    if (this.weather) {
      this.scene.remove(this.weather);
      this.weather.geometry.dispose();
      (this.weather.material as THREE.Material).dispose();
      this.weather = null;
    }
    if (kind === 'none') return;
    const n = Math.min(1600, this.w * this.h * 3);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = Math.random() * this.w;
      pos[i * 3 + 1] = Math.random() * 8;
      pos[i * 3 + 2] = Math.random() * this.h;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: kind === 'snow' ? '#ffffff' : '#ffb7d5', size: kind === 'snow' ? 0.09 : 0.11, transparent: true, opacity: 0.9, depthWrite: false });
    this.weather = new THREE.Points(g, m);
    this.weather.userData.kind = kind;
    this.scene.add(this.weather);
  }

  private rebuildOverlays() {
    // grid lines following the terrain tops
    if (this.gridLines) {
      this.overlays.remove(this.gridLines);
      this.gridLines.geometry.dispose();
    }
    const pts: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const t = this.heights[y * this.w + x] + 0.012;
        pts.push(x, t, y, x + 1, t, y, x, t, y, x, t, y + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.gridLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthWrite: false }));
    this.gridLines.renderOrder = 2;
    this.overlays.add(this.gridLines);
    this.collisionMesh = this.rebuildCellMesh(this.collisionMesh, (i) => {
      const s = this.data!;
      const t = s.tiles[i];
      return Boolean(s.collisions?.[i]) || t === 'wall' || t === 'water' || this.elevOf(i) >= 2;
    }, '#ef4444');
    const trig = new Set((this.data?.triggers || []).map((t) => t.y * this.w + t.x));
    this.triggerMesh = this.rebuildCellMesh(this.triggerMesh, (i) => trig.has(i), '#facc15');
  }

  private rebuildCellMesh(prev: THREE.Mesh | null, on: (i: number) => boolean, colorHex: string): THREE.Mesh {
    if (prev) {
      this.overlays.remove(prev);
      prev.geometry.dispose();
    }
    const b = new GeoBuilder();
    for (let i = 0; i < this.w * this.h; i++) {
      if (!on(i)) continue;
      const x = i % this.w;
      const y = Math.floor(i / this.w);
      const t = this.heights[i] + 0.02;
      b.quad([[x + 0.06, t, y + 0.06], [x + 0.06, t, y + 0.94], [x + 0.94, t, y + 0.94], [x + 0.94, t, y + 0.06]], [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    }
    const g = b.build() || new THREE.BufferGeometry();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.35, depthWrite: false }));
    m.renderOrder = 3;
    m.visible = false;
    this.overlays.add(m);
    return m;
  }

  private hoverMesh: THREE.Mesh | null = null;
  private boxMesh: THREE.Mesh | null = null;
  private selMesh: THREE.Mesh | null = null;
  private selHelpers: THREE.Box3Helper[] = [];

  private rectMesh(prev: THREE.Mesh | null, colorHex: string, opacity: number): THREE.Mesh {
    if (prev) return prev;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.04, 1),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity, depthWrite: false }),
    );
    m.renderOrder = 4;
    this.overlays.add(m);
    return m;
  }
  private placeRect(m: THREE.Mesh, x1: number, y1: number, x2: number, y2: number) {
    const ax = Math.max(0, Math.min(x1, x2));
    const bx = Math.min(this.w - 1, Math.max(x1, x2));
    const ay = Math.max(0, Math.min(y1, y2));
    const by = Math.min(this.h - 1, Math.max(y1, y2));
    let top = -Infinity;
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) top = Math.max(top, this.heightAt(x, y));
    m.scale.set(bx - ax + 1, 1, by - ay + 1);
    m.position.set((ax + bx + 1) / 2, top + 0.03, (ay + by + 1) / 2);
    m.visible = true;
  }

  private refreshOverlays() {
    const o = this.overlaysState;
    if (this.gridLines) this.gridLines.visible = !!o.grid;
    if (this.collisionMesh) this.collisionMesh.visible = !!o.collisions;
    if (this.triggerMesh) this.triggerMesh.visible = !!o.triggers;
    this.hoverMesh = this.rectMesh(this.hoverMesh, '#2ce8f5', 0.3);
    if (o.hover && !o.dragBox) {
      const sw = o.hoverSize?.w || 1;
      const sh = o.hoverSize?.h || 1;
      this.placeRect(this.hoverMesh, o.hover.x, o.hover.y, o.hover.x + sw - 1, o.hover.y + sh - 1);
    } else this.hoverMesh.visible = false;
    this.boxMesh = this.rectMesh(this.boxMesh, '#fde047', 0.35);
    if (o.dragBox) this.placeRect(this.boxMesh, o.dragBox.x1, o.dragBox.y1, o.dragBox.x2, o.dragBox.y2);
    else this.boxMesh.visible = false;
    this.selMesh = this.rectMesh(this.selMesh, '#60a5fa', 0.28);
    if (o.selectionBox) this.placeRect(this.selMesh, o.selectionBox.x1, o.selectionBox.y1, o.selectionBox.x2, o.selectionBox.y2);
    else this.selMesh.visible = false;
    // white wireframe boxes around selected objects
    for (const hlp of this.selHelpers) {
      this.overlays.remove(hlp);
      hlp.geometry.dispose();
    }
    this.selHelpers = [];
    for (const id of o.selectedIds || []) {
      const e = this.objMap.get(id);
      if (!e) continue;
      const bb = new THREE.Box3().setFromObject(e.grp);
      if (bb.isEmpty()) continue;
      bb.expandByScalar(0.03);
      const hlp = new THREE.Box3Helper(bb, new THREE.Color('#ffffff'));
      (hlp.material as THREE.LineBasicMaterial).depthTest = false;
      (hlp.material as THREE.LineBasicMaterial).transparent = true;
      hlp.renderOrder = 10;
      this.overlays.add(hlp);
      this.selHelpers.push(hlp);
    }
  }

  private computeTarget(): THREE.Vector3 {
    const c = this.cam;
    const f = c.follow;
    const base = f ? new THREE.Vector3(f.x + 0.5, this.heightAt(f.x, f.y), f.y + 0.5) : new THREE.Vector3(this.w / 2, 0, this.h / 2);
    if (c.panX || c.panY) {
      const upp = this.unitsPerPixelFor(c);
      const yaw = THREE.MathUtils.degToRad(c.yaw);
      // screen right / screen down projected onto the ground
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      const tiltK = 1 / Math.max(0.35, Math.cos(THREE.MathUtils.degToRad(c.tilt)));
      base.x -= (rx * c.panX + dx * c.panY * tiltK) * upp;
      base.z -= (rz * c.panX + dz * c.panY * tiltK) * upp;
    }
    return base;
  }

  private distanceFor(c: EngineCamera): number {
    const span = c.follow ? Math.min(Math.max(this.w, this.h), 16) : Math.max(this.w, this.h * 1.25);
    const aspect = this.camera.aspect || 1.6;
    const fitW = span / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * Math.min(aspect, 1.8));
    return (fitW * 1.18) / Math.max(0.2, c.zoom);
  }
  private unitsPerPixelFor(c: EngineCamera): number {
    const dist = this.distanceFor(c);
    return (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / Math.max(1, this.canvas.clientHeight);
  }

  private updateCamera(dt: number) {
    const c = this.cam;
    const k = 1 - Math.pow(0.0005, dt); // smooth follow
    this.target.lerp(this.targetGoal, c.follow ? k : 1);
    const dist = this.distanceFor(c);
    const phi = THREE.MathUtils.degToRad(Math.max(0.5, Math.min(75, c.tilt)));
    const yaw = THREE.MathUtils.degToRad(c.yaw);
    this.camera.position.set(
      this.target.x + dist * Math.sin(phi) * Math.sin(yaw),
      this.target.y + dist * Math.cos(phi),
      this.target.z + dist * Math.sin(phi) * Math.cos(yaw),
    );
    this.camera.up.set(-Math.sin(yaw) * (phi < 0.02 ? 1 : 0), phi < 0.02 ? 0 : 1, -Math.cos(yaw) * (phi < 0.02 ? 1 : 0));
    this.camera.lookAt(this.target);
    this.camera.near = Math.max(0.1, dist * 0.05);
    this.camera.far = dist * 6;
    this.camera.updateProjectionMatrix();
    return { yaw, elev: Math.PI / 2 - phi };
  }

  private resize() {
    const host = this.canvas.parentElement;
    if (!host) return;
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    this.lastW = host.clientWidth;
    this.lastH = host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    const opts = { samples: this.quality === 'high' ? 4 : 0, colorSpace: THREE.LinearSRGBColorSpace } as THREE.RenderTargetOptions;
    this.rtA?.dispose();
    this.rtB?.dispose();
    this.rtA = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), opts);
    this.rtB = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), { colorSpace: THREE.LinearSRGBColorSpace });
    this.targetGoal.copy(this.computeTarget());
    if (!this.cam.follow) this.target.copy(this.targetGoal);
  }

  private loop(now: number) {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible || document.hidden) return;
    const host = this.canvas.parentElement;
    if (host && (host.clientWidth !== this.lastW || host.clientHeight !== this.lastH)) this.resize();
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    this.step(dt, now);
    this.render();
  }

  private step(dt: number, now: number) {
    const { yaw, elev } = this.updateCamera(dt);
    // water flow & spinning props
    for (const m of this.waterMats) {
      const map = (m as THREE.MeshLambertMaterial).map;
      if (map) {
        map.offset.x = (now * 0.00004) % 1;
        map.offset.y = Math.sin(now * 0.0006) * 0.02;
      }
    }
    for (const s of this.spinners) if (s.userData.spin) s.rotation.z += dt * 1.5;
    // characters: animate & billboard
    const tick = Math.floor(now / 160);
    const frameChanged = tick !== this.frameTick;
    this.frameTick = tick;
    let moved = false;
    for (const n of this.actorMap.values()) {
      if (n.animate(dt, tick, yaw, elev, frameChanged)) moved = true;
    }
    if (moved || frameChanged) this.dirtyShadow();
    if (this.weather) {
      const arr = this.weather.geometry.attributes.position as THREE.BufferAttribute;
      const petals = this.weather.userData.kind === 'petals';
      for (let i = 0; i < arr.count; i++) {
        let y = arr.getY(i) - dt * (petals ? 0.55 : 0.8);
        let x = arr.getX(i) + Math.sin(now * 0.001 + i) * dt * (petals ? 0.5 : 0.2);
        if (y < 0) {
          y = 8;
          x = Math.random() * this.w;
        }
        arr.setXY(i, x, y);
      }
      arr.needsUpdate = true;
    }
    if (this.onFrame) {
      const v = new THREE.Vector3();
      const rect = { w: this.canvas.clientWidth, h: this.canvas.clientHeight };
      this.onFrame((x, y, z) => {
        v.set(x, y, z).project(this.camera);
        return { x: ((v.x + 1) / 2) * rect.w, y: ((1 - v.y) / 2) * rect.h };
      });
    }
  }

  /** Current on-screen anchor of an actor (for HTML labels). */
  actorAnchor(key: string): THREE.Vector3 | null {
    const n = this.actorMap.get(key);
    return n ? n.root.position.clone().add(new THREE.Vector3(0, 1.45, 0)) : null;
  }

  private render() {
    const r = this.renderer;
    if (!this.dof || !this.rtA || !this.rtB) {
      r.setRenderTarget(null);
      r.render(this.scene, this.camera);
      return;
    }
    const W = this.rtA.width;
    const H = this.rtA.height;
    r.setRenderTarget(this.rtA);
    r.render(this.scene, this.camera);
    this.post.uniforms.tDiffuse.value = this.rtA.texture;
    this.post.uniforms.dir.value.set(1 / W, 0);
    this.post.uniforms.finalPass.value = 0;
    r.setRenderTarget(this.rtB);
    r.render(this.postScene, this.postCam);
    this.post.uniforms.tDiffuse.value = this.rtB.texture;
    this.post.uniforms.dir.value.set(0, 1 / H);
    this.post.uniforms.finalPass.value = 1;
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
  }

  private clearGroup(g: THREE.Group, _disposeAll: boolean) {
    for (const c of [...g.children]) {
      g.remove(c);
      // merged terrain / overlay geometry is unique per build; model geometry stays cached & shared
      if (c.userData.merged) (c as THREE.Mesh).geometry.dispose();
    }
  }
}

// ─────────────────────────────────────── character billboard ───────────────────────────────────────
class ActorNode {
  root = new THREE.Group();
  private pivot = new THREE.Group();
  private plane: THREE.Mesh;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private mat: THREE.MeshLambertMaterial;
  private blob: THREE.Mesh;
  private label: THREE.Sprite | null = null;
  private goal = new THREE.Vector3();
  private a: EngineActor | null = null;
  private src: CanvasImageSource | string | null = null;
  private load: ((src: string) => HTMLImageElement | null) | null = null;
  private lastDraw = '';
  constructor(key: string) {
    this.canvas.width = 64;
    this.canvas.height = 64;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshLambertMaterial({ map: this.tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, emissive: new THREE.Color('#ffffff'), emissiveMap: this.tex, emissiveIntensity: 0.38 });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), this.mat);
    this.plane.position.y = 0.65;
    this.plane.castShadow = true;
    this.plane.userData.actorKey = key;
    this.plane.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    this.pivot.add(this.plane);
    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 16),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.02;
    this.root.add(this.blob, this.pivot);
  }
  update(a: EngineActor, groundY: number, load: (src: string) => HTMLImageElement | null) {
    this.a = a;
    this.src = a.sheet;
    this.load = load;
    this.goal.set(a.x + 0.5, groundY, a.y + 0.5);
    if (a.snap) this.root.position.copy(this.goal);
    this.setLabel(a.tag);
  }
  private setLabel(text?: string) {
    if ((this.label?.userData.text || '') === (text || '')) return;
    if (this.label) {
      this.root.remove(this.label);
      (this.label.material as THREE.SpriteMaterial).map?.dispose();
      this.label.material.dispose();
      this.label = null;
    }
    if (!text) return;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const g = c.getContext('2d')!;
    g.fillStyle = '#34d399';
    g.beginPath();
    g.roundRect(4, 4, 120, 24, 8);
    g.fill();
    g.fillStyle = '#052e1a';
    g.font = 'bold 15px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text.toUpperCase(), 64, 17);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    this.label.scale.set(0.9, 0.225, 1);
    this.label.position.y = -0.05;
    this.label.renderOrder = 20;
    this.label.userData.text = text;
    this.root.add(this.label);
  }
  /** Returns true while gliding. */
  animate(dt: number, tick: number, yaw: number, elev: number, frameChanged: boolean): boolean {
    const a = this.a;
    if (!a) return false;
    const d = this.root.position.distanceTo(this.goal);
    let moving = false;
    if (d > 0.001) {
      const step = Math.min(d, dt * 6.5);
      this.root.position.lerp(this.goal, step / d);
      moving = true;
    }
    this.pivot.rotation.y = yaw;
    this.pivot.rotation.x = -Math.min(elev, 1.15) * 0.8;
    if (frameChanged || !this.lastDraw) this.draw(tick);
    return moving;
  }
  private draw(tick: number) {
    const a = this.a!;
    const raw = typeof this.src === 'string' ? (this.load ? this.load(this.src) : null) : this.src;
    const img = raw as (CanvasImageSource & { width: number; height: number }) | null;
    const g = this.ctx;
    if (!img || !img.width) {
      const key = 'placeholder';
      if (this.lastDraw === key) return;
      g.clearRect(0, 0, 64, 64);
      g.fillStyle = '#a78bfa';
      g.beginPath();
      g.arc(32, 40, 16, 0, Math.PI * 2);
      g.fill();
      this.lastDraw = key;
      this.tex.needsUpdate = true;
      return;
    }
    const cols = Math.max(1, a.cols);
    const rows = Math.max(1, a.rows);
    const fw = img.width / cols;
    const fh = img.height / rows;
    const frame = cols > 1 ? (a.walking ? tick % cols : Math.floor(tick / 3) % cols) : 0;
    const row = Math.min(rows - 1, a.row);
    const key = `${frame}:${row}:${a.flip}:${img.width}`;
    if (key === this.lastDraw) return;
    this.lastDraw = key;
    // fit the frame into the square canvas, feet at the bottom
    const s = Math.min(64 / fw, 64 / fh);
    const dw = fw * s;
    const dh = fh * s;
    g.clearRect(0, 0, 64, 64);
    g.save();
    if (a.flip) {
      g.translate(64, 0);
      g.scale(-1, 1);
    }
    g.drawImage(img, frame * fw, row * fh, fw, fh, (64 - dw) / 2, 64 - dh, dw, dh);
    g.restore();
    this.tex.needsUpdate = true;
  }
  dispose() {
    this.tex.dispose();
    this.mat.dispose();
    this.plane.geometry.dispose();
    this.blob.geometry.dispose();
    (this.blob.material as THREE.Material).dispose();
    if (this.label) {
      (this.label.material as THREE.SpriteMaterial).map?.dispose();
      this.label.material.dispose();
    }
  }
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
