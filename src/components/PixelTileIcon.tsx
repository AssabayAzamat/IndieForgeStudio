import React from 'react';
import type { TileType } from '../types/game';

export const PIXEL_TILE_CATALOG: {
  type: TileType;
  label: string;
  walkable: boolean;
  baseColor: string;
}[] = [
  { type: 'grass', label: 'Grass', walkable: true, baseColor: '#265c42' },
  { type: 'path', label: 'Dirt Path', walkable: true, baseColor: '#b86f50' },
  { type: 'stone', label: 'Stone Brick', walkable: true, baseColor: '#5a6988' },
  { type: 'wood', label: 'Wood Plank', walkable: true, baseColor: '#733e39' },
  { type: 'flower', label: 'Wildflowers', walkable: true, baseColor: '#3e8948' },
  { type: 'water', label: 'Water', walkable: false, baseColor: '#124e89' },
  { type: 'wall', label: 'Citadel Wall', walkable: false, baseColor: '#262b44' },
  { type: 'portal', label: 'Rune Portal', walkable: true, baseColor: '#68386c' },
  { type: 'tree', label: 'Pine Tree', walkable: false, baseColor: '#193c3e' },
  { type: 'house', label: 'Cottage', walkable: false, baseColor: '#a22633' },
  { type: 'chest', label: 'Loot Chest', walkable: true, baseColor: '#be4a2f' },
  { type: 'campfire', label: 'Campfire', walkable: false, baseColor: '#3e2731' },
];

const WALKABLE = new Map(PIXEL_TILE_CATALOG.map((t) => [t.type, t.walkable]));

export const isTileWalkable = (tile: TileType): boolean => WALKABLE.get(tile) ?? true;

type Px = [x: number, y: number, w: number, h: number, fill: string, opacity?: number];

const r = (list: Px[]) =>
  list.map(([x, y, w, h, fill, opacity], i) => (
    <rect key={i} x={x} y={y} width={w} height={h} fill={fill} opacity={opacity} />
  ));

// Shared grass base so every tile that sits on grass blends seamlessly with real grass tiles.
const GRASS_BASE: Px[] = [
  [0, 0, 16, 16, '#3e8948'],
  [0, 0, 16, 1, '#4a9a52', 0.6],
  [1, 2, 1, 2, '#63c74d'],
  [2, 1, 1, 1, '#63c74d'],
  [9, 4, 1, 2, '#63c74d'],
  [10, 3, 1, 1, '#63c74d'],
  [5, 9, 1, 2, '#265c42'],
  [6, 8, 1, 1, '#265c42'],
  [12, 11, 1, 2, '#265c42'],
  [13, 10, 1, 1, '#63c74d'],
  [3, 13, 1, 2, '#63c74d'],
  [14, 6, 1, 1, '#265c42'],
  [7, 14, 1, 1, '#265c42'],
];

const TILE_ART: Record<TileType, Px[]> = {
  grass: GRASS_BASE,
  path: [
    [0, 0, 16, 16, '#b86f50'],
    [0, 0, 16, 1, '#c28569', 0.7],
    [1, 2, 3, 2, '#d77643'],
    [2, 2, 1, 1, '#e4a672'],
    [9, 5, 4, 3, '#c28569'],
    [10, 5, 2, 1, '#e4a672'],
    [9, 8, 4, 1, '#733e39', 0.6],
    [3, 10, 3, 2, '#d77643'],
    [3, 12, 3, 1, '#733e39', 0.5],
    [12, 12, 2, 2, '#d77643'],
    [7, 1, 1, 1, '#733e39'],
    [14, 3, 1, 1, '#733e39'],
    [6, 14, 1, 1, '#733e39'],
    [1, 7, 1, 1, '#733e39'],
  ],
  stone: [
    [0, 0, 16, 16, '#262b44'],
    [0, 0, 7, 7, '#5a6988'],
    [0, 0, 7, 1, '#8b9bb4'],
    [0, 0, 1, 7, '#8b9bb4'],
    [8, 0, 8, 7, '#5a6988'],
    [8, 0, 8, 1, '#8b9bb4'],
    [8, 0, 1, 7, '#8b9bb4'],
    [0, 8, 4, 8, '#5a6988'],
    [0, 8, 4, 1, '#8b9bb4'],
    [5, 8, 7, 8, '#5a6988'],
    [5, 8, 7, 1, '#8b9bb4'],
    [5, 8, 1, 8, '#8b9bb4'],
    [13, 8, 3, 8, '#5a6988'],
    [13, 8, 3, 1, '#8b9bb4'],
    [6, 6, 1, 1, '#3a4466'],
    [15, 6, 1, 1, '#3a4466'],
    [11, 15, 1, 1, '#3a4466'],
    [3, 3, 1, 1, '#c0cbdc', 0.6],
    [11, 2, 1, 1, '#c0cbdc', 0.6],
    [8, 11, 1, 1, '#3a4466'],
  ],
  wood: [
    [0, 0, 16, 16, '#733e39'],
    [0, 0, 16, 1, '#b86f50'],
    [0, 4, 16, 1, '#b86f50'],
    [0, 8, 16, 1, '#b86f50'],
    [0, 12, 16, 1, '#b86f50'],
    [0, 3, 16, 1, '#3e2731'],
    [0, 7, 16, 1, '#3e2731'],
    [0, 11, 16, 1, '#3e2731'],
    [0, 15, 16, 1, '#3e2731'],
    [6, 0, 1, 3, '#3e2731'],
    [12, 4, 1, 3, '#3e2731'],
    [3, 8, 1, 3, '#3e2731'],
    [10, 12, 1, 3, '#3e2731'],
    [2, 1, 3, 1, '#c28569', 0.6],
    [8, 9, 2, 1, '#c28569', 0.6],
    [14, 5, 1, 1, '#3e2731', 0.7],
  ],
  flower: [
    ...GRASS_BASE,
    [3, 3, 3, 3, '#f6757a'],
    [4, 2, 1, 5, '#f6757a'],
    [2, 4, 5, 1, '#f6757a'],
    [4, 4, 1, 1, '#fee761'],
    [10, 9, 3, 3, '#2ce8f5'],
    [11, 8, 1, 5, '#2ce8f5'],
    [9, 10, 5, 1, '#2ce8f5'],
    [11, 10, 1, 1, '#ffffff'],
    [12, 3, 1, 1, '#fee761'],
    [3, 11, 1, 1, '#ffffff'],
    [4, 7, 1, 1, '#265c42'],
    [11, 13, 1, 1, '#265c42'],
  ],
  water: [
    [0, 0, 16, 16, '#124e89'],
    [0, 0, 16, 2, '#0099db', 0.35],
    [1, 3, 4, 1, '#0099db'],
    [5, 2, 2, 1, '#2ce8f5', 0.8],
    [9, 7, 5, 1, '#0099db'],
    [13, 6, 2, 1, '#2ce8f5', 0.8],
    [2, 11, 4, 1, '#0099db'],
    [6, 10, 2, 1, '#2ce8f5', 0.8],
    [11, 13, 3, 1, '#0099db', 0.7],
    [4, 6, 1, 1, '#ffffff', 0.6],
    [12, 10, 1, 1, '#ffffff', 0.5],
    [0, 15, 16, 1, '#193c3e', 0.4],
  ],
  wall: [
    [0, 0, 16, 16, '#181425'],
    [0, 0, 16, 3, '#5a6988'],
    [0, 0, 16, 1, '#8b9bb4'],
    [0, 4, 7, 5, '#3a4466'],
    [0, 4, 7, 1, '#5a6988'],
    [8, 4, 8, 5, '#3a4466'],
    [8, 4, 8, 1, '#5a6988'],
    [0, 10, 3, 6, '#262b44'],
    [0, 10, 3, 1, '#3a4466'],
    [4, 10, 8, 6, '#262b44'],
    [4, 10, 8, 1, '#3a4466'],
    [13, 10, 3, 6, '#262b44'],
    [13, 10, 3, 1, '#3a4466'],
    [5, 6, 1, 1, '#262b44'],
    [10, 13, 1, 1, '#181425'],
  ],
  portal: [
    [0, 0, 16, 16, '#262b44'],
    [3, 1, 10, 14, '#68386c'],
    [2, 3, 12, 10, '#68386c'],
    [4, 2, 8, 12, '#b55088'],
    [5, 3, 6, 10, '#124e89'],
    [6, 4, 4, 8, '#0099db'],
    [7, 5, 2, 6, '#2ce8f5'],
    [7, 6, 1, 1, '#ffffff'],
    [1, 1, 1, 1, '#2ce8f5', 0.7],
    [14, 13, 1, 1, '#2ce8f5', 0.7],
    [13, 2, 1, 1, '#f6757a', 0.7],
  ],
  tree: [
    ...GRASS_BASE,
    [3, 13, 10, 2, '#193c3e', 0.55],
    [7, 11, 2, 4, '#733e39'],
    [8, 11, 1, 4, '#3e2731'],
    [2, 7, 12, 5, '#193c3e'],
    [3, 7, 9, 4, '#265c42'],
    [4, 4, 8, 4, '#265c42'],
    [5, 4, 5, 3, '#3e8948'],
    [6, 1, 4, 4, '#3e8948'],
    [6, 1, 2, 2, '#63c74d'],
    [4, 8, 2, 1, '#63c74d'],
    [12, 8, 1, 3, '#181425', 0.5],
  ],
  house: [
    ...GRASS_BASE,
    [1, 14, 14, 2, '#181425', 0.35],
    [3, 7, 10, 8, '#ead4aa'],
    [11, 7, 2, 8, '#c28569'],
    [1, 3, 14, 5, '#a22633'],
    [2, 1, 12, 3, '#be4a2f'],
    [2, 1, 12, 1, '#e43b44'],
    [1, 7, 14, 1, '#733e39'],
    [6, 10, 3, 5, '#733e39'],
    [8, 12, 1, 1, '#feae34'],
    [4, 9, 2, 2, '#2ce8f5'],
    [4, 9, 1, 1, '#ffffff'],
    [10, 9, 2, 2, '#0099db'],
    [11, 0, 2, 3, '#5a6988'],
  ],
  chest: [
    [0, 0, 16, 16, '#3a4466'],
    [2, 13, 12, 2, '#181425', 0.45],
    [3, 5, 10, 8, '#be4a2f'],
    [3, 5, 10, 2, '#d77643'],
    [3, 5, 1, 8, '#733e39'],
    [12, 5, 1, 8, '#733e39'],
    [3, 8, 10, 1, '#feae34'],
    [7, 7, 2, 3, '#fee761'],
    [7, 9, 2, 1, '#733e39'],
    [3, 12, 10, 1, '#733e39'],
    [4, 5, 1, 1, '#fee761'],
  ],
  campfire: [
    ...GRASS_BASE,
    [3, 11, 10, 3, '#5a6988'],
    [4, 11, 8, 1, '#8b9bb4'],
    [4, 10, 8, 2, '#733e39'],
    [5, 6, 6, 5, '#f77622'],
    [6, 4, 4, 4, '#feae34'],
    [7, 2, 2, 3, '#feae34'],
    [7, 6, 2, 4, '#fee761'],
    [7, 8, 1, 1, '#ffffff'],
    [4, 5, 1, 1, '#f77622', 0.7],
    [11, 3, 1, 1, '#feae34', 0.7],
  ],
};

const PixelTileSvgInner: React.FC<{ type: TileType; className?: string }> = ({
  type,
  className = 'h-full w-full',
}) => {
  const art = TILE_ART[type] || TILE_ART.grass;
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className}>
      {r(art)}
    </svg>
  );
};

// Memoised: maps render hundreds/thousands of these; props are primitives so re-renders are skipped.
export const PixelTileSvg = React.memo(PixelTileSvgInner);
