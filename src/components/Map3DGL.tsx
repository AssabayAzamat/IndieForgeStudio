import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GameCharacter, GameScene, Map3DObject } from '../types/game';
import { MapWorld, webglAvailable, type EngineActor } from '../engine3d/world';
import { characterSheet, rowFor } from '../engine3d/sheets';
import { Map3DViewport } from './Map3DViewport';

export interface Map3DGLProps {
  scene: GameScene;
  characters: GameCharacter[];
  topDownEdit: boolean;
  cameraYaw: number;
  cameraTiltDeg?: number;
  cameraPan?: { x: number; y: number };
  zoomPct?: number;
  cellPx?: number;
  interactive?: boolean;
  selectedObjectId?: string | null;
  selectedObjectIds?: string[];
  playerPos?: { x: number; y: number };
  hoverCell?: { x: number; y: number } | null;
  dragBox?: { x1: number; y1: number; x2: number; y2: number } | null;
  selectionBox?: { x1: number; y1: number; x2: number; y2: number } | null;
  previewFootprint?: { w: number; h: number };
  ghostObjects?: Map3DObject[] | null;
  onRightClick?: () => void;
  /** Right click on a placed object (opens the object context menu). */
  onObjectContextMenu?: (objId: string, clientX: number, clientY: number) => void;
  showGrid?: boolean;
  showCollisions?: boolean;
  showTriggers?: boolean;
  startLabel?: string;
  hintText?: string;
  onCellMouseDown?: (x: number, y: number, e: React.MouseEvent) => void;
  onCellMouseEnter?: (x: number, y: number) => void;
  onMouseUpStage?: () => void;
  onHoverClear?: () => void;
  onSelectObject?: (objId: string, multiToggle?: boolean) => void;
  onMoveObject?: (objId: string, newX: number, newY: number) => void;
  onCameraChange?: (patch: { yaw?: number; tilt?: number; panX?: number; panY?: number; zoom?: number }) => void;
}

let glSupport: boolean | null = null;

/**
 * WebGL map viewport (real shadows, textured models, tilt-shift). Same props as the legacy CSS-3D
 * viewport, which stays as a fallback for machines without WebGL.
 */
export const Map3DGL: React.FC<Map3DGLProps> = (props) => {
  if (glSupport === null) glSupport = webglAvailable();
  if (!glSupport) return <Map3DViewport {...props} />;
  return <Map3DGLInner {...props} />;
};

const NO_PAN = { x: 0, y: 0 };

const Map3DGLInner: React.FC<Map3DGLProps> = ({
  scene,
  characters,
  topDownEdit,
  cameraYaw,
  cameraTiltDeg = 42,
  cameraPan = NO_PAN,
  zoomPct = 100,
  interactive = false,
  selectedObjectId = null,
  selectedObjectIds,
  playerPos,
  hoverCell = null,
  dragBox = null,
  selectionBox = null,
  previewFootprint,
  ghostObjects = null,
  onRightClick,
  onObjectContextMenu,
  showGrid = true,
  showCollisions = false,
  showTriggers = false,
  startLabel = 'START',
  hintText,
  onCellMouseDown,
  onCellMouseEnter,
  onMouseUpStage,
  onHoverClear,
  onSelectObject,
  onMoveObject,
  onCameraChange,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<MapWorld | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const world = new MapWorld(host, { quality: 'high' });
    worldRef.current = world;
    setReady(true);
    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, []);

  // scene data
  useEffect(() => {
    if (!ready) return;
    worldRef.current?.setScene(scene);
  }, [ready, scene]);

  // camera
  const follow = !interactive && playerPos ? playerPos : null;
  useEffect(() => {
    worldRef.current?.setCamera({
      yaw: cameraYaw,
      tilt: topDownEdit ? 0 : cameraTiltDeg,
      zoom: zoomPct / 100,
      panX: cameraPan.x,
      panY: cameraPan.y,
      follow,
    });
  }, [ready, cameraYaw, cameraTiltDeg, topDownEdit, zoomPct, cameraPan.x, cameraPan.y, follow?.x, follow?.y]); // eslint-disable-line react-hooks/exhaustive-deps

  // characters (NPCs + hero) with walking direction for the hero
  const spawn = playerPos || scene.playerSpawn;
  const lastPos = useRef(spawn);
  const motion = useRef({ row: 0, flip: false, until: 0 });
  if (lastPos.current.x !== spawn.x || lastPos.current.y !== spawn.y) {
    const dx = spawn.x - lastPos.current.x;
    const dy = spawn.y - lastPos.current.y;
    motion.current = { row: rowFor(dx !== 0 ? 'walk_side' : dy < 0 ? 'walk_up' : 'walk_down'), flip: dx < 0, until: performance.now() + 420 };
    lastPos.current = spawn;
  }
  const [, setPulse] = useState(0);
  useEffect(() => {
    if (!playerPos) return;
    const t = window.setTimeout(() => setPulse((p) => p + 1), 460);
    return () => window.clearTimeout(t);
  }, [playerPos?.x, playerPos?.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const moving = Boolean(playerPos) && performance.now() < motion.current.until;

  const actors = useMemo<EngineActor[]>(() => {
    const out: EngineActor[] = [];
    for (const npc of scene.npcs) {
      const ch = characters.find((c) => c.id === npc.characterId);
      const sh = ch ? characterSheet(ch) : null;
      out.push({ key: npc.id, x: npc.x, y: npc.y, sheet: sh?.sheet || null, rows: sh?.rows || 1, cols: sh?.cols || 1, row: 0, flip: false, walking: false });
    }
    const hero = characters.find((c) => c.isPlayer) || characters[0];
    if (hero) {
      const sh = characterSheet(hero);
      out.push({
        key: '__player__',
        x: spawn.x,
        y: spawn.y,
        sheet: sh.sheet,
        rows: sh.rows,
        cols: sh.cols,
        row: moving ? motion.current.row : 0,
        flip: moving && motion.current.flip,
        walking: moving,
        tag: interactive ? startLabel : undefined,
      });
    }
    return out;
  }, [scene.npcs, characters, spawn.x, spawn.y, moving, interactive, startLabel]);
  useEffect(() => {
    if (ready) worldRef.current?.setActors(actors);
  }, [ready, actors]);

  // editor overlays
  const selectedIds = useMemo(
    () => [...(selectedObjectIds || []), ...(selectedObjectId ? [selectedObjectId] : [])],
    [selectedObjectIds, selectedObjectId],
  );
  useEffect(() => {
    if (!ready) return;
    worldRef.current?.setOverlays({
      hover: interactive ? hoverCell : null,
      hoverSize: previewFootprint,
      dragBox,
      selectionBox,
      selectedIds,
      ghost: ghostObjects,
      grid: interactive && showGrid,
      collisions: showCollisions,
      triggers: showTriggers,
    });
  }, [ready, interactive, hoverCell, previewFootprint, dragBox, selectionBox, selectedIds, ghostObjects, showGrid, showCollisions, showTriggers, scene]);

  // ── input ────────────────────────────────────────────────────────────────────────────────
  const live = useRef({ onCellMouseEnter, onMoveObject, onCameraChange, zoomPct });
  live.current = { onCellMouseEnter, onMoveObject, onCameraChange, zoomPct };
  const drag = useRef<{ mode: 'orbit' | 'pan'; sx: number; sy: number; yaw: number; tilt: number; px: number; py: number; obj?: string } | null>(null);
  const dragObj = useRef<string | null>(null);
  const lastCell = useRef(-1);
  const raf = useRef<number | null>(null);
  const pending = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      const cb = live.current.onCameraChange;
      if (!cb) return;
      e.preventDefault();
      cb({ zoom: Math.max(40, Math.min(260, live.current.zoomPct + (e.deltaY < 0 ? 10 : -10))) });
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => host.removeEventListener('wheel', onWheel);
  }, [interactive]);

  const flush = () => {
    raf.current = null;
    const p = pending.current;
    pending.current = null;
    const world = worldRef.current;
    if (!p || !world) return;
    const d = drag.current;
    const L = live.current;
    if (d && L.onCameraChange) {
      const dx = p.x - d.sx;
      const dy = p.y - d.sy;
      if (d.mode === 'orbit') {
        L.onCameraChange({ yaw: (d.yaw - Math.round(dx * 0.45) + 3600) % 360, tilt: Math.max(0, Math.min(70, d.tilt - Math.round(dy * 0.3))) });
      } else L.onCameraChange({ panX: d.px + dx, panY: d.py + dy });
      return;
    }
    const hit = world.pick(p.x, p.y, true);
    if (!hit.cell) return;
    const idx = hit.cell.y * scene.gridWidth + hit.cell.x;
    if (idx === lastCell.current) return;
    lastCell.current = idx;
    L.onCellMouseEnter?.(hit.cell.x, hit.cell.y);
    if (dragObj.current) L.onMoveObject?.(dragObj.current, hit.cell.x, hit.cell.y);
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (!interactive) return;
    const world = worldRef.current;
    if (!world) return;
    hostRef.current?.focus();
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      if (!onCameraChange) return;
      e.preventDefault();
      const hit = e.button === 2 ? world.pick(e.clientX, e.clientY) : null;
      drag.current = {
        mode: e.button === 2 ? 'orbit' : 'pan',
        sx: e.clientX,
        sy: e.clientY,
        yaw: cameraYaw,
        tilt: cameraTiltDeg,
        px: cameraPan.x,
        py: cameraPan.y,
        obj: hit?.objId || undefined,
      };
      return;
    }
    if (e.button !== 0) return;
    const hit = world.pick(e.clientX, e.clientY);
    if (hit.objId && !ghostObjects?.length) {
      const multi = e.ctrlKey || e.metaKey;
      onSelectObject?.(hit.objId, multi);
      if (!multi) dragObj.current = hit.objId;
      lastCell.current = hit.cell ? hit.cell.y * scene.gridWidth + hit.cell.x : -1;
      return;
    }
    if (!hit.cell) return;
    lastCell.current = hit.cell.y * scene.gridWidth + hit.cell.x;
    onCellMouseDown?.(hit.cell.x, hit.cell.y, e);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!interactive) return;
    pending.current = { x: e.clientX, y: e.clientY };
    if (raf.current === null) raf.current = requestAnimationFrame(flush);
  };

  const onMouseUp = (e?: React.MouseEvent) => {
    const d = drag.current;
    if (e && e.button === 2) {
      const still = !d || Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) < 5;
      if (still) {
        if (d?.obj && onObjectContextMenu) onObjectContextMenu(d.obj, e.clientX, e.clientY);
        else onRightClick?.();
      }
    }
    drag.current = null;
    dragObj.current = null;
    onMouseUpStage?.();
  };

  useEffect(() => () => {
    if (raf.current) cancelAnimationFrame(raf.current);
  }, []);

  return (
    <div
      ref={hostRef}
      tabIndex={interactive ? 0 : -1}
      className="select-none focus:outline-none"
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', cursor: interactive ? (drag.current ? 'grabbing' : 'crosshair') : 'default', background: '#0b1220' }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={() => {
        drag.current = null;
        dragObj.current = null;
        lastCell.current = -1;
        onHoverClear?.();
        onMouseUpStage?.();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {interactive && hintText && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 z-40 rounded-lg border border-white/10 bg-black/65 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-xs">
          {hintText}
        </div>
      )}
    </div>
  );
};
