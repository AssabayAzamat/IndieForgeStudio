/**
 * Volumetric low-poly models for 2.5D map objects, built from CSS 3D primitives.
 *
 * Every model is described in "cell units" (1 = one tile wide) inside its footprint, with Z up.
 * Primitives:
 *   box    – cuboid (top + 4 walls), crisp outlined edges, faces shaded by a single sun (NW, high)
 *   cyl    – 10-sided prism (columns, barrels, trunks, basins)
 *   cross  – two crossed vertical planes (flames, water jets, glows): reads from every camera angle
 *   plane  – flat horizontal decal (rugs, rune circles, water surfaces)
 */
import React, { memo } from 'react';
import type { Map3DObjectType } from '../types/game';
import { shadeHex } from '../utils/pixelSpriteEngine';

type Box = {
  k: 'box';
  x: number;
  y: number;
  w: number;
  d: number;
  z: number;
  h: number;
  c: string;
  /** extra CSS background layer for the top face */
  top?: string;
  /** extra CSS background layer for the south (front) face */
  front?: string;
  /** extra CSS background layer for all side faces */
  sides?: string;
  /** emissive: no shading, soft glow */
  glow?: boolean;
  round?: number;
};
type Cyl = {
  k: 'cyl';
  cx: number;
  cy: number;
  r: number;
  z: number;
  h: number;
  c: string;
  top?: string;
  n?: number;
  glow?: boolean;
};
type Cross = { k: 'cross'; cx: number; cy: number; z: number; w: number; h: number; bg: string };
type Plane = { k: 'plane'; x: number; y: number; w: number; d: number; z: number; bg: string; round?: string };
export type Prim = Box | Cyl | Cross | Plane;

// ── shading: sun from the north-west, high in the sky ──
const SIDE_SHADE = { top: 0.14, S: -0.12, N: 0.06, W: 0.08, E: -0.22 } as const;
const EDGE = 'inset 0 0 0 1px rgba(16,12,30,0.5)';

function sh(c: string, amt: number) {
  return c.startsWith('#') ? shadeHex(c, amt) : c;
}

// ───────────────────────────── primitive renderers ─────────────────────────────

const BoxView: React.FC<{ p: Box; u: number }> = ({ p, u }) => {
  const W = p.w * u;
  const D = p.d * u;
  const H = Math.max(1, p.h * u);
  const face = (side: 'S' | 'N' | 'W' | 'E'): React.CSSProperties => {
    const base: React.CSSProperties = { position: 'absolute', boxShadow: p.glow ? undefined : EDGE };
    if (side === 'S') return { ...base, left: 0, bottom: 0, width: W, height: H, transformOrigin: 'bottom center', transform: 'rotateX(-90deg)' };
    if (side === 'N') return { ...base, left: 0, top: 0, width: W, height: H, transformOrigin: 'top center', transform: 'rotateX(90deg)' };
    if (side === 'W') return { ...base, left: 0, top: 0, width: H, height: D, transformOrigin: 'left center', transform: 'rotateY(-90deg)' };
    return { ...base, right: 0, top: 0, width: H, height: D, transformOrigin: 'right center', transform: 'rotateY(90deg)' };
  };
  const col = (amt: number) => (p.glow ? p.c : sh(p.c, amt));
  const layer = (extra: string | undefined, c: string) => (extra ? `${extra}, ${c}` : c);
  return (
    <div
      style={{
        position: 'absolute',
        left: p.x * u,
        top: p.y * u,
        width: W,
        height: D,
        transformStyle: 'preserve-3d',
        transform: `translateZ(${p.z * u}px)`,
      }}
    >
      {(['S', 'N', 'W', 'E'] as const).map((s) => (
        <div
          key={s}
          style={{
            ...face(s),
            background: layer(s === 'S' && p.front ? p.front : p.sides, col(SIDE_SHADE[s])),
          }}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translateZ(${H}px)`,
          background: layer(p.top, col(SIDE_SHADE.top)),
          boxShadow: p.glow ? `0 0 ${u * 0.4}px ${p.c}` : `${EDGE}, inset 1px 1px 0 rgba(255,255,255,0.22)`,
          borderRadius: p.round ? p.round * u : undefined,
        }}
      />
    </div>
  );
};

const CylView: React.FC<{ p: Cyl; u: number }> = ({ p, u }) => {
  const n = p.n || 10;
  const r = p.r * u;
  const H = Math.max(1, p.h * u);
  const s = 2 * r * Math.tan(Math.PI / n) + 0.6; // +0.6px closes hairline seams
  const R = r / Math.cos(Math.PI / n);
  return (
    <div
      style={{
        position: 'absolute',
        left: p.cx * u,
        top: p.cy * u,
        width: 0,
        height: 0,
        transformStyle: 'preserve-3d',
        transform: `translateZ(${p.z * u}px)`,
      }}
    >
      {Array.from({ length: n }, (_, i) => {
        const th = (i * 360) / n;
        const rad = (th * Math.PI) / 180;
        // outward normal = (-sin, cos); sun from NW → dot with (-1,-1)/√2
        const dot = (Math.sin(rad) - Math.cos(rad)) / Math.SQRT2;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: -s / 2,
              top: -H,
              width: s,
              height: H,
              transformOrigin: '50% 100%',
              transform: `rotateZ(${th}deg) translateY(${r}px) rotateX(-90deg)`,
              background: p.glow ? p.c : sh(p.c, dot * 0.2 - 0.04),
            }}
          />
        );
      })}
      <div
        style={{
          position: 'absolute',
          left: -R,
          top: -R,
          width: R * 2,
          height: R * 2,
          borderRadius: '50%',
          transform: `translateZ(${H}px)`,
          background: p.top ? `${p.top}, ${sh(p.c, 0.14)}` : sh(p.c, 0.14),
          boxShadow: p.glow ? `0 0 ${u * 0.5}px ${p.c}` : 'inset 0 0 0 1px rgba(16,12,30,0.45), inset 2px 2px 0 rgba(255,255,255,0.18)',
        }}
      />
    </div>
  );
};

const CrossView: React.FC<{ p: Cross; u: number }> = ({ p, u }) => {
  const W = p.w * u;
  const H = p.h * u;
  return (
    <div
      style={{
        position: 'absolute',
        left: p.cx * u,
        top: p.cy * u,
        width: 0,
        height: 0,
        transformStyle: 'preserve-3d',
        transform: `translateZ(${p.z * u}px)`,
        pointerEvents: 'none',
      }}
    >
      {[0, 90].map((a) => (
        <div
          key={a}
          style={{
            position: 'absolute',
            left: -W / 2,
            top: -H,
            width: W,
            height: H,
            transformOrigin: '50% 100%',
            transform: `rotateZ(${a}deg) rotateX(-90deg)`,
            background: p.bg,
          }}
        />
      ))}
    </div>
  );
};

const PlaneView: React.FC<{ p: Plane; u: number }> = ({ p, u }) => (
  <div
    style={{
      position: 'absolute',
      left: p.x * u,
      top: p.y * u,
      width: p.w * u,
      height: p.d * u,
      transform: `translateZ(${p.z * u + 0.5}px)`,
      background: p.bg,
      borderRadius: p.round,
    }}
  />
);

// ───────────────────────────── palette & helpers ─────────────────────────────

const WOOD = '#9a5a2c';
const WOOD_DARK = '#6b3a1c';
const WOOD_LIGHT = '#c47a3e';
const STONE = '#8d97ab';
const STONE_DARK = '#5f6a80';
const MARBLE = '#e7e2d8';
const GOLD = '#e8b030';
const IRON = '#4b5563';
const WATER_TOP =
  'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.55) 0 6%, transparent 7%), radial-gradient(circle at 60% 65%, rgba(255,255,255,0.35) 0 4%, transparent 5%), radial-gradient(circle, #59c8f5 0%, #1f8fd1 70%)';
const FLAME =
  'radial-gradient(ellipse 50% 60% at 50% 72%, #fff7c2 0%, #fde047 25%, #f97316 55%, rgba(234,88,12,0) 75%)';
const GLOW = (c: string) => `radial-gradient(circle, ${c} 0%, rgba(0,0,0,0) 70%)`;

const legs = (x: number, y: number, w: number, d: number, h: number, t: number, c: string): Box[] => [
  { k: 'box', x, y, w: t, d: t, z: 0, h, c },
  { k: 'box', x: x + w - t, y, w: t, d: t, z: 0, h, c },
  { k: 'box', x, y: y + d - t, w: t, d: t, z: 0, h, c },
  { k: 'box', x: x + w - t, y: y + d - t, w: t, d: t, z: 0, h, c },
];

const BOOKS =
  'repeating-linear-gradient(90deg, #b91c1c 0 6%, #1d4ed8 6% 11%, #15803d 11% 17%, #ca8a04 17% 21%, #7e22ce 21% 27%, #0f766e 27% 31%)';

/** Models in cell units for an unrotated footprint of (fw × fh). */
export const MODELS: Partial<Record<Map3DObjectType, Prim[]>> = {
  crate: [
    {
      k: 'box', x: 0.14, y: 0.14, w: 0.72, d: 0.72, z: 0, h: 0.66, c: '#b8732f',
      sides:
        'linear-gradient(45deg, transparent 44%, rgba(80,40,10,0.65) 44% 56%, transparent 56%), linear-gradient(90deg, rgba(80,40,10,0.7) 0 10%, transparent 10% 90%, rgba(80,40,10,0.7) 90%), linear-gradient(rgba(80,40,10,0.7) 0 10%, transparent 10% 90%, rgba(80,40,10,0.7) 90%)',
      top: 'repeating-linear-gradient(90deg, transparent 0 23%, rgba(80,40,10,0.45) 23% 25%)',
    },
  ],
  barrel: [
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.3, z: 0, h: 0.72, c: '#8a4b22', top: 'radial-gradient(circle, transparent 55%, rgba(60,30,10,0.6) 56% 62%, transparent 63%)' },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.315, z: 0.12, h: 0.06, c: IRON },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.315, z: 0.54, h: 0.06, c: IRON },
  ],
  chest: [
    { k: 'box', x: 0.12, y: 0.26, w: 0.76, d: 0.48, z: 0, h: 0.34, c: '#9a4f1c' },
    { k: 'box', x: 0.1, y: 0.24, w: 0.8, d: 0.52, z: 0.34, h: 0.16, c: '#b8652a', round: 0.05 },
    { k: 'box', x: 0.2, y: 0.23, w: 0.08, d: 0.54, z: 0, h: 0.51, c: GOLD },
    { k: 'box', x: 0.72, y: 0.23, w: 0.08, d: 0.54, z: 0, h: 0.51, c: GOLD },
    { k: 'box', x: 0.44, y: 0.2, w: 0.12, d: 0.06, z: 0.26, h: 0.14, c: '#fde047' },
  ],
  table: [
    { k: 'box', x: 0.05, y: 0.12, w: 0.9, d: 0.76, z: 0.42, h: 0.08, c: WOOD_LIGHT, top: 'repeating-linear-gradient(90deg, transparent 0 18%, rgba(90,45,15,0.25) 18% 19%)' },
    ...legs(0.1, 0.17, 0.8, 0.66, 0.42, 0.08, WOOD_DARK),
  ],
  bench: [
    { k: 'box', x: 0.05, y: 0.36, w: 0.9, d: 0.34, z: 0.26, h: 0.07, c: WOOD_LIGHT, top: 'repeating-linear-gradient(transparent 0 30%, rgba(80,40,10,0.45) 30% 36%)' },
    { k: 'box', x: 0.05, y: 0.3, w: 0.9, d: 0.06, z: 0.36, h: 0.3, c: WOOD, sides: 'repeating-linear-gradient(transparent 0 30%, rgba(80,40,10,0.5) 30% 38%)' },
    { k: 'box', x: 0.1, y: 0.36, w: 0.07, d: 0.34, z: 0, h: 0.26, c: '#374151' },
    { k: 'box', x: 0.83, y: 0.36, w: 0.07, d: 0.34, z: 0, h: 0.26, c: '#374151' },
  ],
  sofa: [
    { k: 'box', x: 0.06, y: 0.3, w: 0.88, d: 0.5, z: 0.08, h: 0.22, c: '#c2410c', round: 0.06 },
    { k: 'box', x: 0.06, y: 0.2, w: 0.88, d: 0.14, z: 0.08, h: 0.48, c: '#9a3412', round: 0.05 },
    { k: 'box', x: 0.02, y: 0.24, w: 0.12, d: 0.56, z: 0.08, h: 0.34, c: '#9a3412', round: 0.05 },
    { k: 'box', x: 0.86, y: 0.24, w: 0.12, d: 0.56, z: 0.08, h: 0.34, c: '#9a3412', round: 0.05 },
    { k: 'box', x: 0.16, y: 0.36, w: 0.33, d: 0.4, z: 0.3, h: 0.06, c: '#ea580c', round: 0.05 },
    { k: 'box', x: 0.51, y: 0.36, w: 0.33, d: 0.4, z: 0.3, h: 0.06, c: '#ea580c', round: 0.05 },
    ...legs(0.08, 0.24, 0.84, 0.54, 0.08, 0.06, '#451a03'),
  ],
  bed: [
    { k: 'box', x: 0.1, y: 0.04, w: 0.8, d: 0.92, z: 0, h: 0.2, c: WOOD },
    { k: 'box', x: 0.12, y: 0.08, w: 0.76, d: 0.86, z: 0.2, h: 0.1, c: '#f1f5f9' },
    { k: 'box', x: 0.11, y: 0.38, w: 0.78, d: 0.58, z: 0.22, h: 0.1, c: '#4f46e5', top: 'linear-gradient(rgba(255,255,255,0.35) 0 12%, transparent 12%)' },
    { k: 'box', x: 0.18, y: 0.12, w: 0.28, d: 0.18, z: 0.3, h: 0.07, c: '#ffffff', round: 0.05 },
    { k: 'box', x: 0.54, y: 0.12, w: 0.28, d: 0.18, z: 0.3, h: 0.07, c: '#ffffff', round: 0.05 },
    { k: 'box', x: 0.08, y: 0.0, w: 0.84, d: 0.08, z: 0, h: 0.62, c: WOOD_DARK, front: 'radial-gradient(ellipse at 50% 30%, rgba(232,176,48,0.6) 0 18%, transparent 20%)' },
  ],
  bookshelf: [
    {
      k: 'box', x: 0.06, y: 0.28, w: 0.88, d: 0.42, z: 0, h: 1.35, c: WOOD_DARK,
      front:
        `linear-gradient(transparent 0 6%, #3b1d0c 6% 8%, transparent 8% 37%, #3b1d0c 37% 40%, transparent 40% 68%, #3b1d0c 68% 71%, transparent 71% 95%, #3b1d0c 95%), linear-gradient(90deg, #3b1d0c 0 6%, transparent 6% 94%, #3b1d0c 94%), linear-gradient(transparent 0 9%, rgba(0,0,0,0) 9%), ${BOOKS}`,
    },
  ],
  cabinet: [
    {
      k: 'box', x: 0.08, y: 0.24, w: 0.84, d: 0.5, z: 0.04, h: 1.1, c: '#6b4428',
      front:
        'radial-gradient(circle at 44% 52%, #fbbf24 0 2.5%, transparent 3%), radial-gradient(circle at 56% 52%, #fbbf24 0 2.5%, transparent 3%), linear-gradient(90deg, transparent 0 49%, rgba(30,15,5,0.7) 49% 51%, transparent 51%), linear-gradient(90deg, transparent 0 8%, rgba(255,255,255,0.08) 8% 44%, transparent 44% 56%, rgba(255,255,255,0.08) 56% 92%, transparent 92%)',
    },
    { k: 'box', x: 0.05, y: 0.21, w: 0.9, d: 0.56, z: 1.14, h: 0.06, c: '#7c5230' },
    ...legs(0.1, 0.26, 0.8, 0.46, 0.04, 0.07, '#2d1a0d'),
  ],
  clock: [
    { k: 'box', x: 0.28, y: 0.34, w: 0.44, d: 0.32, z: 0, h: 1.55, c: '#7a3f17', front: 'radial-gradient(circle at 50% 18%, #fef3c7 0 13%, #b45309 13% 16%, transparent 16%), linear-gradient(transparent 0 40%, rgba(20,10,4,0.75) 40% 86%, transparent 86%), radial-gradient(circle at 50% 74%, #fbbf24 0 8%, transparent 9%)' },
    { k: 'box', x: 0.24, y: 0.3, w: 0.52, d: 0.4, z: 1.55, h: 0.1, c: '#5c2c0c' },
  ],
  mirror: [
    { k: 'box', x: 0.2, y: 0.44, w: 0.6, d: 0.12, z: 0, h: 0.1, c: GOLD },
    { k: 'box', x: 0.24, y: 0.46, w: 0.52, d: 0.08, z: 0.1, h: 1.1, c: GOLD, front: 'linear-gradient(135deg, transparent 0 30%, rgba(255,255,255,0.7) 30% 36%, transparent 36% 46%, rgba(255,255,255,0.5) 46% 49%, transparent 49%), radial-gradient(ellipse 42% 46% at 50% 50%, #bfe3fb 0%, #7cb7e8 92%, transparent 94%)' },
  ],
  desk_lamp: [
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.18, z: 0, h: 0.06, c: '#64748b' },
    { k: 'box', x: 0.47, y: 0.47, w: 0.06, d: 0.06, z: 0.06, h: 0.46, c: '#cbd5e1' },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.22, z: 0.48, h: 0.24, c: '#fde68a', glow: true, n: 8 },
    { k: 'cross', cx: 0.5, cy: 0.5, z: 0.35, w: 0.7, h: 0.55, bg: GLOW('rgba(253,224,71,0.18)') },
  ],
  plushie: [
    { k: 'box', x: 0.3, y: 0.34, w: 0.4, d: 0.32, z: 0, h: 0.34, c: '#a855f7', round: 0.12 },
    { k: 'box', x: 0.27, y: 0.3, w: 0.46, d: 0.4, z: 0.34, h: 0.36, c: '#c084fc', round: 0.14, front: 'radial-gradient(circle at 34% 42%, #1a1626 0 6%, transparent 7%), radial-gradient(circle at 66% 42%, #1a1626 0 6%, transparent 7%), radial-gradient(ellipse 14% 9% at 50% 62%, #f472b6 0 90%, transparent 100%)' },
    { k: 'box', x: 0.27, y: 0.42, w: 0.12, d: 0.12, z: 0.7, h: 0.12, c: '#a855f7', round: 0.06 },
    { k: 'box', x: 0.61, y: 0.42, w: 0.12, d: 0.12, z: 0.7, h: 0.12, c: '#a855f7', round: 0.06 },
  ],
  fireplace: [
    {
      k: 'box', x: 0.04, y: 0.36, w: 0.92, d: 0.5, z: 0, h: 1.0, c: '#78716c',
      sides: 'repeating-linear-gradient(transparent 0 23%, rgba(40,35,30,0.55) 23% 25%), repeating-linear-gradient(90deg, transparent 0 31%, rgba(40,35,30,0.4) 31% 33%)',
      front:
        'radial-gradient(ellipse 34% 44% at 50% 100%, #fde047 0%, #f97316 35%, #1c1410 62%, #1c1410 74%, transparent 75%), repeating-linear-gradient(transparent 0 23%, rgba(40,35,30,0.55) 23% 25%)',
    },
    { k: 'box', x: 0.0, y: 0.3, w: 1.0, d: 0.6, z: 1.0, h: 0.08, c: '#a8a29e' },
    { k: 'cross', cx: 0.5, cy: 0.42, z: 0, w: 0.5, h: 0.4, bg: FLAME },
  ],
  pillar: [
    { k: 'box', x: 0.12, y: 0.12, w: 0.76, d: 0.76, z: 0, h: 0.14, c: MARBLE },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.25, z: 0.14, h: 1.5, c: MARBLE, n: 12 },
    { k: 'box', x: 0.1, y: 0.1, w: 0.8, d: 0.8, z: 1.64, h: 0.16, c: MARBLE, sides: 'linear-gradient(rgba(232,176,48,0.8) 0 18%, transparent 18%)' },
  ],
  statue: [
    { k: 'box', x: 0.1, y: 0.1, w: 0.8, d: 0.8, z: 0, h: 0.1, c: '#3f4656' },
    { k: 'box', x: 0.14, y: 0.14, w: 0.72, d: 0.72, z: 0.1, h: 0.24, c: STONE_DARK, sides: 'linear-gradient(rgba(232,176,48,0.85) 0 12%, transparent 12%)' },
    { k: 'box', x: 0.34, y: 0.42, w: 0.13, d: 0.16, z: 0.34, h: 0.4, c: '#c9d1de' },
    { k: 'box', x: 0.53, y: 0.42, w: 0.13, d: 0.16, z: 0.34, h: 0.4, c: '#c9d1de' },
    { k: 'box', x: 0.28, y: 0.37, w: 0.44, d: 0.26, z: 0.74, h: 0.44, c: '#dde3ec', front: 'linear-gradient(90deg, transparent 0 46%, rgba(70,80,100,0.45) 46% 54%, transparent 54%), linear-gradient(transparent 0 70%, rgba(70,80,100,0.35) 70% 76%, transparent 76%)' },
    { k: 'box', x: 0.17, y: 0.41, w: 0.11, d: 0.16, z: 0.8, h: 0.36, c: '#c9d1de' },
    { k: 'box', x: 0.72, y: 0.41, w: 0.11, d: 0.16, z: 0.8, h: 0.36, c: '#c9d1de' },
    { k: 'box', x: 0.37, y: 0.39, w: 0.26, d: 0.22, z: 1.18, h: 0.26, c: '#eef1f6', front: 'linear-gradient(transparent 0 40%, #334155 40% 52%, transparent 52%)' },
    { k: 'box', x: 0.43, y: 0.44, w: 0.14, d: 0.12, z: 1.44, h: 0.09, c: '#b91c1c' },
    { k: 'box', x: 0.82, y: 0.45, w: 0.05, d: 0.05, z: 0.5, h: 0.98, c: '#f8fafc' },
    { k: 'box', x: 0.76, y: 0.43, w: 0.17, d: 0.09, z: 0.88, h: 0.05, c: GOLD },
    { k: 'box', x: 0.07, y: 0.32, w: 0.07, d: 0.36, z: 0.74, h: 0.46, c: '#1e3a8a', sides: 'radial-gradient(circle, #e8b030 0 22%, transparent 24%)' },
  ],
  throne: [
    { k: 'box', x: 0.1, y: 0.12, w: 0.8, d: 0.78, z: 0, h: 0.1, c: '#7f1d1d' },
    { k: 'box', x: 0.18, y: 0.34, w: 0.64, d: 0.48, z: 0.1, h: 0.3, c: '#991b1b', top: 'linear-gradient(rgba(255,255,255,0.15) 0 20%, transparent 20%)' },
    { k: 'box', x: 0.18, y: 0.2, w: 0.64, d: 0.14, z: 0.1, h: 1.25, c: '#b91c1c', front: 'radial-gradient(circle at 50% 28%, #fde047 0 7%, transparent 8%), linear-gradient(90deg, #e8b030 0 8%, transparent 8% 92%, #e8b030 92%)' },
    { k: 'box', x: 0.14, y: 0.3, w: 0.1, d: 0.52, z: 0.1, h: 0.48, c: GOLD },
    { k: 'box', x: 0.76, y: 0.3, w: 0.1, d: 0.52, z: 0.1, h: 0.48, c: GOLD },
    { k: 'box', x: 0.16, y: 0.18, w: 0.1, d: 0.18, z: 1.35, h: 0.14, c: GOLD },
    { k: 'box', x: 0.45, y: 0.18, w: 0.1, d: 0.18, z: 1.35, h: 0.22, c: GOLD },
    { k: 'box', x: 0.74, y: 0.18, w: 0.1, d: 0.18, z: 1.35, h: 0.14, c: GOLD },
  ],
  stained_glass: [
    { k: 'box', x: 0.06, y: 0.42, w: 0.88, d: 0.16, z: 0, h: 0.12, c: STONE_DARK },
    {
      k: 'box', x: 0.1, y: 0.44, w: 0.8, d: 0.12, z: 0.12, h: 1.45, c: '#334155',
      front:
        'radial-gradient(circle at 50% 30%, #f43f5e 0 9%, #e8b030 9% 11%, transparent 11%), linear-gradient(90deg, transparent 0 48%, #e8b030 48% 52%, transparent 52%), linear-gradient(transparent 0 55%, #e8b030 55% 58%, transparent 58%), linear-gradient(90deg, transparent 0 8%, #38bdf8 8% 50%, #a855f7 50% 92%, transparent 92%)',
      sides: 'linear-gradient(#e8b030, #e8b030)',
    },
  ],
  arch: [
    { k: 'box', x: 0.02, y: 0.3, w: 0.22, d: 0.4, z: 0, h: 1.45, c: STONE, sides: 'repeating-linear-gradient(transparent 0 18%, rgba(40,48,64,0.45) 18% 20%)' },
    { k: 'box', x: 0.76, y: 0.3, w: 0.22, d: 0.4, z: 0, h: 1.45, c: STONE, sides: 'repeating-linear-gradient(transparent 0 18%, rgba(40,48,64,0.45) 18% 20%)' },
    { k: 'box', x: 0.0, y: 0.28, w: 1.0, d: 0.44, z: 1.45, h: 0.24, c: '#a3adbf', front: 'linear-gradient(90deg, transparent 0 44%, rgba(40,48,64,0.5) 44% 46%, transparent 46% 54%, rgba(40,48,64,0.5) 54% 56%, transparent 56%)' },
    { k: 'box', x: 0.42, y: 0.26, w: 0.16, d: 0.48, z: 1.4, h: 0.32, c: '#cbd5e1' },
  ],
  portal: [
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.44, z: 0, h: 0.1, c: STONE_DARK, top: 'radial-gradient(circle, transparent 52%, #a78bfa 54% 58%, transparent 60% 70%, #a78bfa 72% 74%, transparent 76%)' },
    { k: 'cross', cx: 0.5, cy: 0.5, z: 0.1, w: 0.85, h: 1.3, bg: 'radial-gradient(ellipse 46% 48% at 50% 50%, #e0f2fe 0%, #38bdf8 25%, #7c3aed 55%, rgba(109,40,217,0.6) 70%, rgba(109,40,217,0) 74%)' },
  ],
  stairs: [
    { k: 'box', x: 0.05, y: 0.75, w: 0.9, d: 0.25, z: 0, h: 0.15, c: STONE },
    { k: 'box', x: 0.05, y: 0.5, w: 0.9, d: 0.25, z: 0, h: 0.3, c: STONE },
    { k: 'box', x: 0.05, y: 0.25, w: 0.9, d: 0.25, z: 0, h: 0.45, c: STONE },
    { k: 'box', x: 0.05, y: 0.0, w: 0.9, d: 0.25, z: 0, h: 0.6, c: STONE },
  ],
  bridge: [
    { k: 'box', x: 0.0, y: 0.15, w: 1.0, d: 0.7, z: 0.06, h: 0.08, c: WOOD, top: 'repeating-linear-gradient(90deg, transparent 0 15%, rgba(60,30,10,0.55) 15% 17%)' },
    { k: 'box', x: 0.0, y: 0.1, w: 1.0, d: 0.06, z: 0.14, h: 0.24, c: WOOD_DARK },
    { k: 'box', x: 0.0, y: 0.84, w: 1.0, d: 0.06, z: 0.14, h: 0.24, c: WOOD_DARK },
  ],
  flowerbed: [
    { k: 'box', x: 0.06, y: 0.06, w: 0.88, d: 0.88, z: 0, h: 0.14, c: '#8a6a4f', top: 'radial-gradient(circle at 22% 28%, #ef4444 0 7%, transparent 8%), radial-gradient(circle at 55% 22%, #fde047 0 7%, transparent 8%), radial-gradient(circle at 78% 45%, #f472b6 0 7%, transparent 8%), radial-gradient(circle at 35% 62%, #fb923c 0 7%, transparent 8%), radial-gradient(circle at 70% 76%, #ffffff 0 7%, transparent 8%), radial-gradient(circle at 25% 82%, #a855f7 0 6%, transparent 7%), radial-gradient(circle, #3f7d3a, #2d5e2a)' },
    { k: 'cross', cx: 0.5, cy: 0.5, z: 0.14, w: 0.8, h: 0.22, bg: 'radial-gradient(circle at 20% 40%, #ef4444 0 9%, transparent 10%), radial-gradient(circle at 55% 30%, #fde047 0 9%, transparent 10%), radial-gradient(circle at 82% 45%, #f472b6 0 9%, transparent 10%), linear-gradient(90deg, transparent 0 18%, #15803d 18% 22%, transparent 22% 53%, #15803d 53% 57%, transparent 57% 80%, #15803d 80% 84%, transparent 84%)' },
  ],
  streetlamp: [
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.14, z: 0, h: 0.12, c: '#1f2937', n: 8 },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.05, z: 0.12, h: 1.5, c: '#334155', n: 6 },
    { k: 'box', x: 0.38, y: 0.38, w: 0.24, d: 0.24, z: 1.62, h: 0.26, c: '#fef3c7', glow: true },
    { k: 'box', x: 0.34, y: 0.34, w: 0.32, d: 0.32, z: 1.88, h: 0.06, c: '#1f2937' },
    { k: 'cross', cx: 0.5, cy: 0.5, z: 1.35, w: 1.2, h: 0.85, bg: GLOW('rgba(254,240,138,0.4)') },
  ],
  tree: [
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.1, z: 0, h: 0.5, c: '#7a4a24', n: 6 },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.46, z: 0.4, h: 0.34, c: '#1f6b3a' },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.36, z: 0.74, h: 0.3, c: '#26803f' },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.25, z: 1.04, h: 0.28, c: '#2f9748' },
    { k: 'cyl', cx: 0.5, cy: 0.5, r: 0.12, z: 1.32, h: 0.24, c: '#3db15a', n: 8 },
  ],
  fountain: [
    { k: 'cyl', cx: 1, cy: 1, r: 0.9, z: 0, h: 0.3, c: '#a3adbf', n: 14, top: WATER_TOP },
    { k: 'cyl', cx: 1, cy: 1, r: 0.14, z: 0.3, h: 0.5, c: '#cbd5e1' },
    { k: 'cyl', cx: 1, cy: 1, r: 0.36, z: 0.8, h: 0.1, c: '#cbd5e1', top: WATER_TOP },
    { k: 'cross', cx: 1, cy: 1, z: 0.9, w: 0.55, h: 0.55, bg: 'radial-gradient(ellipse 30% 50% at 50% 80%, rgba(224,242,254,0.95) 0%, rgba(125,211,252,0.7) 50%, rgba(125,211,252,0) 75%)' },
  ],
};

/** Objects that are best left as camera-facing sprites (or custom images). */
export const hasModel = (type: Map3DObjectType) => Boolean(MODELS[type]);

export const Model3D = memo(function Model3D({
  type,
  unit,
  fw,
  fh,
}: {
  type: Map3DObjectType;
  unit: number;
  fw: number;
  fh: number;
}) {
  const prims = MODELS[type];
  if (!prims) return null;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: fw * unit, height: fh * unit, transformStyle: 'preserve-3d' }}>
      {prims.map((p, i) => {
        switch (p.k) {
          case 'box':
            return <BoxView key={i} p={p} u={unit} />;
          case 'cyl':
            return <CylView key={i} p={p} u={unit} />;
          case 'cross':
            return <CrossView key={i} p={p} u={unit} />;
          case 'plane':
          default:
            return <PlaneView key={i} p={p as Plane} u={unit} />;
        }
      })}
    </div>
  );
});

/** Approximate model height in cells (for stacking hints). */
export function modelHeight(type: Map3DObjectType): number {
  const prims = MODELS[type];
  if (!prims) return 1;
  let m = 0;
  for (const p of prims) {
    if (p.k === 'box' || p.k === 'cyl') m = Math.max(m, p.z + p.h);
    else if (p.k === 'cross') m = Math.max(m, p.z + p.h);
  }
  return m;
}
