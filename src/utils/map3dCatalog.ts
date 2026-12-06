import type { Map3DObjectType, Map3DTheme } from '../types/game';

export type Map3DCategory = 'buildings' | 'town' | 'nature' | 'palace' | 'furniture';

export interface Map3DBoxSpec {
  wallFront: string;
  wallSide: string;
  roofTop: string;
  roofTrim: string;
  heightFactor: number;
  windows: number;
  hasDoor: boolean;
  isFence?: boolean;
  isHedge?: boolean;
  /** Surface pattern painted onto the walls. */
  wallTexture?: 'plaster' | 'siding' | 'stone' | 'brick' | 'timber';
  /** Pitched gable roof (default for buildings) or a flat slab. */
  roof?: 'gable' | 'flat';
  chimney?: boolean;
  /** Striped shop awning colour over the ground floor. */
  awning?: string;
}

export interface Map3DObjectCatalogItem {
  type: Exclude<Map3DObjectType, 'custom'>;
  label: string;
  category: Map3DCategory;
  footprintW: number;
  footprintH: number;
  supportsSurfaceStack: boolean;
  heightPx: number;
  solid: boolean;
  box3d?: Map3DBoxSpec;
}

export interface Map3DThemeDef {
  id: Map3DTheme;
  floorEven: string;
  floorOdd: string;
  pathBg: string;
  waterBg: string;
  wallTop: string;
  wallFront: string;
  wallSide: string;
  trim: string;
  ambientGlow: string;
  /** Procedural ground material for ordinary floor tiles. */
  floorStyle: 'grass' | 'sand' | 'marble' | 'wood' | 'flagstone' | 'tech';
  /** Procedural material for path / stone tiles. */
  pathStyle: 'cobble' | 'dirt' | 'carpet' | 'sandstone' | 'neon';
  /** Natural themes get grassy cliffs, built themes get masonry walls. */
  natural: boolean;
  /** Backdrop gradient behind the diorama. */
  skyTop: string;
  skyBottom: string;
}

export const MAP3D_THEMES: Map3DThemeDef[] = [
  {
    id: 'town',
    floorEven: '#63c74d',
    floorOdd: '#56b542',
    pathBg: '#d6d3c9',
    waterBg: '#0ea5e9',
    wallTop: '#5b8f3c',
    wallFront: '#78553a',
    wallSide: '#593e2a',
    trim: '#cbd5e1',
    ambientGlow: 'rgba(255, 250, 220, 0.14)',
    floorStyle: 'grass',
    pathStyle: 'cobble',
    natural: true,
    skyTop: '#2b4a6b',
    skyBottom: '#0b1220',
  },
  {
    id: 'palace',
    floorEven: '#475569',
    floorOdd: '#334155',
    pathBg: '#7f1d1d',
    waterBg: '#38bdf8',
    wallTop: '#451a03',
    wallFront: '#292524',
    wallSide: '#1c1917',
    trim: '#eab308',
    ambientGlow: 'rgba(254, 240, 138, 0.12)',
    floorStyle: 'marble',
    pathStyle: 'carpet',
    natural: false,
    skyTop: '#2a1f3d',
    skyBottom: '#0a0812',
  },
  {
    id: 'cliffs',
    floorEven: '#4ade80',
    floorOdd: '#22c55e',
    pathBg: '#ca8a04',
    waterBg: '#0284c7',
    wallTop: '#16a34a',
    wallFront: '#854d0e',
    wallSide: '#713f12',
    trim: '#86efac',
    ambientGlow: 'rgba(186, 230, 253, 0.12)',
    floorStyle: 'grass',
    pathStyle: 'dirt',
    natural: true,
    skyTop: '#356f8f',
    skyBottom: '#0c1a24',
  },
  {
    id: 'desert',
    floorEven: '#eab308',
    floorOdd: '#ca8a04',
    pathBg: '#fde68a',
    waterBg: '#06b6d4',
    wallTop: '#f59e0b',
    wallFront: '#b45309',
    wallSide: '#92400e',
    trim: '#fef3c7',
    ambientGlow: 'rgba(253, 224, 71, 0.16)',
    floorStyle: 'sand',
    pathStyle: 'sandstone',
    natural: true,
    skyTop: '#7a4a2a',
    skyBottom: '#1a0f08',
  },
  {
    id: 'manor',
    floorEven: '#364459',
    floorOdd: '#2e3a4d',
    pathBg: '#7f1d1d',
    waterBg: '#0284c7',
    wallTop: '#45121d',
    wallFront: '#2b0b12',
    wallSide: '#1c070b',
    trim: '#b48a3e',
    ambientGlow: 'rgba(251, 191, 36, 0.1)',
    floorStyle: 'wood',
    pathStyle: 'carpet',
    natural: false,
    skyTop: '#2b1620',
    skyBottom: '#0a0508',
  },
  {
    id: 'dungeon',
    floorEven: '#334155',
    floorOdd: '#283548',
    pathBg: '#475569',
    waterBg: '#0369a1',
    wallTop: '#475569',
    wallFront: '#1e293b',
    wallSide: '#0f172a',
    trim: '#64748b',
    ambientGlow: 'rgba(56, 189, 248, 0.08)',
    floorStyle: 'flagstone',
    pathStyle: 'cobble',
    natural: false,
    skyTop: '#151c2c',
    skyBottom: '#05070c',
  },
  {
    id: 'cyber',
    floorEven: '#0f172a',
    floorOdd: '#16203a',
    pathBg: '#1e293b',
    waterBg: '#06b6d4',
    wallTop: '#1e1b4b',
    wallFront: '#091026',
    wallSide: '#040814',
    trim: '#22d3ee',
    ambientGlow: 'rgba(34, 211, 238, 0.15)',
    floorStyle: 'tech',
    pathStyle: 'neon',
    natural: false,
    skyTop: '#1a1240',
    skyBottom: '#04030d',
  },
  {
    id: 'forest',
    floorEven: '#1e4620',
    floorOdd: '#183a1a',
    pathBg: '#78553a',
    waterBg: '#0284c7',
    wallTop: '#5c4033',
    wallFront: '#3e2723',
    wallSide: '#2b1b17',
    trim: '#4ade80',
    ambientGlow: 'rgba(74, 222, 128, 0.1)',
    floorStyle: 'grass',
    pathStyle: 'dirt',
    natural: true,
    skyTop: '#1c3326',
    skyBottom: '#060d09',
  },
];

export const MAP3D_OBJECT_CATALOG: Map3DObjectCatalogItem[] = [
  // Multi-Tile Extruded 3D Buildings (matching Gotcha Perspective 2D video!)
  {
    type: 'mansion',
    label: 'Grand Mansion (4×2)',
    category: 'buildings',
    footprintW: 4,
    footprintH: 2,
    supportsSurfaceStack: false,
    heightPx: 92,
    solid: true,
    box3d: {
      wallFront: '#f1f5f9',
      wallSide: '#cbd5e1',
      roofTop: '#b91c1c',
      roofTrim: '#7f1d1d',
      heightFactor: 1.9,
      windows: 4,
      hasDoor: true,
      wallTexture: 'plaster',
      chimney: true,
    },
  },
  {
    type: 'blue_house',
    label: 'Blue-Roof House (3×2)',
    category: 'buildings',
    footprintW: 3,
    footprintH: 2,
    supportsSurfaceStack: false,
    heightPx: 72,
    solid: true,
    box3d: {
      wallFront: '#f8fafc',
      wallSide: '#cbd5e1',
      roofTop: '#2563eb',
      roofTrim: '#1e40af',
      heightFactor: 1.5,
      windows: 2,
      hasDoor: true,
      wallTexture: 'siding',
    },
  },
  {
    type: 'stone_house',
    label: 'Red-Roof Cottage (3×2)',
    category: 'buildings',
    footprintW: 3,
    footprintH: 2,
    supportsSurfaceStack: false,
    heightPx: 76,
    solid: true,
    box3d: {
      wallFront: '#d6c3a5',
      wallSide: '#a89474',
      roofTop: '#c2410c',
      roofTrim: '#7c2d12',
      heightFactor: 1.6,
      windows: 3,
      hasDoor: true,
      wallTexture: 'stone',
      chimney: true,
    },
  },

  // Town Street, Fences, Waterways & Bridges
  {
    type: 'iron_fence',
    label: 'Iron-Stone Fence',
    category: 'town',
    footprintW: 1,
    footprintH: 1,
    supportsSurfaceStack: false,
    heightPx: 26,
    solid: true,
    box3d: {
      wallFront: '#475569',
      wallSide: '#334155',
      roofTop: '#94a3b8',
      roofTrim: '#cbd5e1',
      heightFactor: 0.55,
      windows: 0,
      hasDoor: false,
      isFence: true,
    },
  },
  {
    type: 'wood_fence',
    label: 'Picket Fence',
    category: 'town',
    footprintW: 1,
    footprintH: 1,
    supportsSurfaceStack: false,
    heightPx: 22,
    solid: true,
    box3d: {
      wallFront: '#b45309',
      wallSide: '#78350f',
      roofTop: '#d97706',
      roofTrim: '#fef3c7',
      heightFactor: 0.45,
      windows: 0,
      hasDoor: false,
      isFence: true,
    },
  },
  {
    type: 'hedge',
    label: 'Boxwood Hedge',
    category: 'town',
    footprintW: 1,
    footprintH: 1,
    supportsSurfaceStack: true,
    heightPx: 28,
    solid: true,
    box3d: {
      wallFront: '#16a34a',
      wallSide: '#15803d',
      roofTop: '#4ade80',
      roofTrim: '#14532d',
      heightFactor: 0.65,
      windows: 0,
      hasDoor: false,
      isHedge: true,
    },
  },
  { type: 'flowerbed', label: 'Flowerbed', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 14, solid: false },
  { type: 'fountain', label: 'Stone Fountain', category: 'town', footprintW: 2, footprintH: 2, supportsSurfaceStack: false, heightPx: 48, solid: true },
  { type: 'streetlamp', label: 'Streetlamp', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 52, solid: true },
  { type: 'bench', label: 'Park Bench', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 20, solid: false },
  { type: 'bridge', label: 'Wood / Stone Bridge', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 14, solid: false },
  { type: 'stairs', label: 'Staircase', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 24, solid: false },
  { type: 'crate', label: 'Wooden Crate', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 22, solid: true },
  { type: 'barrel', label: 'Oak Barrel', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 24, solid: true },

  // Nature
  { type: 'tree', label: '3D Pine Tree', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 62, solid: true },

  // Palace & Architecture
  { type: 'pillar', label: 'Column Pillar', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 58, solid: true },
  { type: 'statue', label: 'Knight Statue', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 54, solid: true },
  { type: 'stained_glass', label: 'Stained-Glass Arch', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 62, solid: true },
  { type: 'throne', label: 'Royal Throne', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 46, solid: true },
  { type: 'fireplace', label: 'Stone Fireplace', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 46, solid: true },
  { type: 'arch', label: 'Hallway Arch', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 52, solid: false },
  { type: 'portal', label: 'Warp Portal', category: 'palace', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 42, solid: false },

  // Indoor Furniture & Stackables
  { type: 'table', label: 'Wooden Table', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 22, solid: true },
  { type: 'sofa', label: 'Leather Sofa', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 26, solid: true },
  { type: 'bed', label: 'Royal Bed', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 24, solid: true },
  { type: 'bookshelf', label: 'Bookshelf', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 48, solid: true },
  { type: 'cabinet', label: 'Wardrobe / Cabinet', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 38, solid: true },
  { type: 'carpet', label: 'Woven Carpet', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 3, solid: false },
  { type: 'desk_lamp', label: 'Table Lamp', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 22, solid: false },
  { type: 'mirror', label: 'Ornate Mirror', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 38, solid: false },
  { type: 'clock', label: 'Grandfather Clock', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 44, solid: true },
  { type: 'plushie', label: 'Mascot Figurine', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 20, solid: false },
  { type: 'chest', label: 'Treasure Chest', category: 'furniture', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 20, solid: true },
  // ── Extended library (WebGL models) ──
  {
    type: 'tower_house', label: 'Timber Townhouse (2×2)', category: 'buildings', footprintW: 2, footprintH: 2, supportsSurfaceStack: false, heightPx: 120, solid: true,
    box3d: { wallFront: '#f3ead8', wallSide: '#e2d6bd', roofTop: '#3b6fd1', roofTrim: '#23458a', heightFactor: 2.6, windows: 2, hasDoor: true, wallTexture: 'timber', chimney: true },
  },
  {
    type: 'shop', label: 'Corner Shop (3×2)', category: 'buildings', footprintW: 3, footprintH: 2, supportsSurfaceStack: false, heightPx: 80, solid: true,
    box3d: { wallFront: '#c9694a', wallSide: '#a85538', roofTop: '#6b4a3a', roofTrim: '#3f2a20', heightFactor: 1.7, windows: 3, hasDoor: true, wallTexture: 'brick', awning: '#e0465a' },
  },
  {
    type: 'timber_cottage', label: 'Small Cottage (2×2)', category: 'buildings', footprintW: 2, footprintH: 2, supportsSurfaceStack: false, heightPx: 70, solid: true,
    box3d: { wallFront: '#efe3c8', wallSide: '#dccfae', roofTop: '#7a8f3a', roofTrim: '#4b5a22', heightFactor: 1.3, windows: 1, hasDoor: true, wallTexture: 'timber' },
  },
  {
    type: 'stone_wall', label: 'Stone Wall', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 26, solid: true,
    box3d: { wallFront: '#a9a196', wallSide: '#8c8478', roofTop: '#c2bbb0', roofTrim: '#7b746a', heightFactor: 0.6, windows: 0, hasDoor: false, isFence: true, wallTexture: 'stone' },
  },
  { type: 'well', label: 'Stone Well', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 50, solid: true },
  { type: 'cart', label: 'Wooden Cart', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 30, solid: true },
  { type: 'signpost', label: 'Signpost', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 40, solid: false },
  { type: 'market_stall', label: 'Market Stall', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 48, solid: true },
  { type: 'mailbox', label: 'Mailbox', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 26, solid: false },
  { type: 'planter', label: 'Flower Planter', category: 'town', footprintW: 1, footprintH: 1, supportsSurfaceStack: true, heightPx: 22, solid: false },
  { type: 'round_tree', label: 'Oak Tree', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 64, solid: true },
  { type: 'cherry_tree', label: 'Cherry Blossom', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 64, solid: true },
  { type: 'bush', label: 'Round Bush', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 22, solid: true },
  { type: 'rock', label: 'Boulder', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 24, solid: true },
  { type: 'tall_grass', label: 'Tall Grass', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 16, solid: false },
  { type: 'log', label: 'Fallen Log', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 16, solid: true },
  { type: 'mushroom', label: 'Mushrooms', category: 'nature', footprintW: 1, footprintH: 1, supportsSurfaceStack: false, heightPx: 14, solid: false },
];

// Billboard art: 64×64, outlined & shaded, light from the top-left, base resting on y≈60 so the
// sprite can be anchored by its feet on the ground plane.
const O = 'stroke="#1a1626" stroke-width="2" stroke-linejoin="round"';

export const MAP3D_OBJECT_SVGS: Partial<Record<Exclude<Map3DObjectType, 'custom'>, string>> = {
  mansion: `<polygon points="32,4 2,26 62,26" fill="#b91c1c" ${O}/><polygon points="32,4 32,26 62,26" fill="#7f1d1d" opacity="0.55"/><rect x="7" y="26" width="50" height="33" fill="#f1f5f9" ${O}/><rect x="45" y="27" width="11" height="31" fill="#cbd5e1"/><rect x="27" y="40" width="10" height="19" rx="2" fill="#78350f" ${O}/><rect x="12" y="31" width="9" height="10" fill="#38bdf8" ${O}/><rect x="43" y="31" width="9" height="10" fill="#38bdf8" ${O}/><rect x="13" y="32" width="3" height="3" fill="#e0f2fe"/><rect x="44" y="32" width="3" height="3" fill="#e0f2fe"/>`,
  blue_house: `<polygon points="32,8 4,29 60,29" fill="#2563eb" ${O}/><polygon points="32,8 32,29 60,29" fill="#1e40af" opacity="0.6"/><rect x="9" y="29" width="46" height="30" fill="#f8fafc" ${O}/><rect x="44" y="30" width="10" height="28" fill="#cbd5e1"/><rect x="27" y="41" width="10" height="18" rx="2" fill="#92400e" ${O}/><rect x="14" y="35" width="9" height="9" fill="#7dd3fc" ${O}/><rect x="15" y="36" width="3" height="3" fill="#ffffff"/>`,
  stone_house: `<polygon points="32,8 4,29 60,29" fill="#c2410c" ${O}/><polygon points="32,8 32,29 60,29" fill="#7c2d12" opacity="0.55"/><rect x="9" y="29" width="46" height="30" fill="#d6c3a5" ${O}/><path d="M10 37h44M10 45h44M10 53h44M20 29v8M38 37v8M24 45v8M44 45v8" stroke="#a89474" stroke-width="1.5"/><rect x="26" y="41" width="12" height="18" rx="2" fill="#78350f" ${O}/><rect x="14" y="33" width="8" height="8" fill="#fde047" ${O}/>`,
  iron_fence: `<rect x="4" y="28" width="56" height="4" fill="#475569" ${O}/><rect x="4" y="46" width="56" height="4" fill="#475569" ${O}/><g fill="#334155" ${O}><rect x="10" y="20" width="4" height="40"/><rect x="22" y="20" width="4" height="40"/><rect x="34" y="20" width="4" height="40"/><rect x="46" y="20" width="4" height="40"/></g><g fill="#cbd5e1"><polygon points="12,13 9,20 15,20"/><polygon points="24,13 21,20 27,20"/><polygon points="36,13 33,20 39,20"/><polygon points="48,13 45,20 51,20"/></g>`,
  wood_fence: `<rect x="3" y="32" width="58" height="6" rx="1" fill="#b45309" ${O}/><rect x="3" y="46" width="58" height="6" rx="1" fill="#b45309" ${O}/><g ${O}><path d="M8 22 l5 -6 l5 6 v38 h-10z" fill="#f59e0b"/><path d="M27 22 l5 -6 l5 6 v38 h-10z" fill="#f59e0b"/><path d="M46 22 l5 -6 l5 6 v38 h-10z" fill="#f59e0b"/></g><g fill="#b45309" opacity="0.7"><rect x="15" y="22" width="3" height="38"/><rect x="34" y="22" width="3" height="38"/><rect x="53" y="22" width="3" height="38"/></g>`,
  hedge: `<path d="M6 58 V32 Q6 18 20 20 Q24 12 32 14 Q42 10 46 20 Q58 18 58 32 V58 Z" fill="#15803d" ${O}/><path d="M10 34 Q12 24 22 25 Q26 17 33 19 Q40 16 43 24 Q52 23 54 32" fill="none" stroke="#4ade80" stroke-width="4" stroke-linecap="round" opacity="0.8"/><g fill="#14532d" opacity="0.6"><circle cx="18" cy="44" r="3"/><circle cx="34" cy="50" r="3"/><circle cx="48" cy="42" r="3"/></g>`,
  flowerbed: `<rect x="4" y="34" width="56" height="24" rx="5" fill="#78350f" ${O}/><rect x="8" y="34" width="48" height="8" fill="#5c2c0c"/><g ${O} stroke-width="1.5"><circle cx="14" cy="32" r="5" fill="#ef4444"/><circle cx="26" cy="27" r="5" fill="#fde047"/><circle cx="38" cy="31" r="5" fill="#f472b6"/><circle cx="50" cy="27" r="5" fill="#fb923c"/></g><g fill="#fff7ed"><circle cx="14" cy="32" r="1.5"/><circle cx="26" cy="27" r="1.5"/><circle cx="38" cy="31" r="1.5"/><circle cx="50" cy="27" r="1.5"/></g><g fill="#22c55e"><rect x="13" y="37" width="2" height="5"/><rect x="25" y="32" width="2" height="9"/><rect x="37" y="36" width="2" height="6"/><rect x="49" y="32" width="2" height="9"/></g>`,
  fountain: `<ellipse cx="32" cy="50" rx="28" ry="10" fill="#94a3b8" ${O}/><ellipse cx="32" cy="47" rx="23" ry="7" fill="#0ea5e9"/><ellipse cx="26" cy="45" rx="9" ry="2" fill="#bae6fd" opacity="0.8"/><rect x="28" y="24" width="8" height="22" fill="#cbd5e1" ${O}/><ellipse cx="32" cy="25" rx="13" ry="4.5" fill="#e2e8f0" ${O}/><path d="M32 6 Q22 12 20 40 M32 6 Q42 12 44 40" fill="none" stroke="#7dd3fc" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="7" r="3" fill="#e0f2fe"/><path d="M8 52 Q32 64 56 52" fill="none" stroke="#64748b" stroke-width="2"/>`,
  streetlamp: `<circle cx="32" cy="14" r="13" fill="#fde68a" opacity="0.25"/><rect x="29" y="22" width="6" height="34" fill="#334155" ${O}/><rect x="25" y="54" width="14" height="6" rx="1" fill="#1e293b" ${O}/><path d="M23 20 L41 20 L38 8 L26 8 Z" fill="#fef08a" ${O}/><rect x="24" y="5" width="16" height="4" rx="1" fill="#1e293b" ${O}/><rect x="28" y="10" width="4" height="8" fill="#ffffff" opacity="0.8"/>`,
  bench: `<rect x="7" y="26" width="50" height="9" rx="2" fill="#b45309" ${O}/><rect x="7" y="27" width="50" height="3" fill="#d97706"/><rect x="5" y="38" width="54" height="9" rx="2" fill="#d97706" ${O}/><rect x="5" y="39" width="54" height="3" fill="#fbbf24" opacity="0.6"/><g fill="#1e293b" ${O}><rect x="11" y="47" width="6" height="13"/><rect x="47" y="47" width="6" height="13"/></g>`,
  bridge: `<rect x="3" y="18" width="58" height="30" rx="3" fill="#92400e" ${O}/><g stroke="#5c2c0c" stroke-width="2"><line x1="15" y1="19" x2="15" y2="47"/><line x1="27" y1="19" x2="27" y2="47"/><line x1="39" y1="19" x2="39" y2="47"/><line x1="51" y1="19" x2="51" y2="47"/></g><rect x="3" y="14" width="58" height="6" rx="2" fill="#fbbf24" ${O}/><rect x="3" y="46" width="58" height="6" rx="2" fill="#d97706" ${O}/>`,
  stairs: `<g ${O}><rect x="8" y="48" width="48" height="11" fill="#64748b"/><rect x="12" y="37" width="40" height="11" fill="#748199"/><rect x="16" y="26" width="32" height="11" fill="#8794ab"/><rect x="20" y="15" width="24" height="11" fill="#94a3b8"/></g><g fill="#cbd5e1"><rect x="9" y="49" width="46" height="2"/><rect x="13" y="38" width="38" height="2"/><rect x="17" y="27" width="30" height="2"/><rect x="21" y="16" width="22" height="2"/></g>`,
  statue: `<rect x="14" y="44" width="36" height="16" rx="2" fill="#64748b" ${O}/><rect x="14" y="44" width="36" height="4" fill="#94a3b8"/><rect x="23" y="22" width="18" height="22" rx="4" fill="#94a3b8" ${O}/><rect x="34" y="23" width="6" height="20" fill="#64748b" opacity="0.6"/><circle cx="32" cy="15" r="8" fill="#cbd5e1" ${O}/><rect x="26" y="13" width="12" height="3" fill="#475569"/><line x1="46" y1="6" x2="46" y2="44" stroke="#1a1626" stroke-width="5" stroke-linecap="round"/><line x1="46" y1="6" x2="46" y2="44" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/><rect x="41" y="32" width="10" height="3" fill="#b45309"/>`,
  stained_glass: `<path d="M14 60 L14 24 Q32 2 50 24 L50 60 Z" fill="#1e293b" ${O}/><path d="M19 57 L19 26 Q32 10 45 26 L45 57 Z" fill="#38bdf8" opacity="0.85"/><path d="M19 57 L19 40 L32 40 L32 57 Z" fill="#a855f7" opacity="0.8"/><path d="M32 40 L45 40 L45 57 L32 57 Z" fill="#22c55e" opacity="0.75"/><circle cx="32" cy="27" r="7" fill="#f43f5e" stroke="#eab308" stroke-width="2"/><path d="M19 40 H45 M32 20 V57" stroke="#eab308" stroke-width="2"/>`,
  throne: `<path d="M16 6 L22 12 L32 4 L42 12 L48 6 L48 40 L16 40 Z" fill="#991b1b" ${O}/><path d="M21 14 L32 8 L43 14 L43 38 L21 38 Z" fill="#b91c1c"/><circle cx="32" cy="20" r="3" fill="#fde047"/><rect x="12" y="38" width="40" height="10" rx="2" fill="#dc2626" ${O}/><rect x="12" y="38" width="40" height="3" fill="#fca5a5" opacity="0.5"/><g fill="#78350f" ${O}><rect x="15" y="48" width="7" height="12"/><rect x="42" y="48" width="7" height="12"/></g><path d="M16 40 H48" stroke="#eab308" stroke-width="2"/>`,
  pillar: `<rect x="12" y="4" width="40" height="8" rx="2" fill="#e7e5e4" ${O}/><rect x="18" y="12" width="28" height="40" fill="#d6d3d1" ${O}/><g stroke="#a8a29e" stroke-width="2"><line x1="24" y1="13" x2="24" y2="51"/><line x1="31" y1="13" x2="31" y2="51"/><line x1="38" y1="13" x2="38" y2="51"/></g><rect x="40" y="13" width="5" height="38" fill="#a8a29e" opacity="0.6"/><rect x="12" y="52" width="40" height="8" rx="2" fill="#e7e5e4" ${O}/><rect x="13" y="5" width="38" height="2" fill="#ffffff"/>`,
  fireplace: `<rect x="6" y="12" width="52" height="47" rx="2" fill="#57534e" ${O}/><path d="M8 24h48M8 36h48M8 48h48M20 12v12M36 24v12M16 36v12M46 36v12" stroke="#44403c" stroke-width="1.5"/><rect x="3" y="8" width="58" height="7" rx="2" fill="#78716c" ${O}/><path d="M18 59 L18 36 Q32 24 46 36 L46 59 Z" fill="#0c0a09" ${O}/><path d="M32 33 Q43 44 38 58 L26 58 Q21 44 32 33 Z" fill="#f97316"/><path d="M32 42 Q38 48 35 58 L29 58 Q26 48 32 42 Z" fill="#fde047"/><rect x="22" y="56" width="20" height="3" fill="#78350f"/>`,
  bed: `<rect x="8" y="10" width="48" height="10" rx="3" fill="#78350f" ${O}/><rect x="8" y="18" width="48" height="38" rx="3" fill="#92400e" ${O}/><g ${O} stroke-width="1.5"><rect x="12" y="20" width="18" height="9" rx="3" fill="#f8fafc"/><rect x="34" y="20" width="18" height="9" rx="3" fill="#f8fafc"/></g><rect x="10" y="30" width="44" height="24" rx="3" fill="#4f46e5" ${O}/><rect x="10" y="30" width="44" height="5" fill="#a5b4fc" opacity="0.7"/><rect x="44" y="35" width="10" height="19" fill="#3730a3" opacity="0.6"/><g fill="#451a03"><rect x="9" y="56" width="5" height="4"/><rect x="50" y="56" width="5" height="4"/></g>`,
  sofa: `<rect x="10" y="16" width="44" height="18" rx="6" fill="#c2410c" ${O}/><rect x="6" y="30" width="52" height="20" rx="6" fill="#ea580c" ${O}/><rect x="12" y="31" width="40" height="5" rx="2" fill="#fdba74" opacity="0.6"/><g fill="#9a3412" ${O}><rect x="4" y="26" width="10" height="26" rx="4"/><rect x="50" y="26" width="10" height="26" rx="4"/></g><g fill="#451a03"><rect x="9" y="52" width="5" height="7"/><rect x="50" y="52" width="5" height="7"/></g>`,
  table: `<ellipse cx="32" cy="30" rx="27" ry="9" fill="#d97706" ${O}/><ellipse cx="28" cy="28" rx="16" ry="4" fill="#fbbf24" opacity="0.6"/><path d="M5 30 v5 a27 9 0 0 0 54 0 v-5" fill="#92400e" ${O}/><g fill="#78350f" ${O}><rect x="12" y="40" width="6" height="20"/><rect x="46" y="40" width="6" height="20"/><rect x="29" y="43" width="6" height="17"/></g>`,
  desk_lamp: `<circle cx="32" cy="26" r="20" fill="#fde047" opacity="0.18"/><ellipse cx="32" cy="56" rx="13" ry="4" fill="#64748b" ${O}/><rect x="30" y="32" width="4" height="23" fill="#cbd5e1" ${O}/><path d="M18 32 L46 32 L40 12 L24 12 Z" fill="#fef08a" ${O}/><path d="M24 12 L30 12 L26 32 L18 32 Z" fill="#ffffff" opacity="0.55"/>`,
  bookshelf: `<rect x="8" y="4" width="48" height="56" rx="2" fill="#78350f" ${O}/><rect x="12" y="8" width="40" height="48" fill="#271206"/><g fill="#5c2c0c"><rect x="12" y="22" width="40" height="3"/><rect x="12" y="38" width="40" height="3"/></g><g ${O} stroke-width="1"><rect x="14" y="10" width="5" height="12" fill="#ef4444"/><rect x="19" y="12" width="4" height="10" fill="#38bdf8"/><rect x="23" y="10" width="5" height="12" fill="#22c55e"/><rect x="31" y="13" width="4" height="9" fill="#eab308"/><rect x="14" y="27" width="6" height="11" fill="#a855f7"/><rect x="20" y="28" width="4" height="10" fill="#f97316"/><rect x="28" y="26" width="5" height="12" fill="#0ea5e9"/><rect x="40" y="27" width="5" height="11" fill="#dc2626"/><rect x="16" y="44" width="5" height="12" fill="#16a34a"/><rect x="21" y="45" width="5" height="11" fill="#eab308"/><rect x="36" y="44" width="6" height="12" fill="#6366f1"/></g>`,
  clock: `<rect x="19" y="4" width="26" height="56" rx="4" fill="#78350f" ${O}/><rect x="37" y="6" width="6" height="52" fill="#451a03" opacity="0.5"/><circle cx="32" cy="18" r="9" fill="#fef3c7" stroke="#b45309" stroke-width="2.5"/><line x1="32" y1="18" x2="32" y2="12" stroke="#1a1626" stroke-width="2" stroke-linecap="round"/><line x1="32" y1="18" x2="36" y2="20" stroke="#1a1626" stroke-width="2" stroke-linecap="round"/><rect x="25" y="32" width="14" height="22" rx="2" fill="#271206" ${O}/><line x1="32" y1="33" x2="32" y2="46" stroke="#fbbf24" stroke-width="1.5"/><circle cx="32" cy="47" r="3.5" fill="#fbbf24"/>`,
  mirror: `<rect x="15" y="5" width="34" height="52" rx="16" fill="#93c5fd" stroke="#eab308" stroke-width="4"/><rect x="15" y="5" width="34" height="52" rx="16" fill="none" ${O}/><path d="M22 22 L34 12 M22 32 L40 18" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/><rect x="24" y="56" width="16" height="4" rx="1" fill="#b45309" ${O}/>`,
  cabinet: `<rect x="10" y="8" width="44" height="50" rx="2" fill="#5c3a21" ${O}/><rect x="10" y="8" width="44" height="4" fill="#7c5230"/><rect x="14" y="14" width="17" height="40" rx="1" fill="#6b4428" stroke="#2d1a0d" stroke-width="1.5"/><rect x="33" y="14" width="17" height="40" rx="1" fill="#6b4428" stroke="#2d1a0d" stroke-width="1.5"/><circle cx="28" cy="34" r="2" fill="#fbbf24"/><circle cx="36" cy="34" r="2" fill="#fbbf24"/><g fill="#2d1a0d"><rect x="12" y="58" width="5" height="3"/><rect x="47" y="58" width="5" height="3"/></g>`,
  plushie: `<g ${O}><circle cx="20" cy="22" r="7" fill="#a855f7"/><circle cx="44" cy="22" r="7" fill="#a855f7"/><rect x="18" y="40" width="28" height="20" rx="10" fill="#a855f7"/><circle cx="32" cy="32" r="14" fill="#c084fc"/></g><circle cx="20" cy="22" r="3" fill="#f0abfc"/><circle cx="44" cy="22" r="3" fill="#f0abfc"/><circle cx="27" cy="30" r="2.2" fill="#1a1626"/><circle cx="37" cy="30" r="2.2" fill="#1a1626"/><circle cx="28" cy="29" r="0.8" fill="#ffffff"/><circle cx="38" cy="29" r="0.8" fill="#ffffff"/><ellipse cx="32" cy="35" rx="2.5" ry="1.8" fill="#f472b6"/><ellipse cx="24" cy="35" rx="2.5" ry="1.5" fill="#f9a8d4" opacity="0.7"/><ellipse cx="40" cy="35" rx="2.5" ry="1.5" fill="#f9a8d4" opacity="0.7"/>`,
  carpet: `<rect x="3" y="8" width="58" height="48" rx="3" fill="#991b1b" ${O}/><rect x="8" y="13" width="48" height="38" rx="2" fill="#7f1d1d" stroke="#fbbf24" stroke-width="2"/><path d="M32 18 L48 32 L32 46 L16 32 Z" fill="#b91c1c" stroke="#fde047" stroke-width="1.5"/><circle cx="32" cy="32" r="3" fill="#fde047"/><g stroke="#fbbf24" stroke-width="1.5"><path d="M6 56 v4 M12 56 v4 M18 56 v4 M24 56 v4 M30 56 v4 M36 56 v4 M42 56 v4 M48 56 v4 M54 56 v4"/></g>`,
  chest: `<path d="M10 30 Q10 16 32 16 Q54 16 54 30 Z" fill="#b45309" ${O}/><path d="M14 28 Q15 20 32 20 Q40 20 44 22" fill="none" stroke="#f59e0b" stroke-width="2" opacity="0.7"/><rect x="10" y="30" width="44" height="28" rx="2" fill="#92400e" ${O}/><g fill="#fbbf24" ${O} stroke-width="1.5"><rect x="15" y="16" width="5" height="42"/><rect x="44" y="16" width="5" height="42"/><rect x="26" y="27" width="12" height="12" rx="2"/></g><rect x="30" y="31" width="4" height="5" fill="#1a1626"/>`,
  crate: `<rect x="10" y="10" width="44" height="48" rx="2" fill="#b45309" ${O}/><rect x="10" y="10" width="44" height="6" fill="#d97706"/><rect x="10" y="52" width="44" height="6" fill="#92400e"/><path d="M14 18 L50 50 M50 18 L14 50" stroke="#78350f" stroke-width="4"/><path d="M14 18 L50 50 M50 18 L14 50" stroke="#d97706" stroke-width="1.5"/><rect x="10" y="10" width="44" height="48" rx="2" fill="none" ${O}/><g fill="#475569"><circle cx="14" cy="14" r="1.5"/><circle cx="50" cy="14" r="1.5"/><circle cx="14" cy="54" r="1.5"/><circle cx="50" cy="54" r="1.5"/></g>`,
  barrel: `<path d="M16 10 Q12 34 16 58 L48 58 Q52 34 48 10 Z" fill="#92400e" ${O}/><path d="M40 11 Q44 34 40 57" fill="none" stroke="#5c2c0c" stroke-width="4" opacity="0.6"/><path d="M22 11 Q19 34 22 57" fill="none" stroke="#d97706" stroke-width="3" opacity="0.6"/><g fill="#64748b" ${O} stroke-width="1.5"><path d="M14 20 H50 V25 H14 Z"/><path d="M14 43 H50 V48 H14 Z"/></g><ellipse cx="32" cy="10" rx="16" ry="4" fill="#b45309" ${O}/>`,
  tree: `<rect x="27" y="44" width="10" height="16" rx="2" fill="#78350f" ${O}/><rect x="32" y="45" width="4" height="14" fill="#451a03" opacity="0.6"/><polygon points="32,24 6,50 58,50" fill="#14532d" ${O}/><polygon points="32,12 10,38 54,38" fill="#166534" ${O}/><polygon points="32,2 15,26 49,26" fill="#15803d" ${O}/><path d="M32 4 L19 24 M32 14 L15 36 M32 26 L11 48" stroke="#4ade80" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/><polygon points="32,2 49,26 32,26" fill="#052e16" opacity="0.3"/><polygon points="32,12 54,38 32,38" fill="#052e16" opacity="0.3"/><polygon points="32,24 58,50 32,50" fill="#052e16" opacity="0.3"/>`,
  portal: `<ellipse cx="32" cy="32" rx="22" ry="28" fill="#c4b5fd" opacity="0.25"/><ellipse cx="32" cy="34" rx="18" ry="24" fill="#6d28d9" ${O}/><ellipse cx="32" cy="34" rx="12" ry="18" fill="#7c3aed"/><ellipse cx="32" cy="34" rx="7" ry="12" fill="#38bdf8"/><ellipse cx="30" cy="30" rx="2.5" ry="5" fill="#e0f2fe"/><g fill="#e9d5ff"><circle cx="12" cy="18" r="1.5"/><circle cx="52" cy="24" r="1.5"/><circle cx="48" cy="54" r="1.5"/><circle cx="14" cy="50" r="1.5"/></g>`,
  arch: `<g ${O}><rect x="6" y="20" width="12" height="40" fill="#64748b"/><rect x="46" y="20" width="12" height="40" fill="#64748b"/><path d="M6 22 Q32 -2 58 22 L46 22 Q32 10 18 22 Z" fill="#94a3b8"/></g><g fill="#475569"><rect x="14" y="21" width="4" height="38"/><rect x="54" y="21" width="4" height="38"/></g><rect x="4" y="56" width="16" height="4" fill="#475569" ${O}/><rect x="44" y="56" width="16" height="4" fill="#475569" ${O}/><rect x="28" y="6" width="8" height="7" fill="#cbd5e1" ${O}/>`,
};
