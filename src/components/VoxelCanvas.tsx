import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { idx3, voxelGeometry, voxelMaterial, type VoxelModel } from '../engine3d/voxel';
import type { VoxelDraft } from '../utils/voxelConvert';

export type VoxelTool = 'add' | 'erase' | 'paint' | 'pick';

interface Props {
  draft: VoxelDraft;
  tool: VoxelTool;
  color: number; // palette index + 1
  mirror: boolean;
  brush: number;
  /** Called with the edited cells; `begin` = first change of a new stroke (for undo). */
  onEdit: (cells: Uint8Array, begin: boolean) => void;
  onPick: (color: number) => void;
}

/** MagicaVoxel-style 3D editor: left = tool, right-drag = orbit, middle/Shift-drag = pan, wheel = zoom. */
export const VoxelCanvas: React.FC<Props> = (props) => {
  const host = useRef<HTMLDivElement | null>(null);
  const live = useRef(props);
  live.current = props;
  const api = useRef<{ rebuild: (d: VoxelDraft) => void } | null>(null);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0f17');
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a4466', 1.5));
    const sun = new THREE.DirectionalLight('#fff4dd', 1.7);
    sun.position.set(30, 60, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
    scene.add(sun.target);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    const root = new THREE.Group();
    scene.add(root);
    const meshObj = new THREE.Mesh(new THREE.BufferGeometry(), voxelMaterial());
    meshObj.castShadow = true;
    meshObj.receiveShadow = true;
    root.add(meshObj);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#181f2e' }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    root.add(floor);
    let grid: THREE.Object3D | null = null;
    let frame: THREE.LineSegments | null = null;
    const cursor = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
      new THREE.LineBasicMaterial({ color: '#fee761' }),
    );
    cursor.visible = false;
    root.add(cursor);

    const orbit = { theta: 0.7, phi: 0.95, dist: 40, tx: 0, ty: 4, tz: 0 };
    let dims = { sx: 0, sy: 0, sz: 0 };
    const place = () => {
      const { theta, phi, dist, tx, ty, tz } = orbit;
      cam.position.set(tx + dist * Math.sin(phi) * Math.sin(theta), ty + dist * Math.cos(phi), tz + dist * Math.sin(phi) * Math.cos(theta));
      cam.lookAt(tx, ty, tz);
    };

    const rebuild = (d: VoxelDraft) => {
      meshObj.geometry.dispose();
      meshObj.geometry = voxelGeometry(d as unknown as VoxelModel, d.cells, 1, false);
      if (d.sx !== dims.sx || d.sy !== dims.sy || d.sz !== dims.sz) {
        dims = { sx: d.sx, sy: d.sy, sz: d.sz };
        root.position.set(-d.sx / 2, 0, -d.sz / 2);
        floor.scale.set(d.sx, d.sz, 1);
        floor.position.set(d.sx / 2, -0.001, d.sz / 2);
        if (grid) root.remove(grid);
        const g = new THREE.Group();
        const fine = new THREE.GridHelper(1, 1);
        g.add(fine);
        // voxel lines + bold tile lines
        const pts: number[] = [];
        const bold: number[] = [];
        for (let x = 0; x <= d.sx; x++) (x % d.res === 0 ? bold : pts).push(x, 0.002, 0, x, 0.002, d.sz);
        for (let z = 0; z <= d.sz; z++) (z % d.res === 0 ? bold : pts).push(0, 0.002, z, d.sx, 0.002, z);
        g.remove(fine);
        const mk = (arr: number[], c: string, o: number) => {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
          return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o }));
        };
        g.add(mk(pts, '#3a4466', 0.6), mk(bold, '#2ce8f5', 0.9));
        grid = g;
        root.add(g);
        if (frame) root.remove(frame);
        frame = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(d.sx, d.sy, d.sz)),
          new THREE.LineBasicMaterial({ color: '#5a6988', transparent: true, opacity: 0.45 }),
        );
        frame.position.set(d.sx / 2, d.sy / 2, d.sz / 2);
        root.add(frame);
        orbit.dist = Math.max(d.sx, d.sy, d.sz) * 2.1 + 6;
        orbit.ty = d.sy * 0.4;
        orbit.tx = 0;
        orbit.tz = 0;
        sun.position.set(d.sx, d.sy * 3 + 20, d.sz * 1.5);
        const sc = sun.shadow.camera as THREE.OrthographicCamera;
        const span = Math.max(d.sx, d.sy, d.sz);
        sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span;
        sc.updateProjectionMatrix();
        place();
      }
    };
    api.current = { rebuild };
    rebuild(live.current.draft);

    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    place();

    let raf = 0;
    const loop = () => {
      renderer.render(scene, cam);
      raf = requestAnimationFrame(loop);
    };
    loop();

    // ── picking ──
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    type Hit = { cell: [number, number, number]; place: [number, number, number]; normal: [number, number, number] } | null;
    const hitAt = (cx: number, cy: number): Hit => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const d = live.current.draft;
      const hits = ray.intersectObject(meshObj, false);
      if (hits.length && hits[0].face) {
        const n = hits[0].face.normal;
        const p = root.worldToLocal(hits[0].point.clone());
        const cell: [number, number, number] = [Math.floor(p.x - n.x * 0.5), Math.floor(p.y - n.y * 0.5), Math.floor(p.z - n.z * 0.5)];
        return { cell, place: [cell[0] + Math.round(n.x), cell[1] + Math.round(n.y), cell[2] + Math.round(n.z)], normal: [Math.round(n.x), Math.round(n.y), Math.round(n.z)] };
      }
      const fh = ray.intersectObject(floor, false);
      if (fh.length) {
        const p = root.worldToLocal(fh[0].point.clone());
        const x = Math.floor(p.x), z = Math.floor(p.z);
        if (x >= 0 && z >= 0 && x < d.sx && z < d.sz) return { cell: [x, -1, z], place: [x, 0, z], normal: [0, 1, 0] };
      }
      return null;
    };
    const inside = (d: VoxelDraft, x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < d.sx && y < d.sy && z < d.sz;

    let drag: null | { mode: 'tool' | 'orbit' | 'pan'; x: number; y: number; lock?: { axis: number; value: number }; cells?: Uint8Array; done?: Set<number> } = null;

    const apply = (h: Hit, stroke: NonNullable<typeof drag>) => {
      if (!h) return;
      const p = live.current;
      const d = p.draft;
      const target = p.tool === 'add' ? h.place : h.cell;
      if (p.tool === 'pick') {
        if (inside(d, ...target)) {
          const v = d.cells[idx3(d, ...target)];
          if (v) p.onPick(v);
        }
        return;
      }
      if (stroke.lock && target[stroke.lock.axis] !== stroke.lock.value) return;
      if (!stroke.lock && p.tool === 'add') {
        const axis = h.normal[0] ? 0 : h.normal[1] ? 1 : 2;
        stroke.lock = { axis, value: target[axis] };
      }
      const begin = !stroke.cells;
      const cells = stroke.cells || d.cells.slice();
      stroke.cells = cells;
      const b = p.brush;
      const off = Math.floor((b - 1) / 2);
      let changed = false;
      const put = (x: number, y: number, z: number) => {
        if (!inside(d, x, y, z)) return;
        const i = idx3(d, x, y, z);
        const before = cells[i];
        if (p.tool === 'add') { if (!before) cells[i] = p.color; }
        else if (p.tool === 'erase') cells[i] = 0;
        else if (p.tool === 'paint') { if (before) cells[i] = p.color; }
        if (cells[i] !== before) changed = true;
      };
      for (let dy = 0; dy < b; dy++) for (let dz = 0; dz < b; dz++) for (let dx = 0; dx < b; dx++) {
        // the brush grows in the plane of the clicked face only
        const n = h.normal;
        const ox = n[0] ? 0 : dx - off, oy = n[1] ? 0 : dy - off, oz = n[2] ? 0 : dz - off;
        if ((n[0] && dx) || (n[1] && dy) || (n[2] && dz)) continue;
        const x = target[0] + ox, y = target[1] + oy, z = target[2] + oz;
        put(x, y, z);
        if (p.mirror) put(d.sx - 1 - x, y, z);
      }
      if (changed || begin) p.onEdit(cells, begin);
    };

    const showCursor = (h: Hit) => {
      const p = live.current;
      if (!h) { cursor.visible = false; return; }
      const c = p.tool === 'add' ? h.place : h.cell;
      if (c[1] < 0) { cursor.visible = false; return; }
      cursor.visible = true;
      const b = p.tool === 'pick' ? 1 : p.brush;
      cursor.scale.set(h.normal[0] ? 1 : b, h.normal[1] ? 1 : b, h.normal[2] ? 1 : b);
      const off = Math.floor((b - 1) / 2);
      cursor.position.set(
        c[0] + (h.normal[0] ? 0.5 : b / 2 - off),
        c[1] + (h.normal[1] ? 0.5 : b / 2 - off),
        c[2] + (h.normal[2] ? 0.5 : b / 2 - off),
      );
      (cursor.material as THREE.LineBasicMaterial).color.set(p.tool === 'erase' ? '#ff0044' : p.tool === 'paint' ? '#2ce8f5' : '#fee761');
    };

    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      if (e.button === 2) drag = { mode: 'orbit', x: e.clientX, y: e.clientY };
      else if (e.button === 1 || (e.button === 0 && e.shiftKey)) drag = { mode: 'pan', x: e.clientX, y: e.clientY };
      else if (e.button === 0) {
        drag = { mode: 'tool', x: e.clientX, y: e.clientY, done: new Set() };
        apply(hitAt(e.clientX, e.clientY), drag);
      }
    };
    const move = (e: PointerEvent) => {
      if (!drag || drag.mode === 'tool') {
        const h = hitAt(e.clientX, e.clientY);
        showCursor(h);
        if (drag && drag.mode === 'tool' && live.current.tool !== 'pick') {
          const c = live.current.tool === 'add' ? h?.place : h?.cell;
          const key = c ? c.join(',') : '';
          if (c && !drag.done!.has(key as never)) { (drag.done as unknown as Set<string>).add(key); apply(h, drag); }
        }
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.mode === 'orbit') {
        orbit.theta -= dx * 0.008;
        orbit.phi = Math.max(0.08, Math.min(Math.PI - 0.08, orbit.phi - dy * 0.008));
      } else {
        const k = orbit.dist * 0.0018;
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
        orbit.tx -= (right.x * dx - up.x * dy) * k;
        orbit.ty -= (right.y * dx - up.y * dy) * k;
        orbit.tz -= (right.z * dx - up.z * dy) * k;
      }
      place();
    };
    const up = () => { drag = null; };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      orbit.dist = Math.max(4, Math.min(400, orbit.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
      place();
    };
    const ctx = (e: MouseEvent) => e.preventDefault();
    const leave = () => { cursor.visible = false; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', ctx);
    (el as unknown as { __view: (n: number) => void }).__view = (n: number) => {
      orbit.theta = n * (Math.PI / 2) + 0.0001;
      orbit.phi = n === 4 ? 0.09 : 1.25;
      place();
    };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', ctx);
      meshObj.geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      el.removeChild(renderer.domElement);
      api.current = null;
    };
  }, []);

  useEffect(() => {
    api.current?.rebuild(props.draft);
  }, [props.draft]);

  return <div ref={host} data-voxel-canvas="" className="relative h-full w-full cursor-crosshair overflow-hidden rounded-xl" />;
};

/** Snap the camera of the canvas inside `root` to front / right / back / left / top. */
export function voxelView(root: HTMLElement | null, n: number) {
  const el = root?.querySelector('[data-voxel-canvas]') as unknown as { __view?: (n: number) => void } | null;
  el?.__view?.(n);
}
