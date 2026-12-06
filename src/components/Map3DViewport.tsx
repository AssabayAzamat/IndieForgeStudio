import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { GameCharacter, GameScene, Map3DObject, Map3DObjectType, SpriteAnimKey, TileType } from '../types/game';
import { modelThumb } from '../engine3d/thumbs';
import {
  MAP3D_OBJECT_CATALOG,
  MAP3D_OBJECT_SVGS,
  MAP3D_THEMES,
  type Map3DBoxSpec,
  type Map3DThemeDef,
} from '../utils/map3dCatalog';
import {
  foliageTexture,
  paintFloor,
  roofTexture,
  terrainSideTexture,
  terrainTopTexture,
  wallTexture,
} from '../utils/map3dTextures';
import { PixelSpriteCanvas } from './PixelSpriteCanvas';
import { Model3D, hasModel } from './Map3DModels';
import { ensureCharacterAnimations } from '../utils/pixelSpriteEngine';

interface Map3DViewportProps {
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
  /** Object shown under the cursor before placing it (rotation preview). */
  ghostObjects?: Map3DObject[] | null;
  /** Right click without dragging (used to rotate the object being placed). */
  onRightClick?: () => void;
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
  onCameraChange?: (patch: {
    yaw?: number;
    tilt?: number;
    panX?: number;
    panY?: number;
    zoom?: number;
  }) => void;
}

const NO_PAN = { x: 0, y: 0 };
const EMPTY_SET = new Set<string>();

// ───────────────────────────────────────── object icon ─────────────────────────────────────────

export const Map3DObjectGraphic: React.FC<{
  type: Map3DObjectType;
  customImageDataUrl?: string;
  size?: number;
  shadow?: boolean;
}> = memo(({ type, customImageDataUrl, size = 38, shadow = true }) => {
  const [thumb, setThumb] = useState(() => (type !== 'custom' ? modelThumb(type, () => {}) : ''));
  useEffect(() => {
    if (type === 'custom') return;
    let alive = true;
    const now = modelThumb(type, (url) => alive && setThumb(url));
    if (now) setThumb(now);
    return () => {
      alive = false;
    };
  }, [type]);
  if (type === 'custom' && customImageDataUrl) {
    return (
      <img
        src={customImageDataUrl}
        alt="3D Object"
        draggable={false}
        style={{ width: size, height: size }}
        className={`object-contain pointer-events-none select-none ${shadow ? 'drop-shadow-md' : ''}`}
      />
    );
  }
  if (type !== 'custom' && thumb) {
    return (
      <img
        src={thumb}
        alt=""
        draggable={false}
        style={{ width: size, height: size, imageRendering: 'auto' }}
        className={`object-contain pointer-events-none select-none ${shadow ? 'drop-shadow-md' : ''}`}
      />
    );
  }
  const inner =
    type !== 'custom' && MAP3D_OBJECT_SVGS[type] ? MAP3D_OBJECT_SVGS[type] : (MAP3D_OBJECT_SVGS.crate as string);
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`pointer-events-none block ${shadow ? 'drop-shadow-md' : ''}`}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
});
Map3DObjectGraphic.displayName = 'Map3DObjectGraphic';

// ───────────────────────────────────────── helpers ─────────────────────────────────────────

const shadeOverlay = (dir: string, base: number) =>
  `linear-gradient(${dir}, rgba(8,6,18,${(base + 0.3).toFixed(2)}), rgba(8,6,18,${base.toFixed(2)}))`;

type FaceSide = 'S' | 'N' | 'W' | 'E';
/** Gradient direction pointing from the bottom of a vertical face to its top edge. */
const UPWARD: Record<FaceSide, string> = { S: 'to top', N: 'to bottom', W: 'to right', E: 'to left' };
/** Gradient direction pointing from the top edge of the face downwards. */
const DOWNWARD: Record<FaceSide, string> = { S: 'to bottom', N: 'to top', W: 'to left', E: 'to right' };
const FACE_DARKNESS: Record<FaceSide, number> = { S: 0.04, W: 0.0, N: 0.1, E: 0.22 };

/**
 * Style for a vertical face standing on a cell/box edge, `height` px tall, starting at `z0`.
 * Faces stand along the edges of a (width × depth) parent.
 */
function faceStyle(side: FaceSide, width: number, depth: number, height: number, z0: number): React.CSSProperties {
  const lift = z0 ? `translateZ(${z0}px) ` : '';
  switch (side) {
    case 'S':
      return {
        position: 'absolute',
        left: 0,
        bottom: 0,
        width,
        height,
        transformOrigin: 'bottom center',
        transform: `${lift}rotateX(-90deg)`,
      };
    case 'N':
      return {
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        transformOrigin: 'top center',
        transform: `${lift}rotateX(90deg)`,
      };
    case 'W':
      return {
        position: 'absolute',
        left: 0,
        top: 0,
        width: height,
        height: depth,
        transformOrigin: 'left center',
        transform: `${lift}rotateY(-90deg)`,
      };
    case 'E':
    default:
      return {
        position: 'absolute',
        right: 0,
        top: 0,
        width: height,
        height: depth,
        transformOrigin: 'right center',
        transform: `${lift}rotateY(90deg)`,
      };
  }
}

/** A solid little cuboid (used for chimneys, fence posts and rails). */
const MiniBox: React.FC<{
  x: number;
  y: number;
  w: number;
  d: number;
  z: number;
  h: number;
  color: string;
  top?: string;
}> = ({ x, y, w, d, z, h, color, top }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: w,
      height: d,
      transformStyle: 'preserve-3d',
      transform: `translateZ(${z}px)`,
    }}
  >
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: top || color,
        transform: `translateZ(${h}px)`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.3)',
      }}
    />
    {(['S', 'N', 'W', 'E'] as FaceSide[]).map((side) => (
      <div
        key={side}
        style={{
          ...faceStyle(side, w, d, h, 0),
          background: `${shadeOverlay(UPWARD[side], FACE_DARKNESS[side])}, ${color}`,
        }}
      />
    ))}
  </div>
);

// ───────────────────────────────────────── ground ─────────────────────────────────────────

const FloorCanvas = memo(function FloorCanvas({
  w,
  h,
  tiles,
  elevs,
  theme,
  showGrid,
  boardW,
  boardH,
}: {
  w: number;
  h: number;
  tiles: TileType[];
  elevs: number[];
  theme: Map3DThemeDef;
  showGrid: boolean;
  boardW: number;
  boardH: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    // Coalesce rapid edits (brush drags) into one repaint per frame.
    const raf = requestAnimationFrame(() => {
      if (ref.current) paintFloor(ref.current, { w, h, tiles, elevations: elevs, theme, showGrid });
    });
    return () => cancelAnimationFrame(raf);
  }, [w, h, tiles, elevs, theme, showGrid]);
  return (
    <canvas
      ref={ref}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: boardW,
        height: boardH,
        imageRendering: 'pixelated',
        pointerEvents: 'none',
      }}
    />
  );
});

/** Invisible flat grid used purely for mouse hit-testing (data-i = tile index). */
const HitGrid = memo(function HitGrid({ w, h, cell }: { w: number; h: number; cell: number }) {
  const cells = useMemo(() => Array.from({ length: w * h }, (_, i) => <div key={i} data-i={i} />), [w, h]);
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        display: 'grid',
        gridTemplateColumns: `repeat(${w}, ${cell}px)`,
        gridAutoRows: `${cell}px`,
      }}
    >
      {cells}
    </div>
  );
});

const CollisionCanvas = memo(function CollisionCanvas({
  w,
  h,
  blocked,
  elevs,
  boardW,
  boardH,
}: {
  w: number;
  h: number;
  blocked: boolean[];
  elevs: number[];
  boardW: number;
  boardH: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const T = 8;
    c.width = w * T;
    c.height = h * T;
    ctx.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < w * h; i++) {
      if (!blocked[i] || elevs[i] > 0) continue;
      const x = (i % w) * T;
      const y = Math.floor(i / w) * T;
      ctx.fillStyle = 'rgba(239,68,68,0.28)';
      ctx.fillRect(x, y, T, T);
      ctx.fillStyle = 'rgba(248,113,113,0.65)';
      for (let k = 0; k < T; k += 3) ctx.fillRect(x + k, y + (T - 1 - k), 1, 1);
    }
  }, [w, h, blocked, elevs]);
  return (
    <canvas
      ref={ref}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: boardW,
        height: boardH,
        imageRendering: 'pixelated',
        pointerEvents: 'none',
        transform: 'translateZ(1px)',
      }}
    />
  );
});

const COLLISION_HATCH =
  'repeating-linear-gradient(45deg, rgba(239,68,68,0.38) 0 4px, transparent 4px 8px)';

interface TerrainCellProps {
  i: number;
  x: number;
  y: number;
  e: number;
  nN: number;
  nS: number;
  nW: number;
  nE: number;
  theme: Map3DThemeDef;
  cell: number;
  elevUnit: number;
  topDownEdit: boolean;
  hatched: boolean;
}

/** One raised tile. Memoised on primitive props, so editing one cell re-renders only its neighbours. */
const TerrainCell = memo(function TerrainCell({
  i,
  x,
  y,
  e,
  nN,
  nS,
  nW,
  nE,
  theme,
  cell,
  elevUnit,
  topDownEdit,
  hatched,
}: TerrainCellProps) {
  const lip = Math.max(2, Math.round(cell * 0.08));
  const nb: Record<FaceSide, number> = { N: nN, S: nS, W: nW, E: nE };
  const rim: string[] = [];
  if (nN < e) rim.push('inset 0 2px 0 rgba(255,250,230,0.25)');
  if (nW < e) rim.push('inset 2px 0 0 rgba(255,250,230,0.18)');
  if (nS < e) rim.push('inset 0 -2px 0 rgba(10,8,20,0.35)');
  if (nE < e) rim.push('inset -2px 0 0 rgba(10,8,20,0.3)');
  const hatch = hatched ? `${COLLISION_HATCH}, ` : '';
  return (
    <div
      style={{
        position: 'absolute',
        left: x * cell,
        top: y * cell,
        width: cell,
        height: cell,
        transformStyle: 'preserve-3d',
      }}
    >
      <div
        data-i={i}
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translateZ(${e * elevUnit}px)`,
          background: `${hatch}${terrainTopTexture(theme, e)}`,
          backgroundSize: hatch ? `auto, ${cell}px ${cell}px` : `${cell}px ${cell}px`,
          imageRendering: 'pixelated',
          boxShadow: rim.join(', ') || undefined,
        }}
      >
        {topDownEdit && (
          <span className="absolute top-0.5 left-0.5 rounded bg-black/55 px-1 text-[8px] font-mono text-amber-300 pointer-events-none">
            H{e}
          </span>
        )}
      </div>
      {!topDownEdit &&
        (['S', 'N', 'W', 'E'] as FaceSide[]).map((side) => {
          const below = nb[side];
          if (below >= e) return null;
          const fh = (e - below) * elevUnit;
          const lipLayer = theme.natural
            ? `linear-gradient(${DOWNWARD[side]}, ${theme.wallTop} 0 ${lip}px, rgba(10,8,20,0.45) ${lip}px ${lip + 1}px, transparent ${lip + 1}px), `
            : `linear-gradient(${DOWNWARD[side]}, ${theme.trim} 0 2px, transparent 2px), `;
          const vertical = side === 'W' || side === 'E';
          return (
            <div
              key={side}
              data-i={i}
              style={{
                ...faceStyle(side, cell, cell, fh, below * elevUnit),
                background: `${lipLayer}${shadeOverlay(UPWARD[side], FACE_DARKNESS[side])}, ${terrainSideTexture(theme, vertical)}`,
                backgroundSize: `100% 100%, 100% 100%, ${cell}px ${cell}px`,
                imageRendering: 'pixelated',
              }}
            />
          );
        })}
    </div>
  );
});

/**
 * Raised terrain. Only faces that are actually exposed (neighbour lower) are emitted, so a solid
 * wall region costs one div per tile instead of six.
 */
export const TerrainBlocks = memo(function TerrainBlocks({
  w,
  h,
  elevs,
  theme,
  cell,
  elevUnit,
  topDownEdit,
  blocked,
  showCollisions,
}: {
  w: number;
  h: number;
  elevs: number[];
  theme: Map3DThemeDef;
  cell: number;
  elevUnit: number;
  topDownEdit: boolean;
  blocked: boolean[] | null;
  showCollisions: boolean;
}) {
  const out: React.ReactNode[] = [];
  const elevAt = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : elevs[y * w + x] || 0);
  for (let i = 0; i < w * h; i++) {
    const e = elevs[i] || 0;
    if (e <= 0) continue;
    const x = i % w;
    const y = (i - x) / w;
    out.push(
      <TerrainCell
        key={i}
        i={i}
        x={x}
        y={y}
        e={e}
        nN={elevAt(x, y - 1)}
        nS={elevAt(x, y + 1)}
        nW={elevAt(x - 1, y)}
        nE={elevAt(x + 1, y)}
        theme={theme}
        cell={cell}
        elevUnit={elevUnit}
        topDownEdit={topDownEdit}
        hatched={Boolean(showCollisions && blocked && blocked[i])}
      />,
    );
  }
  return <>{out}</>;
});

/** Earth cross-section under the board edges: turns the map into a solid diorama. */
export const BoardSkirt = memo(function BoardSkirt({
  boardW,
  boardH,
  depth,
  theme,
  cell,
}: {
  boardW: number;
  boardH: number;
  depth: number;
  theme: Map3DThemeDef;
  cell: number;
}) {
  const sideH = terrainSideTexture(theme, false);
  const sideV = terrainSideTexture(theme, true);
  const bg = (dir: string, tex: string) => ({
    background: `linear-gradient(${dir}, rgba(5,4,12,0.15), rgba(5,4,12,0.85)), ${tex}`,
    backgroundSize: `100% 100%, ${cell}px ${cell}px`,
    imageRendering: 'pixelated' as const,
  });
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: boardH,
          width: boardW,
          height: depth,
          transformOrigin: 'top center',
          transform: 'rotateX(-90deg)',
          ...bg('to bottom', sideH),
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: -depth,
          width: boardW,
          height: depth,
          transformOrigin: 'bottom center',
          transform: 'rotateX(90deg)',
          ...bg('to top', sideH),
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: -depth,
          top: 0,
          width: depth,
          height: boardH,
          transformOrigin: 'right center',
          transform: 'rotateY(-90deg)',
          ...bg('to left', sideV),
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: boardW,
          top: 0,
          width: depth,
          height: boardH,
          transformOrigin: 'left center',
          transform: 'rotateY(90deg)',
          ...bg('to right', sideV),
        }}
      />
    </>
  );
});

// ───────────────────────────────────────── buildings ─────────────────────────────────────────

const FacadeWindow: React.FC<{ w: number; h: number; lit?: boolean }> = ({ w, h, lit }) => (
  <div
    style={{
      width: w,
      height: h,
      position: 'relative',
      background: lit
        ? 'linear-gradient(180deg, #fff3b0 0%, #fbbf24 100%)'
        : 'linear-gradient(160deg, #cfeefe 0%, #7cc4ec 38%, #2f6f9e 100%)',
      border: '2px solid #f8fafc',
      outline: '1px solid rgba(20,16,32,0.55)',
      borderRadius: '3px 3px 1px 1px',
      boxShadow: 'inset 0 -3px 0 rgba(0,0,0,0.18), 0 3px 0 -1px #e2e8f0',
      flexShrink: 0,
    }}
  >
    <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, marginLeft: -1, background: '#f8fafc' }} />
    <div style={{ position: 'absolute', top: '45%', left: 0, right: 0, height: 2, background: '#f8fafc' }} />
  </div>
);

const Door: React.FC<{ w: number; h: number }> = ({ w, h }) => (
  <div
    style={{
      width: w,
      height: h,
      position: 'relative',
      background: 'linear-gradient(90deg, #7c3f12 0%, #92400e 50%, #6b3410 100%)',
      border: '2px solid #3b1d08',
      borderBottom: 'none',
      borderRadius: `${Math.round(w / 2)}px ${Math.round(w / 2)}px 0 0`,
      boxShadow: 'inset 0 0 0 2px rgba(251,191,36,0.25)',
      flexShrink: 0,
    }}
  >
    <div
      style={{
        position: 'absolute',
        right: Math.max(2, Math.round(w * 0.18)),
        top: '55%',
        width: 3,
        height: 3,
        borderRadius: 99,
        background: '#fde047',
      }}
    />
  </div>
);

const BuildingBox = memo(function BuildingBox({
  widthPx,
  depthPx,
  spec,
  cell,
  topDownEdit,
  rotationDeg,
  conn,
}: {
  widthPx: number;
  depthPx: number;
  spec: Map3DBoxSpec;
  cell: number;
  topDownEdit: boolean;
  rotationDeg: number;
  /** Bitmask of same-type neighbours (1 N, 2 E, 4 S, 8 W) for auto-connecting fences & hedges. */
  conn?: number;
}) {
  const boxH = topDownEdit ? 2 : Math.round(cell * spec.heightFactor);

  // ── Auto-connecting fence piece (1×1): centre post + arms toward neighbours → corners, T's, crosses ──
  if (spec.isFence && conn !== undefined && widthPx === depthPx) {
    let m = conn;
    const vertical = rotationDeg === 90 || rotationDeg === 270;
    if (m === 0) m = vertical ? 1 | 4 : 2 | 8;
    else if (m === 1 || m === 4) m = 1 | 4;
    else if (m === 2 || m === 8) m = 2 | 8;
    const S = widthPx;
    const c = S / 2;
    const post = Math.max(4, Math.round(cell * 0.13));
    const rail = Math.max(3, Math.round(cell * 0.07));
    const ph = topDownEdit ? 2 : boxH;
    const P = (key: string, x: number, y: number, hh = ph) => (
      <MiniBox key={key} x={Math.round(x)} y={Math.round(y)} w={post} d={post} z={0} h={hh} color={spec.wallFront} top={spec.roofTop} />
    );
    const parts: React.ReactNode[] = [P('c', c - post / 2, c - post / 2, ph + (m === 5 || m === 10 ? 0 : Math.round(cell * 0.06)))];
    const arms: { bit: number; edge: [number, number]; rail: [number, number, number, number] }[] = [
      { bit: 1, edge: [c - post / 2, 0], rail: [c - rail / 2, 0, rail, c] },
      { bit: 2, edge: [S - post, c - post / 2], rail: [c, c - rail / 2, S - c, rail] },
      { bit: 4, edge: [c - post / 2, S - post], rail: [c - rail / 2, c, rail, S - c] },
      { bit: 8, edge: [0, c - post / 2], rail: [0, c - rail / 2, c, rail] },
    ];
    for (const a of arms) {
      if (!(m & a.bit)) continue;
      // Shared boundary posts are drawn once (by the E/S piece) or at a loose end.
      if (!(conn & a.bit) || a.bit === 2 || a.bit === 4) parts.push(P(`e${a.bit}`, a.edge[0], a.edge[1]));
      if (!topDownEdit) {
        [0.38, 0.78].forEach((f, i) =>
          parts.push(
            <MiniBox
              key={`r${a.bit}${i}`}
              x={Math.round(a.rail[0])}
              y={Math.round(a.rail[1])}
              w={Math.max(1, Math.round(a.rail[2]))}
              d={Math.max(1, Math.round(a.rail[3]))}
              z={Math.round(boxH * f)}
              h={rail}
              color={spec.wallSide}
              top={spec.roofTop}
            />,
          ),
        );
      }
    }
    return <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }}>{parts}</div>;
  }

  // ── Fences: posts + rails ──
  if (spec.isFence) {
    const horizontal =
      widthPx === depthPx ? !(rotationDeg === 90 || rotationDeg === 270) : widthPx > depthPx;
    const len = horizontal ? widthPx : depthPx;
    const post = Math.max(4, Math.round(cell * 0.13));
    const rail = Math.max(3, Math.round(cell * 0.07));
    const count = Math.max(2, Math.round(len / (cell * 0.5)) + 1);
    const mid = Math.round((horizontal ? depthPx : widthPx) / 2 - post / 2);
    const ph = topDownEdit ? 2 : boxH;
    const posts = Array.from({ length: count }, (_, i) => {
      const along = Math.round((i / (count - 1)) * (len - post));
      return horizontal ? (
        <MiniBox key={i} x={along} y={mid} w={post} d={post} z={0} h={ph} color={spec.wallFront} top={spec.roofTop} />
      ) : (
        <MiniBox key={i} x={mid} y={along} w={post} d={post} z={0} h={ph} color={spec.wallFront} top={spec.roofTop} />
      );
    });
    const rails = topDownEdit
      ? []
      : [0.38, 0.78].map((f, i) => {
          const rz = Math.round(boxH * f);
          const ro = Math.round(mid + (post - rail) / 2);
          return horizontal ? (
            <MiniBox key={`r${i}`} x={0} y={ro} w={len} d={rail} z={rz} h={rail} color={spec.wallSide} top={spec.roofTop} />
          ) : (
            <MiniBox key={`r${i}`} x={ro} y={0} w={rail} d={len} z={rz} h={rail} color={spec.wallSide} top={spec.roofTop} />
          );
        });
    return (
      <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }}>
        {posts}
        {rails}
      </div>
    );
  }

  // ── Hedges: leafy rounded block ──
  if (spec.isHedge) {
    const inset = Math.round(cell * 0.06);
    const cm = conn || 0;
    const iN = cm & 1 ? 0 : inset;
    const iE = cm & 2 ? 0 : inset;
    const iS = cm & 4 ? 0 : inset;
    const iW = cm & 8 ? 0 : inset;
    const leafTop = foliageTexture(spec.roofTop);
    const leafSide = foliageTexture(spec.wallFront);
    const iw = widthPx - iW - iE;
    const id = depthPx - iN - iS;
    return (
      <div
        style={{
          position: 'absolute',
          left: iW,
          top: iN,
          width: iw,
          height: id,
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: (() => {
              const r = Math.round(cell * 0.22);
              const k = (a: number, b: number) => (cm & a || cm & b ? 0 : r);
              return `${k(1, 8)}px ${k(1, 2)}px ${k(4, 2)}px ${k(4, 8)}px`;
            })(),
            background: `radial-gradient(circle at 30% 25%, rgba(255,255,220,0.28), transparent 60%), ${leafTop}`,
            backgroundSize: `100% 100%, ${Math.round(cell * 0.6)}px ${Math.round(cell * 0.6)}px`,
            transform: `translateZ(${boxH}px)`,
            boxShadow:
              [
                !(cm & 1) && 'inset 0 2px 0 rgba(10,40,20,0.35)',
                !(cm & 2) && 'inset -2px 0 0 rgba(10,40,20,0.35)',
                !(cm & 4) && 'inset 0 -2px 0 rgba(10,40,20,0.35)',
                !(cm & 8) && 'inset 2px 0 0 rgba(10,40,20,0.35)',
              ]
                .filter(Boolean)
                .join(', ') || undefined,
          }}
        />
        {!topDownEdit &&
          (['S', 'N', 'W', 'E'] as FaceSide[])
            .filter((side) => !(cm & { N: 1, E: 2, S: 4, W: 8 }[side]))
            .map((side) => (
            <div
              key={side}
              style={{
                ...faceStyle(side, iw, id, boxH, 0),
                background: `${shadeOverlay(UPWARD[side], FACE_DARKNESS[side])}, ${leafSide}`,
                backgroundSize: `100% 100%, ${Math.round(cell * 0.6)}px ${Math.round(cell * 0.6)}px`,
                borderRadius: 4,
              }}
            />
          ))}
      </div>
    );
  }

  // ── Houses ──
  const texKind = spec.wallTexture === 'timber' ? 'plaster' : spec.wallTexture || 'plaster';
  const wallH = wallTexture(texKind, spec.wallFront, false);
  const wallV = wallTexture(texKind, spec.wallFront, true);
  const doorFace: FaceSide = rotationDeg === 90 ? 'E' : rotationDeg === 180 ? 'N' : rotationDeg === 270 ? 'W' : 'S';
  const winW = Math.max(8, Math.round(cell * 0.3));
  const winH = Math.max(10, Math.round(boxH * 0.3));
  const doorW = Math.max(11, Math.round(cell * 0.4));
  const doorH = Math.max(15, Math.round(boxH * 0.45));
  const lit = false;

  const facade = (side: FaceSide, len: number) => {
    const isDoor = spec.hasDoor && side === doorFace;
    const perRow = Math.max(0, Math.min(spec.windows, Math.floor(len / (cell * 0.75))));
    const vertical = side === 'W' || side === 'E';
    // Facade content is laid out in "upright" orientation then rotated to match the face axes.
    const content = (
      <div
        style={{
          width: len,
          height: boxH,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          alignItems: 'stretch',
          padding: `${Math.round(boxH * 0.14)}px ${Math.round(cell * 0.12)}px 0`,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-around' }}>
          {Array.from({ length: perRow }).map((_, k) => (
            <FacadeWindow key={k} w={winW} h={winH} lit={lit} />
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: Math.round(cell * 0.3) }}>
          {isDoor ? <Door w={doorW} h={doorH} /> : null}
        </div>
      </div>
    );
    if (!vertical) {
      // N face: its top edge sits at the element's bottom → flip so windows read upright.
      return side === 'N' ? <div style={{ transform: 'rotate(180deg)' }}>{content}</div> : content;
    }
    // W/E faces: element X axis is "up". Rotate upright content by ±90°.
    return (
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: len,
          height: boxH,
          marginLeft: -len / 2,
          marginTop: -boxH / 2,
          transform: side === 'W' ? 'rotate(90deg)' : 'rotate(-90deg)',
        }}
      >
        {content}
      </div>
    );
  };

  // Gable roof along the longer axis. Built for a ridge along X; rotated 90° otherwise.
  const ridgeAlongX = widthPx >= depthPx;
  const RW = ridgeAlongX ? widthPx : depthPx;
  const RD = ridgeAlongX ? depthPx : widthPx;
  const over = Math.round(cell * 0.12);
  const rh = Math.round(Math.min(widthPx, depthPx) * 0.42);
  const half = RD / 2 + over;
  const slopeLen = Math.sqrt(half * half + rh * rh);
  const slopeDeg = (Math.asin(rh / slopeLen) * 180) / Math.PI;
  const shingles = roofTexture(spec.roofTop);
  const shingleSize = `${Math.round(cell * 0.7)}px ${Math.round(cell * 0.7)}px`;
  const gableWall = wallTexture(texKind, spec.wallSide, true);

  const roof =
    topDownEdit || spec.roof === 'flat' ? (
      <div
        style={{
          position: 'absolute',
          inset: -2,
          transform: `translateZ(${boxH}px)`,
          background: shingles,
          backgroundSize: shingleSize,
          border: `2px solid ${spec.roofTrim}`,
          borderRadius: 3,
          imageRendering: 'pixelated',
        }}
      />
    ) : (
      <div
        style={{
          position: 'absolute',
          left: (widthPx - RW) / 2,
          top: (depthPx - RD) / 2,
          width: RW,
          height: RD,
          transformStyle: 'preserve-3d',
          transform: ridgeAlongX ? undefined : 'rotateZ(90deg)',
        }}
      >
        {/* South slope (hinged on the ridge) */}
        <div
          style={{
            position: 'absolute',
            left: -over,
            top: RD / 2,
            width: RW + over * 2,
            height: slopeLen,
            transformOrigin: 'top center',
            transform: `translateZ(${boxH + rh}px) rotateX(${-slopeDeg}deg)`,
            background: `linear-gradient(to bottom, rgba(255,250,230,0.12), rgba(10,8,20,0.12)), ${shingles}`,
            backgroundSize: `100% 100%, ${shingleSize}`,
            borderBottom: `3px solid ${spec.roofTrim}`,
            borderTop: `2px solid ${spec.roofTrim}`,
            imageRendering: 'pixelated',
          }}
        />
        {/* North slope */}
        <div
          style={{
            position: 'absolute',
            left: -over,
            top: RD / 2 - slopeLen,
            width: RW + over * 2,
            height: slopeLen,
            transformOrigin: 'bottom center',
            transform: `translateZ(${boxH + rh}px) rotateX(${slopeDeg}deg)`,
            background: `linear-gradient(to top, rgba(10,8,20,0.25), rgba(10,8,20,0.4)), ${shingles}`,
            backgroundSize: `100% 100%, ${shingleSize}`,
            borderTop: `3px solid ${spec.roofTrim}`,
            imageRendering: 'pixelated',
          }}
        />
        {/* Gable triangles */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: rh,
            height: RD,
            transformOrigin: 'left center',
            transform: `translateZ(${boxH}px) rotateY(-90deg)`,
            clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
            background: `linear-gradient(to right, rgba(8,6,18,0.1), rgba(8,6,18,0.25)), ${gableWall}`,
            backgroundSize: `100% 100%, ${cell}px ${cell}px`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: RW - rh,
            top: 0,
            width: rh,
            height: RD,
            transformOrigin: 'right center',
            transform: `translateZ(${boxH}px) rotateY(90deg)`,
            clipPath: 'polygon(100% 0, 0 50%, 100% 100%)',
            background: `linear-gradient(to left, rgba(8,6,18,0.3), rgba(8,6,18,0.45)), ${gableWall}`,
            backgroundSize: `100% 100%, ${cell}px ${cell}px`,
          }}
        />
        {spec.chimney && (
          <MiniBox
            x={Math.round(RW * 0.7)}
            y={Math.round(RD * 0.18)}
            w={Math.max(6, Math.round(cell * 0.3))}
            d={Math.max(6, Math.round(cell * 0.3))}
            z={boxH}
            h={rh + Math.round(cell * 0.3)}
            color="#7f5a48"
            top="#3b2a22"
          />
        )}
      </div>
    );

  return (
    <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }}>
      {!topDownEdit &&
        (['S', 'N', 'W', 'E'] as FaceSide[]).map((side) => {
          const vertical = side === 'W' || side === 'E';
          const len = vertical ? depthPx : widthPx;
          return (
            <div
              key={side}
              style={{
                ...faceStyle(side, widthPx, depthPx, boxH, 0),
                background: `linear-gradient(${DOWNWARD[side]}, rgba(10,8,20,0.35) 0 3px, transparent 3px), ${shadeOverlay(UPWARD[side], FACE_DARKNESS[side] * 0.8)}, ${vertical ? wallV : wallH}`,
                backgroundSize: `100% 100%, 100% 100%, ${cell}px ${cell}px`,
                imageRendering: 'pixelated',
                overflow: 'hidden',
              }}
            >
              {facade(side, len)}
            </div>
          );
        })}
      {roof}
    </div>
  );
});

// ───────────────────────────────────────── characters ─────────────────────────────────────────

interface SpriteActor {
  key: string;
  x: number;
  y: number;
  z: number;
  frames: string[][][];
  flip: boolean;
  label?: string;
  tag?: string;
  isPlayer?: boolean;
}

const Billboard: React.FC<{
  x: number;
  y: number;
  z: number;
  cell: number;
  yaw: number;
  tilt: number;
  topDown: boolean;
  size: number;
  shadowW?: number;
  children: React.ReactNode;
}> = ({ x, y, z, cell, yaw, tilt, topDown, size, shadowW = 0.62, children }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: 0,
      height: 0,
      transformStyle: 'preserve-3d',
      transform: `translateZ(${z}px)`,
      pointerEvents: 'none',
    }}
  >
    {!topDown && (
      <div
        style={{
          position: 'absolute',
          left: (-cell * shadowW) / 2,
          top: -cell * 0.15,
          width: cell * shadowW,
          height: cell * 0.3,
          borderRadius: '50%',
          background: 'radial-gradient(closest-side, rgba(8,6,18,0.5), rgba(8,6,18,0))',
          transform: 'translateZ(0.5px)',
        }}
      />
    )}
    <div
      style={{
        position: 'absolute',
        left: -size / 2,
        top: topDown ? -size / 2 : -size,
        width: size,
        height: size,
        transformOrigin: topDown ? '50% 50%' : '50% 100%',
        transform: topDown ? undefined : `rotateZ(${-yaw}deg) rotateX(${-tilt}deg)`,
      }}
    >
      {children}
    </div>
  </div>
);

const CharactersLayer: React.FC<{
  scene: GameScene;
  characters: GameCharacter[];
  cell: number;
  elevUnit: number;
  elevs: number[];
  w: number;
  h: number;
  yaw: number;
  tilt: number;
  topDown: boolean;
  interactive: boolean;
  playerPos?: { x: number; y: number };
  startLabel: string;
}> = ({ scene, characters, cell, elevUnit, elevs, w, h, yaw, tilt, topDown, interactive, playerPos, startLabel }) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => (t + 1) % 1000), 200);
    return () => window.clearInterval(id);
  }, []);

  // Walking direction for the playtest hero (derived from position changes).
  const activeSpawn = playerPos || scene.playerSpawn;
  const lastPosRef = useRef(activeSpawn);
  const motionRef = useRef<{ anim: SpriteAnimKey; flip: boolean; until: number }>({
    anim: 'idle',
    flip: false,
    until: 0,
  });
  if (lastPosRef.current.x !== activeSpawn.x || lastPosRef.current.y !== activeSpawn.y) {
    const dx = activeSpawn.x - lastPosRef.current.x;
    const dy = activeSpawn.y - lastPosRef.current.y;
    motionRef.current = {
      anim: dx !== 0 ? 'walk_side' : dy < 0 ? 'walk_up' : 'walk_down',
      flip: dx < 0,
      until: performance.now() + 450,
    };
    lastPosRef.current = activeSpawn;
  }
  const moving = playerPos && performance.now() < motionRef.current.until;

  const elevAt = (x: number, y: number) =>
    (elevs[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))] || 0) * elevUnit;

  const actors: SpriteActor[] = [];
  for (const npc of scene.npcs) {
    const ch = characters.find((c) => c.id === npc.characterId);
    actors.push({
      key: npc.id,
      x: npc.x,
      y: npc.y,
      z: elevAt(npc.x, npc.y),
      frames: ch ? ensureCharacterAnimations(ch).idle : [],
      flip: false,
      label: npc.label,
    });
  }
  const hero = characters.find((c) => c.isPlayer) || characters[0];
  if (hero) {
    const anims = ensureCharacterAnimations(hero);
    const anim = moving ? motionRef.current.anim : 'idle';
    actors.push({
      key: '__player__',
      x: activeSpawn.x,
      y: activeSpawn.y,
      z: elevAt(activeSpawn.x, activeSpawn.y),
      frames: anims[anim]?.length ? anims[anim] : anims.idle,
      flip: Boolean(moving && motionRef.current.flip),
      isPlayer: true,
      tag: interactive ? startLabel : undefined,
    });
  }

  const size = Math.round(cell * 1.05);
  return (
    <>
      {actors.map((a, idx) => {
        const frame = a.frames.length ? a.frames[(tick + idx) % a.frames.length] : null;
        return (
          <Billboard
            key={a.key}
            x={(a.x + 0.5) * cell}
            y={(a.y + 0.5) * cell}
            z={a.z + 1}
            cell={cell}
            yaw={yaw}
            tilt={tilt}
            topDown={topDown}
            size={size}
            shadowW={0.55}
          >
            <div className="relative flex h-full w-full flex-col items-center justify-end">
              {frame ? (
                <div style={{ transform: a.flip ? 'scaleX(-1)' : undefined }}>
                  <PixelSpriteCanvas grid={frame} size={size} />
                </div>
              ) : (
                <span className="rounded-full bg-violet-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
                  {a.label || '★'}
                </span>
              )}
              {a.tag && (
                <span className="absolute -bottom-3 rounded bg-emerald-400 px-1.5 text-[8px] font-bold uppercase text-slate-950 shadow">
                  {a.tag}
                </span>
              )}
            </div>
          </Billboard>
        );
      })}
    </>
  );
};

// ───────────────────────────────────────── weather ─────────────────────────────────────────

const WEATHER_CSS = `
@keyframes m3d-fall {
  0% { transform: translate3d(0, 0, 0); opacity: 0; }
  8% { opacity: 0.9; }
  92% { opacity: 0.75; }
  100% { transform: translate3d(var(--drift), 200%, 0); opacity: 0; }
}
@keyframes m3d-spin { to { transform: rotate(360deg); } }`;

/**
 * Each particle lives in a full-height column positioned one stage-height above the view;
 * translating that column by 200% of its own height sweeps the particle across the whole stage.
 */
export const WeatherLayer = memo(function WeatherLayer({ kind }: { kind: 'snow' | 'petals' }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => {
        const r = (n: number) => (((Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1) + 1) % 1;
        return {
          left: r(1) * 100,
          size: kind === 'petals' ? 5 + r(2) * 4 : 2 + r(2) * 3,
          dur: 6 + r(3) * 7,
          delay: -r(4) * 13,
          drift: Math.round((r(5) - 0.5) * 140),
        };
      }),
    [kind],
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-30">
      <style>{WEATHER_CSS}</style>
      {flakes.map((f, i) => (
        <div
          key={i}
          style={
            {
              position: 'absolute',
              top: '-100%',
              height: '100%',
              left: `${f.left}%`,
              width: f.size,
              animation: `m3d-fall ${f.dur}s linear ${f.delay}s infinite`,
              '--drift': `${f.drift}px`,
            } as React.CSSProperties
          }
        >
          <span
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              width: f.size,
              height: kind === 'petals' ? f.size * 0.65 : f.size,
              borderRadius: kind === 'petals' ? '60% 0 60% 0' : 999,
              background: kind === 'petals' ? '#fda4af' : '#ffffff',
              boxShadow: kind === 'snow' ? '0 0 4px rgba(255,255,255,0.8)' : undefined,
              animation: kind === 'petals' ? `m3d-spin ${2 + (i % 3)}s linear infinite` : undefined,
            }}
          />
        </div>
      ))}
    </div>
  );
});


const isLinkable = (type: string) => {
  const b = MAP3D_OBJECT_CATALOG.find((c) => c.type === type)?.box3d;
  return Boolean(b && (b.isFence || b.isHedge));
};
const linkKey = (type: string, z: number, x: number, y: number) => `${type}@${z}:${x},${y}`;
function buildLinkIndex(list: Map3DObject[]): Set<string> {
  const set = new Set<string>();
  for (const o of list) {
    if ((o.footprintW || 1) === 1 && (o.footprintH || 1) === 1 && isLinkable(o.objectType)) {
      set.add(linkKey(o.objectType, o.zLevel, o.x, o.y));
    }
  }
  return set;
}
function linkMask(index: Set<string>, o: Map3DObject, fw: number, fh: number): number | undefined {
  if (fw !== 1 || fh !== 1 || !isLinkable(o.objectType)) return undefined;
  const has = (x: number, y: number) => index.has(linkKey(o.objectType, o.zLevel, x, y));
  return (has(o.x, o.y - 1) ? 1 : 0) | (has(o.x + 1, o.y) ? 2 : 0) | (has(o.x, o.y + 1) ? 4 : 0) | (has(o.x - 1, o.y) ? 8 : 0);
}

/** Buildings, volumetric models and sprite props. Shared by the editor viewport and the static export. */
export const ObjectsLayer: React.FC<{
  objects: Map3DObject[];
  w: number;
  h: number;
  cell: number;
  elevs: number[];
  elevUnit: number;
  stackUnit: number;
  topDownEdit: boolean;
  interactive: boolean;
  selectedSet: Set<string>;
  cameraYaw: number;
  tilt: number;
  /** Objects fences/hedges connect to (defaults to `objects`; the placement ghost passes the whole map). */
  connectTo?: Map3DObject[];
}> = ({ objects, w, h, cell, elevs, elevUnit, stackUnit, topDownEdit, interactive, selectedSet, cameraYaw, tilt, connectTo }) => {
  const linkIndex = useMemo(() => buildLinkIndex(connectTo || objects), [connectTo, objects]);
  return (
  <>
    {objects.map((obj: Map3DObject) => {
      const isSel = selectedSet.has(obj.id);
      const catMeta = MAP3D_OBJECT_CATALOG.find((c) => c.type === obj.objectType);
      const fw = obj.footprintW || catMeta?.footprintW || 1;
      const fh = obj.footprintH || catMeta?.footprintH || 1;
      const isHorizSwap = obj.rotationDeg === 90 || obj.rotationDeg === 270;
      const effW = (isHorizSwap ? fh : fw) * cell;
      const effH = (isHorizSwap ? fw : fh) * cell;
      const clampX = Math.min(w - 1, Math.max(0, Math.floor(obj.x)));
      const clampY = Math.min(h - 1, Math.max(0, Math.floor(obj.y)));
      const tileZ = (elevs[clampY * w + clampX] || 0) * elevUnit;
      const stackZ = obj.zLevel * stackUnit + tileZ;

      if (catMeta?.box3d) {
        const isStructure = !catMeta.box3d.isFence;
        return (
          <div
            key={obj.id}
            data-obj={obj.id}
            title={obj.label}
            style={{
              position: 'absolute',
              left: obj.x * cell,
              top: obj.y * cell,
              width: effW,
              height: effH,
              transformStyle: 'preserve-3d',
              transform: `translateZ(${stackZ}px)`,
              cursor: interactive ? 'grab' : 'default',
            }}
          >
            {!topDownEdit && isStructure && (
              <div
                style={{
                  position: 'absolute',
                  left: cell * 0.12,
                  top: cell * 0.18,
                  width: effW,
                  height: effH,
                  borderRadius: cell * 0.2,
                  background: 'rgba(8,6,18,0.32)',
                  boxShadow: `0 0 ${Math.round(cell * 0.35)}px ${Math.round(cell * 0.15)}px rgba(8,6,18,0.3)`,
                  transform: 'translateZ(0.5px)',
                }}
              />
            )}
            {isSel && (
              <div
                style={{
                  position: 'absolute',
                  inset: -3,
                  border: '2px solid #fde047',
                  borderRadius: 4,
                  boxShadow: '0 0 12px rgba(253,224,71,0.8)',
                  transform: 'translateZ(1px)',
                }}
              />
            )}
            <BuildingBox
              widthPx={effW}
              depthPx={effH}
              spec={catMeta.box3d}
              cell={cell}
              topDownEdit={topDownEdit}
              rotationDeg={obj.rotationDeg}
              conn={linkMask(linkIndex, obj, fw, fh)}
            />
          </div>
        );
      }

      const objScale = obj.scale ?? 1;

      // Volumetric low-poly model (furniture, palace pieces, props, trees…)
      if (obj.objectType !== 'custom' && hasModel(obj.objectType)) {
        const mw = fw * cell;
        const md = fh * cell;
        return (
          <div
            key={obj.id}
            data-obj={obj.id}
            title={`${obj.label} (Z:${obj.zLevel}, ${obj.rotationDeg}°)`}
            style={{
              position: 'absolute',
              left: obj.x * cell,
              top: obj.y * cell,
              width: effW,
              height: effH,
              transformStyle: 'preserve-3d',
              transform: `translateZ(${stackZ}px)`,
              cursor: interactive ? 'grab' : 'default',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: effW * 0.08 + cell * 0.06,
                top: effH * 0.08 + cell * 0.1,
                width: effW * 0.84,
                height: effH * 0.84,
                borderRadius: '45%',
                background: isSel
                  ? 'radial-gradient(closest-side, rgba(253,224,71,0.75), rgba(253,224,71,0))'
                  : 'radial-gradient(closest-side, rgba(8,6,18,0.55), rgba(8,6,18,0))',
                transform: 'translateZ(0.5px)',
                pointerEvents: 'none',
              }}
            />
            {isSel && (
              <div
                style={{
                  position: 'absolute',
                  inset: 1,
                  border: '2px dashed #fde047',
                  borderRadius: 6,
                  transform: 'translateZ(1px)',
                  pointerEvents: 'none',
                }}
              />
            )}
            <div
              style={{
                position: 'absolute',
                left: (effW - mw) / 2,
                top: (effH - md) / 2,
                width: mw,
                height: md,
                transformStyle: 'preserve-3d',
                transform: `rotateZ(${obj.rotationDeg}deg) scale3d(${objScale}, ${objScale}, ${objScale})`,
              }}
            >
              <Model3D type={obj.objectType} unit={cell} fw={fw} fh={fh} />
            </div>
            {topDownEdit && obj.zLevel > 0 && (
              <span className="absolute -top-1.5 -right-1.5 rounded bg-[#fde047] px-1 text-[8px] font-bold text-slate-950">
                Z{obj.zLevel}
              </span>
            )}
          </div>
        );
      }
      const spriteSize = Math.round(Math.max(effW, effH) * 0.95 * objScale);
      const isFlat =
        obj.objectType === 'carpet' || obj.objectType === 'flowerbed' || obj.objectType === 'bridge';
      const cx = obj.x * cell + effW / 2;
      const cy = obj.y * cell + effH / 2;

      if (isFlat || topDownEdit) {
        return (
          <div
            key={obj.id}
            data-obj={obj.id}
            title={`${obj.label} (Z:${obj.zLevel}, ${obj.rotationDeg}°)`}
            style={{
              position: 'absolute',
              left: cx - spriteSize / 2,
              top: cy - spriteSize / 2,
              width: spriteSize,
              height: spriteSize,
              transform: `translateZ(${stackZ + 2}px) rotateZ(${obj.rotationDeg}deg)`,
              cursor: interactive ? 'grab' : 'default',
              borderRadius: 8,
              outline: isSel ? '2px solid #fde047' : undefined,
              background: isSel ? 'rgba(0,0,0,0.3)' : undefined,
            }}
          >
            <Map3DObjectGraphic
              type={obj.objectType}
              customImageDataUrl={obj.customImageDataUrl}
              size={spriteSize}
              shadow={false}
            />
            {topDownEdit && obj.zLevel > 0 && (
              <span className="absolute -top-1.5 -right-1.5 rounded bg-[#fde047] px-1 text-[8px] font-bold text-slate-950">
                Z{obj.zLevel}
              </span>
            )}
          </div>
        );
      }

      return (
        <div
          key={obj.id}
          title={`${obj.label} (Z:${obj.zLevel}, ${obj.rotationDeg}°)`}
          style={{
            position: 'absolute',
            left: cx,
            top: cy,
            width: 0,
            height: 0,
            transformStyle: 'preserve-3d',
            transform: `translateZ(${stackZ}px)`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: -spriteSize * 0.34,
              top: -spriteSize * 0.13,
              width: spriteSize * 0.68,
              height: spriteSize * 0.26,
              borderRadius: '50%',
              background: isSel
                ? 'radial-gradient(closest-side, rgba(253,224,71,0.85), rgba(253,224,71,0))'
                : 'radial-gradient(closest-side, rgba(8,6,18,0.5), rgba(8,6,18,0))',
              transform: 'translateZ(0.5px)',
              pointerEvents: 'none',
            }}
          />
          <div
            data-obj={obj.id}
            style={{
              position: 'absolute',
              left: -spriteSize / 2,
              top: -spriteSize,
              width: spriteSize,
              height: spriteSize,
              transformOrigin: '50% 100%',
              transform: `rotateZ(${-cameraYaw}deg) rotateX(${-tilt}deg)`,
              cursor: interactive ? 'grab' : 'default',
              filter: isSel ? 'drop-shadow(0 0 4px #fde047)' : undefined,
            }}
          >
            <Map3DObjectGraphic
              type={obj.objectType}
              customImageDataUrl={obj.customImageDataUrl}
              size={spriteSize}
              shadow={false}
            />
          </div>
        </div>
      );
    })}
  </>
  );
};

// ───────────────────────────────────────── viewport ─────────────────────────────────────────

export const Map3DViewport: React.FC<Map3DViewportProps> = ({
  scene,
  characters,
  topDownEdit,
  cameraYaw,
  cameraTiltDeg = 42,
  cameraPan = NO_PAN,
  zoomPct = 100,
  cellPx = 42,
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
  const theme = useMemo(
    () => MAP3D_THEMES.find((th) => th.id === (scene.map3dTheme || 'town')) || MAP3D_THEMES[0],
    [scene.map3dTheme],
  );
  const w = scene.gridWidth || 14;
  const h = scene.gridHeight || 9;
  // Layout happens at a fixed cell size; zoom is a cheap CSS scale so it never re-lays out the map.
  const cell = Math.max(22, Math.round(cellPx));
  const zoom = zoomPct / 100;
  const tilt = topDownEdit ? 0 : cameraTiltDeg;
  const elevUnit = topDownEdit ? 0 : Math.round(cell * 0.42);
  const stackUnit = Math.round(cell * 0.48);
  const boardW = w * cell;
  const boardH = h * cell;

  const elevs = useMemo(() => {
    const te = scene.tileElevations;
    if (te && te.length === scene.tiles.length) return te;
    return scene.tiles.map((tl, i) => (typeof te?.[i] === 'number' ? te[i] : tl === 'wall' ? 2 : 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.tileElevations, scene.tileElevations ? scene.tileElevations.length === scene.tiles.length : scene.tiles]);
  const blocked = useMemo(
    () =>
      scene.tiles.map(
        (tl, i) => Boolean(scene.collisions?.[i]) || tl === 'wall' || tl === 'water' || (elevs[i] || 0) >= 2,
      ),
    [scene.tiles, scene.collisions, elevs],
  );

  const selectedSet = useMemo(
    () => new Set<string>([...(selectedObjectIds || []), ...(selectedObjectId ? [selectedObjectId] : [])]),
    [selectedObjectIds, selectedObjectId],
  );

  // Latest props for native/rAF handlers.
  const live = useRef({ onCellMouseEnter, onMoveObject, onCameraChange, zoomPct, w });
  live.current = { onCellMouseEnter, onMoveObject, onCameraChange, zoomPct, w };

  const stageRef = useRef<HTMLDivElement | null>(null);
  const camDragRef = useRef<{
    mode: 'orbit' | 'pan';
    startX: number;
    startY: number;
    origYaw: number;
    origTilt: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const draggingObjIdRef = useRef<string | null>(null);
  const lastCellRef = useRef<number>(-1);
  const rafRef = useRef<number | null>(null);
  const pendingMoveRef = useRef<{ x: number; y: number } | null>(null);

  const cellFromPoint = (clientX: number, clientY: number): number | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      const di = (el as HTMLElement).dataset?.i;
      if (di !== undefined && stage.contains(el)) return Number(di);
    }
    return null;
  };

  // Wheel zoom needs a non-passive listener to be able to preventDefault page scrolling.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      const cb = live.current.onCameraChange;
      if (!cb) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      cb({ zoom: Math.max(40, Math.min(220, live.current.zoomPct + delta)) });
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [interactive]);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  const flushMove = () => {
    rafRef.current = null;
    const p = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (!p) return;
    const drag = camDragRef.current;
    const L = live.current;
    if (drag && L.onCameraChange) {
      const dx = p.x - drag.startX;
      const dy = p.y - drag.startY;
      if (drag.mode === 'orbit') {
        L.onCameraChange({
          yaw: (drag.origYaw + Math.round(dx * 0.45) + 3600) % 360,
          tilt: Math.max(0, Math.min(62, drag.origTilt - Math.round(dy * 0.3))),
        });
      } else {
        L.onCameraChange({ panX: drag.origPanX + dx, panY: drag.origPanY + dy });
      }
      return;
    }
    const idx = cellFromPoint(p.x, p.y);
    if (idx === null || idx === lastCellRef.current) return;
    lastCellRef.current = idx;
    const cx = idx % L.w;
    const cy = Math.floor(idx / L.w);
    L.onCellMouseEnter?.(cx, cy);
    if (draggingObjIdRef.current) L.onMoveObject?.(draggingObjIdRef.current, cx, cy);
  };

  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      if (!onCameraChange) return;
      e.preventDefault();
      camDragRef.current = {
        mode: e.button === 2 ? 'orbit' : 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origYaw: cameraYaw,
        origTilt: cameraTiltDeg,
        origPanX: cameraPan.x,
        origPanY: cameraPan.y,
      };
      return;
    }
    if (e.button !== 0) return;
    const objEl = (e.target as HTMLElement).closest('[data-obj]') as HTMLElement | null;
    if (objEl && objEl.dataset.obj && !objEl.dataset.obj.startsWith('__ghost')) {
      const multiToggle = e.ctrlKey || e.metaKey;
      onSelectObject?.(objEl.dataset.obj, multiToggle);
      if (!multiToggle) draggingObjIdRef.current = objEl.dataset.obj;
      lastCellRef.current = cellFromPoint(e.clientX, e.clientY) ?? -1;
      return;
    }
    const idx = cellFromPoint(e.clientX, e.clientY);
    if (idx === null) return;
    lastCellRef.current = idx;
    onCellMouseDown?.(idx % w, Math.floor(idx / w), e);
  };

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    pendingMoveRef.current = { x: e.clientX, y: e.clientY };
    if (rafRef.current === null) rafRef.current = requestAnimationFrame(flushMove);
  };

  const handleStageMouseUp = (e?: React.MouseEvent<HTMLDivElement>) => {
    const drag = camDragRef.current;
    if (e && e.button === 2 && drag && drag.mode === 'orbit' && Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) < 5) {
      onRightClick?.();
    } else if (e && e.button === 2 && !drag) {
      onRightClick?.();
    }
    camDragRef.current = null;
    draggingObjIdRef.current = null;
    onMouseUpStage?.();
  };

  // Follow the player during playtest so big maps stay playable.
  const follow = !interactive && Boolean(playerPos);
  const followTarget = playerPos || scene.playerSpawn;
  const fx = follow ? boardW / 2 - (followTarget.x + 0.5) * cell : 0;
  const fy = follow ? boardH / 2 - (followTarget.y + 0.5) * cell : 0;

  const boardTransform = topDownEdit
    ? `translate(${cameraPan.x}px, ${cameraPan.y}px) scale(${zoom}) rotateZ(${cameraYaw}deg) translate(${fx}px, ${fy}px)`
    : `translate(${cameraPan.x}px, ${cameraPan.y}px) scale(${zoom}) rotateX(${tilt}deg) rotateZ(${cameraYaw}deg) translate(${fx}px, ${fy}px)`;

  const rectZ = (x1: number, y1: number, x2: number, y2: number) => {
    let m = 0;
    for (let yy = Math.max(0, Math.min(y1, y2)); yy <= Math.min(h - 1, Math.max(y1, y2)); yy++) {
      for (let xx = Math.max(0, Math.min(x1, x2)); xx <= Math.min(w - 1, Math.max(x1, x2)); xx++) {
        m = Math.max(m, elevs[yy * w + xx] || 0);
      }
    }
    return m * elevUnit + 2;
  };

  const overlayRect = (
    r: { x1: number; y1: number; x2: number; y2: number },
    style: React.CSSProperties,
    key: string,
  ) => (
    <div
      key={key}
      style={{
        position: 'absolute',
        left: Math.min(r.x1, r.x2) * cell,
        top: Math.min(r.y1, r.y2) * cell,
        width: (Math.abs(r.x2 - r.x1) + 1) * cell,
        height: (Math.abs(r.y2 - r.y1) + 1) * cell,
        transform: `translateZ(${rectZ(r.x1, r.y1, r.x2, r.y2)}px)`,
        pointerEvents: 'none',
        ...style,
      }}
    />
  );

  const objects = scene.objects3d || [];
  const ghostLinks = useMemo(
    () => (ghostObjects && ghostObjects.length ? [...objects, ...ghostObjects] : objects),
    [ghostObjects, objects],
  );

  return (
    <div
      ref={stageRef}
      tabIndex={interactive ? 0 : -1}
      onContextMenu={(e) => {
        if (interactive) e.preventDefault();
      }}
      onMouseDown={handleStageMouseDown}
      onMouseMove={handleStageMouseMove}
      onMouseUp={handleStageMouseUp}
      onMouseLeave={() => {
        handleStageMouseUp();
        lastCellRef.current = -1;
        onHoverClear?.();
      }}
      className="relative flex items-center justify-center overflow-hidden w-full h-full p-6 select-none focus:outline-none"
      style={{
        perspective: topDownEdit ? 'none' : '1400px',
        background: `radial-gradient(ellipse at 50% 35%, ${theme.skyTop} 0%, ${theme.skyBottom} 75%)`,
        cursor: interactive ? 'crosshair' : 'default',
      }}
    >
      <div
        className="relative shrink-0"
        style={{
          width: boardW,
          height: boardH,
          transformStyle: 'preserve-3d',
          transform: boardTransform,
          transition: follow ? 'transform 0.22s ease-out' : undefined,
        }}
      >
        {!topDownEdit && (
          <BoardSkirt boardW={boardW} boardH={boardH} depth={Math.round(cell * 0.7)} theme={theme} cell={cell} />
        )}
        <FloorCanvas
          w={w}
          h={h}
          tiles={scene.tiles}
          elevs={elevs}
          theme={theme}
          showGrid={interactive && showGrid}
          boardW={boardW}
          boardH={boardH}
        />
        {interactive && <HitGrid w={w} h={h} cell={cell} />}
        {interactive && showCollisions && (
          <CollisionCanvas w={w} h={h} blocked={blocked} elevs={elevs} boardW={boardW} boardH={boardH} />
        )}
        <TerrainBlocks
          w={w}
          h={h}
          elevs={elevs}
          theme={theme}
          cell={cell}
          elevUnit={elevUnit}
          topDownEdit={topDownEdit}
          blocked={interactive ? blocked : null}
          showCollisions={interactive && showCollisions}
        />

        {interactive &&
          showTriggers &&
          (scene.triggers || []).map((tr) => (
            <div
              key={tr.id}
              className="pointer-events-none absolute flex items-center justify-center bg-fuchsia-500/30 border border-fuchsia-400/80"
              style={{
                left: tr.x * cell,
                top: tr.y * cell,
                width: cell,
                height: cell,
                transform: `translateZ(${(elevs[tr.y * w + tr.x] || 0) * elevUnit + 3}px)`,
              }}
            >
              <span className="truncate px-0.5 text-[7px] font-bold text-white drop-shadow">⚡{tr.label}</span>
            </div>
          ))}

        {interactive &&
          dragBox &&
          overlayRect(dragBox, { border: '2px solid #fde047', background: 'rgba(253, 224, 71, 0.18)' }, 'drag')}
        {interactive &&
          selectionBox &&
          overlayRect(selectionBox, { border: '2px dashed #38bdf8', background: 'rgba(56, 189, 248, 0.16)' }, 'sel')}
        {interactive &&
          !dragBox &&
          hoverCell &&
          previewFootprint &&
          overlayRect(
            {
              x1: hoverCell.x,
              y1: hoverCell.y,
              x2: hoverCell.x + previewFootprint.w - 1,
              y2: hoverCell.y + previewFootprint.h - 1,
            },
            { border: '2px dashed #fde047', background: 'rgba(253, 224, 71, 0.14)' },
            'hover',
          )}

        {interactive && ghostObjects && ghostObjects.length > 0 && (
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', transformStyle: 'preserve-3d' }}>
            <ObjectsLayer
              objects={ghostObjects}
              connectTo={ghostLinks}
              w={w}
              h={h}
              cell={cell}
              elevs={elevs}
              elevUnit={elevUnit}
              stackUnit={stackUnit}
              topDownEdit={topDownEdit}
              interactive={false}
              selectedSet={EMPTY_SET}
              cameraYaw={cameraYaw}
              tilt={tilt}
            />
          </div>
        )}

        {/* 3D objects: extruded buildings & billboarded props */}
        <ObjectsLayer
          objects={objects}
          w={w}
          h={h}
          cell={cell}
          elevs={elevs}
          elevUnit={elevUnit}
          stackUnit={stackUnit}
          topDownEdit={topDownEdit}
          interactive={interactive}
          selectedSet={selectedSet}
          cameraYaw={cameraYaw}
          tilt={tilt}
        />

        <CharactersLayer
          scene={scene}
          characters={characters}
          cell={cell}
          elevUnit={elevUnit}
          elevs={elevs}
          w={w}
          h={h}
          yaw={cameraYaw}
          tilt={tilt}
          topDown={topDownEdit}
          interactive={interactive}
          playerPos={playerPos}
          startLabel={startLabel}
        />
      </div>

      {/* Atmosphere: theme glow + vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background: `radial-gradient(ellipse at 25% 10%, ${theme.ambientGlow}, transparent 55%), radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.5) 100%)`,
        }}
      />

      {scene.map3dDof && !topDownEdit && (
        <>
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-16 z-20"
            style={{
              background: 'linear-gradient(180deg, rgba(255,255,255,0.05), transparent)',
              backdropFilter: 'blur(2px)',
              maskImage: 'linear-gradient(180deg, #000, transparent)',
            }}
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 z-20"
            style={{
              background: 'linear-gradient(0deg, rgba(6,9,17,0.35), transparent)',
              backdropFilter: 'blur(2px)',
              maskImage: 'linear-gradient(0deg, #000, transparent)',
            }}
          />
        </>
      )}

      {scene.map3dWeather && scene.map3dWeather !== 'none' && <WeatherLayer kind={scene.map3dWeather} />}

      {interactive && hintText && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 z-40 rounded-lg border border-white/10 bg-black/65 px-2.5 py-1 text-[10px] text-slate-300 backdrop-blur-xs">
          {hintText}
        </div>
      )}
    </div>
  );
};
