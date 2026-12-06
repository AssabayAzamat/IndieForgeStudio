/**
 * Palette thumbnails rendered from the real 3D models (one shared offscreen renderer, cached
 * data URLs), so the object list shows exactly what will be placed.
 */
import * as THREE from 'three';
import { MAP3D_OBJECT_CATALOG } from '../utils/map3dCatalog';
import { buildModel } from './models';

const cache = new Map<string, string>();
const waiters = new Map<string, ((url: string) => void)[]>();
let renderer: THREE.WebGLRenderer | null = null;
let failed = false;
let queue: string[] = [];
let scheduled = false;
const SIZE = 112;

function setup(): THREE.WebGLRenderer | null {
  if (renderer || failed) return renderer;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
  } catch {
    failed = true;
    renderer = null;
  }
  return renderer;
}

function renderThumb(type: string): string {
  const r = setup();
  if (!r) return '';
  const meta = MAP3D_OBJECT_CATALOG.find((c) => c.type === type);
  const fw = meta?.footprintW || 1;
  const fh = meta?.footprintH || 1;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b7280', 1.6));
  const sun = new THREE.DirectionalLight('#fff4dc', 2.2);
  sun.position.set(-2, 4, 3);
  scene.add(sun);
  const model = buildModel({ type, fw, fh, heightPx: meta?.heightPx || 40, box: meta?.box3d as never, conn: meta?.box3d?.isFence ? 10 : undefined });
  scene.add(model);
  const bb = new THREE.Box3().setFromObject(model);
  const size = bb.getSize(new THREE.Vector3());
  const centre = bb.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.62 + 0.05;
  const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.01, 50);
  cam.position.set(centre.x + radius * 1.6, centre.y + radius * 1.5, centre.z + radius * 2.2);
  cam.lookAt(centre);
  r.render(scene, cam);
  return r.domElement.toDataURL('image/png');
}

function pump() {
  scheduled = false;
  const start = performance.now();
  while (queue.length && performance.now() - start < 12) {
    const type = queue.shift()!;
    if (cache.has(type)) continue;
    const url = renderThumb(type);
    cache.set(type, url);
    (waiters.get(type) || []).forEach((cb) => cb(url));
    waiters.delete(type);
  }
  if (queue.length) schedule();
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(pump);
}

/** Cached thumbnail URL, or '' while it is being rendered (callback fires when ready). */
export function modelThumb(type: string, onReady: (url: string) => void): string {
  const hit = cache.get(type);
  if (hit !== undefined) return hit;
  waiters.set(type, [...(waiters.get(type) || []), onReady]);
  if (!queue.includes(type)) queue = [...queue, type];
  schedule();
  return '';
}
