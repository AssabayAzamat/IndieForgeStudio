import { propDisplayName } from '../utils/scenePropCatalog';
import { kbd } from '../utils/platform';
import React, { useEffect, useRef, useState } from 'react';
import {
  Wand2,
  Box,
  BoxSelect,
  Brush,
  Copy,
  Crosshair,
  Droplet,
  Eraser,
  Eye,
  EyeOff,
  Grid2X2,
  ImagePlus,
  Layers,
  Map as MapIcon,
  MousePointer,
  Music,
  PaintBucket,
  Pencil,
  Play,
  Plus,
  RotateCw,
  ShieldAlert,
  Trash2,
  Zap,
} from 'lucide-react';
import type { PlotNode } from '../types/game';
import type {
  CharacterExpression,
  CustomPropDef,
  CustomTileDef,
  DialogueBoxPosition,
  GameProject,
  GameScene,
  Map3DObject,
  Map3DObjectType,
  MapTrigger,
  MapTriggerType,
  SceneNpcPlacement,
  ScenePlacedCharacter,
  ScenePlacedProp,
  ScenePropCategory,
  ScenePropType,
  TileType,
  TimeOfDay,
  WeatherType,
} from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { createEmptyGrid } from '../data/starterProject';
import { SceneBackdrop } from './SceneBackdrop';
import { CharacterAvatar } from './CharacterAvatar';
import { vnPortraitHtml } from './VnHtml';
import { vnKit } from '../utils/vnKit';
import { SCENE_PROP_CATALOG, SCENE_PROP_CATEGORIES, ScenePropGraphic } from './CanvasObjects';
import { Map3DObjectGraphic } from './Map3DViewport';
import { Map3DGL } from './Map3DGL';
import { MAP3D_OBJECT_CATALOG, MAP3D_THEMES, type Map3DCategory } from '../utils/map3dCatalog';
import { PIXEL_TILE_CATALOG, PixelTileSvg, isTileWalkable } from './PixelTileIcon';
import { PixelSpriteCanvas } from './PixelSpriteCanvas';
import { ENDESGA_32, ensureCharacterAnimations } from '../utils/pixelSpriteEngine';
import { pickImageAsset } from '../utils/ipcBridge';
import { ConditionOpSelect, UnifiedVarSelect, VariableOpSelect } from './UnifiedVarSelect';
import { findUnifiedVar } from '../utils/variableEngine';
import { LOGIC_TRIGGER_TYPES, LogicTriggerFields, triggerTypeList } from './LogicTriggerFields';
import { projectRules } from '../logic/project';
import { getUiLang, tl } from '../i18n/extra';
import { ObjectWorkshop } from './ObjectWorkshop';
import { CutoutEditor } from './CutoutEditor';
import { autoCutoutIfFlatBackground } from '../utils/removeBackground';

interface SceneEditorProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
  onPlayFromScene?: (sceneId: string) => void;
}

type MapTool = 'cursor' | 'select' | 'pen' | 'bucket' | 'stamp3' | 'eraser' | 'collision' | 'trigger' | 'spawn';
type ActiveWorldLayer = 'ground' | 'foreground' | 'collision' | 'triggers' | 'lighting';
type PaletteTab = 'tiles' | 'stamps' | 'heroes';
type BackdropTab = 'props' | 'characters' | 'backgrounds';
type PaintTool = 'pen' | 'bucket' | 'picker' | 'eraser';

const FOREGROUND_TILES = new Set<TileType>(['tree', 'house', 'chest', 'campfire', 'portal']);

const BIOME_PRESETS: {
  key: 'citadel' | 'sunset' | 'meadow' | 'cyber' | 'ruins';
  timeOfDay: TimeOfDay;
  skyTop: string;
  skyBottom: string;
  groundColor: string;
  weather: WeatherType;
  accentProp: GameScene['atmosphere']['accentProp'];
}[] = [
  { key: 'citadel', timeOfDay: 'night', skyTop: '#090d1f', skyBottom: '#312e81', groundColor: '#1e293b', weather: 'stars', accentProp: 'city' },
  { key: 'sunset', timeOfDay: 'sunset', skyTop: '#3b0764', skyBottom: '#ea580c', groundColor: '#14532d', weather: 'fireflies', accentProp: 'forest' },
  { key: 'meadow', timeOfDay: 'day', skyTop: '#0284c7', skyBottom: '#7dd3fc', groundColor: '#15803d', weather: 'none', accentProp: 'mountains' },
  { key: 'cyber', timeOfDay: 'neon', skyTop: '#020617', skyBottom: '#0f766e', groundColor: '#1e1b4b', weather: 'rain', accentProp: 'city' },
  { key: 'ruins', timeOfDay: 'night', skyTop: '#0f172a', skyBottom: '#334155', groundColor: '#1e293b', weather: 'snow', accentProp: 'ruins' },
];

const MAP_STAMPS: {
  id: 'pond' | 'plaza' | 'camp' | 'village';
  iconTile: TileType;
  tiles: TileType[][];
}[] = [
  {
    id: 'pond',
    iconTile: 'water',
    tiles: [
      ['grass', 'water', 'grass'],
      ['water', 'water', 'water'],
      ['grass', 'water', 'grass'],
    ],
  },
  {
    id: 'plaza',
    iconTile: 'stone',
    tiles: [
      ['stone', 'stone', 'stone'],
      ['stone', 'wood', 'stone'],
      ['stone', 'stone', 'stone'],
    ],
  },
  {
    id: 'camp',
    iconTile: 'campfire',
    tiles: [
      ['tree', 'grass', 'tree'],
      ['grass', 'campfire', 'chest'],
      ['grass', 'path', 'grass'],
    ],
  },
  {
    id: 'village',
    iconTile: 'house',
    tiles: [
      ['tree', 'house', 'flower'],
      ['grass', 'path', 'grass'],
      ['flower', 'path', 'grass'],
    ],
  },
];

type SceneDragPayload =
  | {
      kind: 'scene_prop';
      propType: ScenePropType;
      label: string;
      customImageDataUrl?: string;
      customPropId?: string;
      defaultScale?: number;
    }
  | { kind: 'scene_character'; characterId: string; label: string }
  | { kind: 'custom_bg'; dataUrl: string }
  | { kind: 'atmosphere'; presetKey: 'citadel' | 'sunset' | 'meadow' | 'cyber' | 'ruins' };

type MapDragPayload =
  | { kind: 'tile'; tile: string }
  | { kind: 'stamp'; stampId: string }
  | { kind: 'npc_new'; characterId: string }
  | { kind: 'npc_move'; npcId: string }
  | { kind: 'spawn_move' }
  | { kind: 'trigger_new'; triggerType: MapTriggerType }
  | { kind: 'trigger_move'; triggerId: string };

export const SceneEditor: React.FC<SceneEditorProps> = ({
  project,
  t,
  onUpdateProject,
  onPlayFromScene,
}) => {
  const [selectedId, setSelectedId] = useState<string>(project.scenes[0]?.id || '');
  const [editorMode, setEditorMode] = useState<'tilemap' | 'map3d' | 'backdrop'>(
    project.genre === 'topdown-rpg'
      ? project.scenes[0]?.mapDimension === '3d'
        ? 'map3d'
        : 'tilemap'
      : 'backdrop',
  );
  const [map3dTopDownEdit, setMap3dTopDownEdit] = useState(false);
  // Novels only need a background, characters and a few objects: the map / 3D / layer tools hide behind «Полный режим».
  const [simplePref, setSimplePref] = useState<boolean>(() => {
    try {
      return localStorage.getItem('indieforge_scene_simple') !== '0';
    } catch {
      return true;
    }
  });
  const simple = project.genre === 'visual-novel' && simplePref;
  const setSimple = (v: boolean) => {
    setSimplePref(v);
    try {
      localStorage.setItem('indieforge_scene_simple', v ? '1' : '0');
    } catch {
      /* storage blocked */
    }
  };
  useEffect(() => {
    if (simple) setEditorMode('backdrop');
  }, [simple]);
  const [map3dCameraYaw, setMap3dCameraYaw] = useState<number>(0);
  const [map3dCameraPan, setMap3dCameraPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [map3dTiltDeg, setMap3dTiltDeg] = useState<number>(42);
  const [map3dTool, setMap3dTool] = useState<
    | 'object'
    | 'grass'
    | 'cobble'
    | 'water'
    | 'floor'
    | 'raised'
    | 'wall'
    | 'cliff3'
    | 'fill'
    | 'select_area'
    | 'eraser'
    | 'picker'
    | 'collision'
    | 'trigger'
    | 'spawn'
    | 'select'
  >('object');
  const [map3dFillPaint, setMap3dFillPaint] = useState<
    'grass' | 'cobble' | 'water' | 'floor' | 'raised' | 'wall' | 'cliff3'
  >('cobble');
  const [map3dCategory, setMap3dCategory] = useState<'all' | Map3DCategory>('all');
  const [map3dHoverCell, setMap3dHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [map3dDragBox, setMap3dDragBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [map3dSelectRect, setMap3dSelectRect] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [active3dObjType, setActive3dObjType] = useState<Map3DObjectType>('mansion');
  const [active3dObjLabel, setActive3dObjLabel] = useState<string>('Grand Mansion (4×2)');
  const [active3dCustomUrl, setActive3dCustomUrl] = useState<string | undefined>(undefined);
  const [active3dModelId, setActive3dModelId] = useState<string | undefined>(undefined);
  const [workshop, setWorkshop] = useState<{ open: boolean; id?: string | null }>({ open: false });
  const [propCutoutId, setPropCutoutId] = useState<string | null>(null);
  /** Swap a custom object's picture everywhere it is used (every scene + the «My objects» library). */
  const setPropImage = (prop: ScenePlacedProp, url: string, restore: boolean) => {
    const defId = prop.customPropId;
    const oldUrl = prop.customImageDataUrl;
    onUpdateProject((prev) => ({
      ...prev,
      customProps: (prev.customProps || []).map((c) =>
        c.id === defId ? { ...c, imageDataUrl: url, originalDataUrl: restore ? undefined : c.originalDataUrl || c.imageDataUrl } : c,
      ),
      scenes: prev.scenes.map((sc) => ({
        ...sc,
        placedProps: (sc.placedProps || []).map((p) =>
          p.id === prop.id || (defId && p.customPropId === defId) || (!defId && p.customImageDataUrl === oldUrl && p.propType === 'custom')
            ? { ...p, customImageDataUrl: url }
            : p,
        ),
      })),
    }));
  };
  /** Footprint of the object type being placed (workshop models carry their own). */
  const fpOf = (type: Map3DObjectType, modelId?: string) => {
    const vm = type === 'custom' && modelId ? (project.customModels || []).find((m) => m.id === modelId) : undefined;
    const meta = MAP3D_OBJECT_CATALOG.find((c) => c.type === type);
    return { fw: vm?.footprintW || meta?.footprintW || 1, fh: vm?.footprintH || meta?.footprintH || 1, solid: vm ? vm.solid : meta?.solid ?? true };
  };
  const [active3dStackMode, setActive3dStackMode] = useState<'auto' | 0 | 1 | 2>('auto');
  // Placement rotation (R / right click rotates by 90°).
  const [active3dRot, setActive3dRot] = useState<0 | 90 | 180 | 270>(0);
  const rotate3dRef = useRef<(delta: number) => void>(() => {});
  const clip3dRef = useRef<{ copy: () => void; cut: () => void; paste: () => void; nudge: (key: string) => void }>({
    copy: () => {},
    cut: () => {},
    paste: () => {},
    nudge: () => {},
  });
  const active3dAxis: 'horizontal' | 'vertical' = active3dRot === 90 || active3dRot === 270 ? 'vertical' : 'horizontal';
  const setActive3dAxis = (a: 'horizontal' | 'vertical') => setActive3dRot(a === 'vertical' ? 90 : 0);
  const [selected3dObjIds, setSelected3dObjIds] = useState<string[]>([]);
  /** Right-click menu on a placed 3D object (position relative to the viewport wrapper). */
  const [objMenu, setObjMenu] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  const map3dWrapRef = useRef<HTMLDivElement | null>(null);
  const [map3dClipboard, setMap3dClipboard] = useState<Map3DObject[]>([]);
  const selected3dObjId = selected3dObjIds[selected3dObjIds.length - 1] || null;
  const [paletteTab, setPaletteTabRaw] = useState<PaletteTab>(() => {
    try {
      return (localStorage.getItem('indieforge_palette_tab') as PaletteTab) || 'tiles';
    } catch {
      return 'tiles';
    }
  });
  const setPaletteTab = (tab: PaletteTab) => {
    setPaletteTabRaw(tab);
    try {
      localStorage.setItem('indieforge_palette_tab', tab);
    } catch {
      /* storage blocked */
    }
  };
  // hero picked in the "Heroes" palette: the next map click places it as an NPC
  const [placingCharId, setPlacingCharId] = useState<string | null>(null);
  const [mapTool, setMapTool] = useState<MapTool>('pen');
  const [activeLayer, setActiveLayer] = useState<ActiveWorldLayer>('ground');
  const [activeTile, setActiveTile] = useState<string>('path');
  const [mapZoom, setMapZoom] = useState<number>(100);
  const [selectedTriggerId, setSelectedTriggerId] = useState<string | null>(null);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);

  const [layerVis, setLayerVis] = useState({
    ground: true,
    foreground: true,
    collision: true,
    triggers: true,
    lighting: true,
    grid: true,
  });

  const [hoverCell, setHoverCell] = useState<{ x: number; y: number; tile: TileType } | null>(null);
  const [dragOverTileIdx, setDragOverTileIdx] = useState<number | null>(null);
  const [isDragOverBackdrop, setIsDragOverBackdrop] = useState(false);
  const [backdropTab, setBackdropTab] = useState<BackdropTab>('props');
  const [propCategoryFilter, setPropCategoryFilter] = useState<'all' | ScenePropCategory>('all');
  const [propSearch, setPropSearch] = useState('');
  const [selectedPropIds, setSelectedPropIds] = useState<string[]>([]);
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [mapSelectRect, setMapSelectRect] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const isPaintingMapRef = useRef(false);
  const mapSelectStartRef = useRef<{ x: number; y: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const marqueeStartRef = useRef<{ xPct: number; yPct: number } | null>(null);
  const dragMoveRef = useRef<{ lastXPct: number; lastYPct: number } | null>(null);

  // Backdrop Paint Canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paintTool, setPaintTool] = useState<PaintTool>('pen');
  const [brushColor, setBrushColor] = useState('#2ce8f5');
  const [brushSize, setBrushSize] = useState(12);
  const isDrawingBackdropRef = useRef(false);

  const selected = project.scenes.find((s) => s.id === selectedId) || project.scenes[0];

  useEffect(() => {
    if (!selected || selected.visualMode !== 'painted' || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (selected.paintedDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = selected.paintedDataUrl;
    }
  }, [selected?.id, selected?.visualMode, selected?.paintedDataUrl]);

  const updateSelected = (patch: Partial<GameScene>) => {
    if (!selected) return;
    onUpdateProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === selected.id ? { ...s, ...patch } : s)),
    }));
  };

  useEffect(() => {
    if (editorMode !== 'map3d' || !selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const k = e.key.toLowerCase();
      const stepPan = 32;
      if ((e.ctrlKey || e.metaKey) && (k === 'c' || k === 'x' || k === 'v')) {
        e.preventDefault();
        clip3dRef.current[k === 'c' ? 'copy' : k === 'x' ? 'cut' : 'paste']();
        return;
      }
      if (e.key === 'PageUp' || e.key === 'PageDown' || e.key === '+' || e.key === '=' || e.key === '-') {
        e.preventDefault();
        clip3dRef.current.nudge(e.key);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k !== 'a' && k !== 'd') return;
      if (k === 'w' || e.key === 'ArrowUp') {
        e.preventDefault();
        setMap3dCameraPan((p) => ({ ...p, y: p.y + stepPan }));
      } else if (k === 's' || e.key === 'ArrowDown') {
        e.preventDefault();
        setMap3dCameraPan((p) => ({ ...p, y: p.y - stepPan }));
      } else if (k === 'a' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setMap3dCameraPan((p) => ({ ...p, x: p.x + stepPan }));
      } else if (k === 'd' || e.key === 'ArrowRight') {
        e.preventDefault();
        setMap3dCameraPan((p) => ({ ...p, x: p.x - stepPan }));
      } else if (k === 'q') {
        setMap3dCameraYaw((y) => (y - 15 + 360) % 360);
      } else if (k === 'e') {
        setMap3dCameraYaw((y) => (y + 15) % 360);
      } else if (k === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        rotate3dRef.current(e.shiftKey ? -90 : 90);
      } else if (k === 't') {
        setMap3dTiltDeg((tDeg) => Math.min(62, tDeg + 4));
      } else if (k === 'f') {
        setMap3dTiltDeg((tDeg) => Math.max(0, tDeg - 4));
      } else if (e.key === 'Home') {
        setMap3dCameraYaw(0);
        setMap3dTiltDeg(42);
        setMap3dCameraPan({ x: 0, y: 0 });
        setMapZoom(100);
      } else if (e.key === 'Escape') {
        setSelected3dObjIds([]);
        setMap3dSelectRect(null);
        setMap3dDragBox(null);
      } else if ((e.ctrlKey || e.metaKey) && k === 'a') {
        e.preventDefault();
        setSelected3dObjIds((selected.objects3d || []).map((o) => o.id));
      } else if ((e.ctrlKey || e.metaKey) && k === 'd' && selected3dObjIds.length > 0) {
        e.preventDefault();
        const idSet = new Set(selected3dObjIds);
        const clones: Map3DObject[] = [];
        (selected.objects3d || []).forEach((o, i) => {
          if (!idSet.has(o.id)) return;
          clones.push({
            ...o,
            id: `m3d_dup_${Date.now()}_${i}`,
            x: Math.min(selected.gridWidth - 1, o.x + 1),
            y: Math.min(selected.gridHeight - 1, o.y + 1),
          });
        });
        if (clones.length > 0) {
          onUpdateProject((prev) => ({
            ...prev,
            scenes: prev.scenes.map((sc) =>
              sc.id === selected.id
                ? { ...sc, objects3d: [...(sc.objects3d || []), ...clones] }
                : sc,
            ),
          }));
          setSelected3dObjIds(clones.map((c) => c.id));
        }
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        (selected3dObjIds.length > 0 || map3dSelectRect)
      ) {
        e.preventDefault();
        if (selected3dObjIds.length > 0) {
          const idSet = new Set(selected3dObjIds);
          onUpdateProject((prev) => ({
            ...prev,
            scenes: prev.scenes.map((sc) =>
              sc.id === selected.id
                ? { ...sc, objects3d: (sc.objects3d || []).filter((o) => !idSet.has(o.id)) }
                : sc,
            ),
          }));
          setSelected3dObjIds([]);
        } else if (map3dSelectRect) {
          const minX = Math.min(map3dSelectRect.x1, map3dSelectRect.x2);
          const maxX = Math.max(map3dSelectRect.x1, map3dSelectRect.x2);
          const minY = Math.min(map3dSelectRect.y1, map3dSelectRect.y2);
          const maxY = Math.max(map3dSelectRect.y1, map3dSelectRect.y2);
          const w = selected.gridWidth;
          const nextTiles = [...selected.tiles];
          const nextElev = [
            ...(selected.tileElevations || selected.tiles.map((tl) => (tl === 'wall' ? 2 : 0))),
          ];
          const nextColl = [
            ...(selected.collisions || selected.tiles.map((tl) => !isTileWalkable(tl))),
          ];
          for (let yy = minY; yy <= maxY; yy++) {
            for (let xx = minX; xx <= maxX; xx++) {
              const idx = yy * w + xx;
              nextTiles[idx] = 'grass';
              nextElev[idx] = 0;
              nextColl[idx] = false;
            }
          }
          onUpdateProject((prev) => ({
            ...prev,
            scenes: prev.scenes.map((sc) =>
              sc.id === selected.id
                ? {
                    ...sc,
                    tiles: nextTiles,
                    tileElevations: nextElev,
                    collisions: nextColl,
                    objects3d: (sc.objects3d || []).filter(
                      (o) => o.x < minX || o.x > maxX || o.y < minY || o.y > maxY,
                    ),
                  }
                : sc,
            ),
          }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorMode, selected, selected3dObjIds, map3dSelectRect, onUpdateProject]);

  const resizeMap = (newW: number, newH: number) => {
    if (!selected) return;
    const w = Math.max(4, Math.min(80, newW));
    const h = Math.max(4, Math.min(80, newH));
    const nextTiles: TileType[] = [];
    const nextFg: (string | null)[] = [];
    const nextCollisions: boolean[] = [];
    const nextElevations: number[] = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x < selected.gridWidth && y < selected.gridHeight) {
          const oldIdx = y * selected.gridWidth + x;
          nextTiles.push(selected.tiles[oldIdx] || 'grass');
          nextFg.push(selected.foregroundTiles?.[oldIdx] ?? null);
          nextCollisions.push(
            selected.collisions?.[oldIdx] ?? !isTileWalkable(selected.tiles[oldIdx]),
          );
          nextElevations.push(
            selected.tileElevations?.[oldIdx] ?? (selected.tiles[oldIdx] === 'wall' ? 2 : 0),
          );
        } else {
          const isBorder = x === 0 || y === 0 || x === w - 1 || y === h - 1;
          nextTiles.push(isBorder ? 'wall' : 'grass');
          nextFg.push(null);
          nextCollisions.push(isBorder);
          nextElevations.push(isBorder ? 2 : 0);
        }
      }
    }

    updateSelected({
      gridWidth: w,
      gridHeight: h,
      tiles: nextTiles,
      foregroundTiles: nextFg,
      collisions: nextCollisions,
      tileElevations: nextElevations,
      objects3d: (selected.objects3d || []).filter((o) => o.x < w && o.y < h),
      playerSpawn: {
        x: Math.min(w - 1, selected.playerSpawn.x),
        y: Math.min(h - 1, selected.playerSpawn.y),
      },
      npcs: selected.npcs.filter((n) => n.x < w && n.y < h),
      triggers: (selected.triggers || []).filter((tr) => tr.x < w && tr.y < h),
    });
  };

  const addScene = () => {
    const newScene: GameScene = {
      id: `scene_${Date.now()}`,
      name: `${t.newScene} ${project.scenes.length + 1}`,
      description: '',
      visualMode: 'atmosphere',
      musicTrackId: project.musicTracks[0]?.id,
      atmosphere: {
        timeOfDay: 'sunset',
        skyTop: '#1e1b4b',
        skyBottom: '#ea580c',
        groundColor: '#14532d',
        accentProp: 'mountains',
        weather: 'fireflies',
      },
      entryNodeId: project.plotNodes[0]?.id || '',
      gridWidth: 14,
      gridHeight: 9,
      tiles: createEmptyGrid(14, 9, 'grass'),
      triggers: [],
      playerSpawn: { x: 2, y: 4 },
      npcs: [],
      placedProps: [],
    };
    onUpdateProject((prev) => ({ ...prev, scenes: [...prev.scenes, newScene] }));
    setSelectedId(newScene.id);
  };

  const duplicateScene = (scene: GameScene) => {
    const copy: GameScene = {
      ...(JSON.parse(JSON.stringify(scene)) as GameScene),
      id: `scene_${Date.now()}`,
      name: `${scene.name} (Copy)`,
    };
    onUpdateProject((prev) => ({ ...prev, scenes: [...prev.scenes, copy] }));
    setSelectedId(copy.id);
  };

  const deleteScene = (id: string) => {
    if (project.scenes.length <= 1) return;
    onUpdateProject((prev) => ({
      ...prev,
      scenes: prev.scenes.filter((s) => s.id !== id),
    }));
    const rem = project.scenes.find((s) => s.id !== id);
    if (rem) setSelectedId(rem.id);
  };

  const handleImportBackground = async () => {
    const res = await pickImageAsset();
    if (res.ok && res.dataUrl && selected) {
      const cleanName = (res.fileName || `Background ${(project.assets || []).length + 1}`).replace(/\.[^.]+$/, '');
      onUpdateProject((prev) => {
        const alreadySaved = (prev.assets || []).some((a) => a.dataUrl === res.dataUrl);
        return {
          ...prev,
          assets: alreadySaved
            ? prev.assets
            : [
                ...(prev.assets || []),
                { id: `ast_${Date.now()}`, name: cleanName, kind: 'image', dataUrl: res.dataUrl! },
              ],
          scenes: prev.scenes.map((s) =>
            s.id === selected.id
              ? { ...s, visualMode: 'custom', customImageDataUrl: res.dataUrl }
              : s,
          ),
        };
      });
    }
  };

  const handleUploadCustomTile = async () => {
    const res = await pickImageAsset();
    if (res.ok && res.dataUrl) {
      const cleanName = (res.fileName || 'Custom Tile').replace(/\.[^.]+$/, '');
      const newTile: CustomTileDef = {
        id: `ctile_${Date.now()}`,
        name: cleanName,
        imageDataUrl: res.dataUrl,
        walkable: true,
      };
      onUpdateProject((p) => ({
        ...p,
        customTiles: [...(p.customTiles || []), newTile],
      }));
      setActiveTile(newTile.id);
      setActiveLayer('foreground');
      setMapTool('pen');
    }
  };

  const clearOrResetBackdrop = () => {
    if (!selected) return;
    if (selected.visualMode === 'painted' && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      updateSelected({ paintedDataUrl: canvasRef.current.toDataURL('image/png') });
    } else {
      updateSelected({
        visualMode: 'atmosphere',
        customImageDataUrl: undefined,
        paintedDataUrl: undefined,
        placedProps: [],
        placedCharacters: [],
        lightingTint: undefined,
        lightingOpacity: 0,
      });
      setSelectedPropIds([]);
      setSelectedCharIds([]);
    }
  };

  const deleteSelectedBackdropItems = () => {
    if (!selected || (selectedPropIds.length === 0 && selectedCharIds.length === 0)) return;
    updateSelected({
      placedProps: (selected.placedProps || []).filter((p) => !selectedPropIds.includes(p.id)),
      placedCharacters: (selected.placedCharacters || []).filter(
        (c) => !selectedCharIds.includes(c.id),
      ),
    });
    setSelectedPropIds([]);
    setSelectedCharIds([]);
  };

  const clearSelectedMapArea = () => {
    if (!selected || !mapSelectRect) return;
    const minX = Math.min(mapSelectRect.x1, mapSelectRect.x2);
    const maxX = Math.max(mapSelectRect.x1, mapSelectRect.x2);
    const minY = Math.min(mapSelectRect.y1, mapSelectRect.y2);
    const maxY = Math.max(mapSelectRect.y1, mapSelectRect.y2);
    const nextTiles = [...selected.tiles];
    const nextFg = selected.foregroundTiles ? [...selected.foregroundTiles] : new Array(selected.tiles.length).fill(null);
    const nextCols = selected.collisions ? [...selected.collisions] : selected.tiles.map((ti) => !isTileWalkable(ti));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const idx = y * selected.gridWidth + x;
        nextTiles[idx] = 'grass';
        nextFg[idx] = null;
        nextCols[idx] = false;
      }
    }
    updateSelected({
      tiles: nextTiles,
      foregroundTiles: nextFg,
      collisions: nextCols,
      npcs: selected.npcs.filter((n) => n.x < minX || n.x > maxX || n.y < minY || n.y > maxY),
      triggers: (selected.triggers || []).filter(
        (tr) => tr.x < minX || tr.x > maxX || tr.y < minY || tr.y > maxY,
      ),
    });
    setMapSelectRect(null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (editorMode === 'backdrop' && (selectedPropIds.length > 0 || selectedCharIds.length > 0)) {
          e.preventDefault();
          deleteSelectedBackdropItems();
        } else if (editorMode === 'tilemap' && mapSelectRect) {
          e.preventDefault();
          clearSelectedMapArea();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const isTileBlocked = (tileId: string): boolean => {
    const ct = (project.customTiles || []).find((c) => c.id === tileId);
    if (ct) return !ct.walkable;
    return !isTileWalkable(tileId as TileType);
  };

  const getCellBlocked = (idx: number, tile: TileType): boolean => {
    if (selected?.collisions && typeof selected.collisions[idx] === 'boolean') {
      return selected.collisions[idx];
    }
    const fg = selected?.foregroundTiles?.[idx];
    if (fg) return isTileBlocked(fg);
    return !isTileWalkable(tile);
  };

  const selectLayerAndSyncTool = (layerKey: ActiveWorldLayer) => {
    setActiveLayer(layerKey);
    if (layerKey === 'collision') setMapTool('collision');
    else if (layerKey === 'triggers') setMapTool('trigger');
    else if (mapTool === 'collision' || mapTool === 'trigger' || mapTool === 'cursor') {
      setMapTool('pen');
    }
  };

  const applyTileAction = (x: number, y: number) => {
    if (!selected) return;
    const idx = y * selected.gridWidth + x;

    if (mapTool === 'cursor') {
      const npcHere = selected.npcs.find((n) => n.x === x && n.y === y);
      if (npcHere) {
        setSelectedNpcId(npcHere.id);
        setSelectedTriggerId(null);
        return;
      }
      const trigHere = (selected.triggers || []).find((tr) => tr.x === x && tr.y === y);
      if (trigHere) {
        setSelectedTriggerId(trigHere.id);
        setSelectedNpcId(null);
      }
      return;
    }

    if (mapTool === 'spawn') {
      updateSelected({ playerSpawn: { x, y } });
      return;
    }

    if (mapTool === 'collision') {
      const currentCols =
        selected.collisions && selected.collisions.length === selected.tiles.length
          ? [...selected.collisions]
          : selected.tiles.map((tl) => !isTileWalkable(tl));
      currentCols[idx] = !currentCols[idx];
      updateSelected({ collisions: currentCols });
      return;
    }

    if (mapTool === 'trigger') {
      const existing = (selected.triggers || []).find((tr) => tr.x === x && tr.y === y);
      if (existing) {
        setSelectedTriggerId(existing.id);
      } else {
        const newTrig: MapTrigger = {
          id: `trig_${Date.now()}`,
          type: 'proximity_dialogue',
          x,
          y,
          label: `${t.toolTrigger} (${x},${y})`,
          targetNodeId: project.plotNodes[0]?.id,
          targetSceneId: project.scenes.find((s) => s.id !== selected.id)?.id || selected.id,
          rewardVarId: project.variables[0]?.id,
          rewardValue: 'true',
          once: true,
        };
        updateSelected({ triggers: [...(selected.triggers || []), newTrig] });
        setSelectedTriggerId(newTrig.id);
      }
      return;
    }

    // Eraser / Pen / Bucket / 3x3 respects activeLayer (ground vs foreground)!
    const isPaintingForeground =
      activeLayer === 'foreground' ||
      (mapTool !== 'eraser' &&
        (FOREGROUND_TILES.has(activeTile as TileType) || activeTile.startsWith('ctile_')));

    if (isPaintingForeground) {
      const nextFg =
        selected.foregroundTiles && selected.foregroundTiles.length === selected.tiles.length
          ? [...selected.foregroundTiles]
          : Array.from({ length: selected.tiles.length }, () => null as string | null);
      const nextCols =
        selected.collisions && selected.collisions.length === selected.tiles.length
          ? [...selected.collisions]
          : selected.tiles.map((tl) => !isTileWalkable(tl));

      if (mapTool === 'eraser') {
        nextFg[idx] = null;
        nextCols[idx] = !isTileWalkable(selected.tiles[idx]);
      } else if (mapTool === 'stamp3') {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tx = x + dx;
            const ty = y + dy;
            if (tx >= 0 && ty >= 0 && tx < selected.gridWidth && ty < selected.gridHeight) {
              const ci = ty * selected.gridWidth + tx;
              nextFg[ci] = activeTile;
              nextCols[ci] = isTileBlocked(activeTile);
            }
          }
        }
      } else {
        nextFg[idx] = activeTile;
        nextCols[idx] = isTileBlocked(activeTile);
      }
      updateSelected({ foregroundTiles: nextFg, collisions: nextCols });
      return;
    }

    const groundReplacement: TileType =
      mapTool === 'eraser'
        ? 'grass'
        : activeTile.startsWith('ctile_')
        ? 'grass'
        : (activeTile as TileType);

    if (mapTool === 'bucket') {
      const target = selected.tiles[idx];
      if (target === groundReplacement) return;
      const next = [...selected.tiles];
      const nextCols =
        selected.collisions && selected.collisions.length === selected.tiles.length
          ? [...selected.collisions]
          : selected.tiles.map((tl) => !isTileWalkable(tl));
      const queue: [number, number][] = [[x, y]];
      const seen = new Set<string>();
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        const k = `${cx},${cy}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (cx < 0 || cy < 0 || cx >= selected.gridWidth || cy >= selected.gridHeight) continue;
        const ci = cy * selected.gridWidth + cx;
        if (next[ci] !== target) continue;
        next[ci] = groundReplacement;
        nextCols[ci] = !isTileWalkable(groundReplacement);
        queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
      updateSelected({ tiles: next, collisions: nextCols });
      return;
    }

    if (mapTool === 'stamp3') {
      const next = [...selected.tiles];
      const nextCols =
        selected.collisions && selected.collisions.length === selected.tiles.length
          ? [...selected.collisions]
          : selected.tiles.map((tl) => !isTileWalkable(tl));
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tx = x + dx;
          const ty = y + dy;
          if (tx >= 0 && ty >= 0 && tx < selected.gridWidth && ty < selected.gridHeight) {
            const ci = ty * selected.gridWidth + tx;
            next[ci] = groundReplacement;
            nextCols[ci] = !isTileWalkable(groundReplacement);
          }
        }
      }
      updateSelected({ tiles: next, collisions: nextCols });
      return;
    }

    if (selected.tiles[idx] === groundReplacement) return;
    const next = [...selected.tiles];
    next[idx] = groundReplacement;
    const nextCols =
      selected.collisions && selected.collisions.length === selected.tiles.length
        ? [...selected.collisions]
        : selected.tiles.map((tl) => !isTileWalkable(tl));
    nextCols[idx] = !isTileWalkable(groundReplacement);
    updateSelected({ tiles: next, collisions: nextCols });
  };

  const startMapDrag = (e: React.DragEvent, payload: MapDragPayload) => {
    e.dataTransfer.setData('application/x-indieforge-map', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const placeNpcAt = (characterId: string, x: number, y: number) => {
    if (!selected) return;
    const char = project.characters.find((c) => c.id === characterId);
    if (!char) return;
    // reuse this character's existing conversation, otherwise create one spoken by the NPC
    const own = selected.npcs.find((n) => n.characterId === char.id && n.startNodeId)?.startNodeId;
    const stamp = Date.now();
    const talk: PlotNode | null = own
      ? null
      : {
          id: `node_${stamp}_talk`,
          type: 'dialogue',
          title: `${tl('Разговор', 'Talk')}: ${char.name}`,
          x: 120 + project.plotNodes.length * 30,
          y: 420,
          characterId: char.id,
          expression: 'neutral',
          speakerPosition: 'center',
          stageEffect: 'none',
          sfxType: 'none',
          sceneId: selected.id,
          text: '',
        };
    const newNpc: SceneNpcPlacement = {
      id: `npc_${stamp}`,
      characterId: char.id,
      x,
      y,
      label: char.name,
      startNodeId: own || talk?.id || '',
    };
    const npcs = selected.npcs.filter((n) => !(n.x === x && n.y === y)).concat(newNpc);
    onUpdateProject((prev) => ({
      ...prev,
      plotNodes: talk ? [...prev.plotNodes, talk] : prev.plotNodes,
      scenes: prev.scenes.map((sc) => (sc.id === selected.id ? { ...sc, npcs } : sc)),
    }));
    setSelectedNpcId(newNpc.id);
  };

  const handleDropOnTile = (e: React.DragEvent, x: number, y: number) => {
    e.preventDefault();
    setDragOverTileIdx(null);
    if (!selected) return;
    const raw = e.dataTransfer.getData('application/x-indieforge-map');
    if (!raw) return;

    try {
      const payload = JSON.parse(raw) as MapDragPayload;
      if (payload.kind === 'tile') {
        const idx = y * selected.gridWidth + x;
        const isFg =
          activeLayer === 'foreground' ||
          FOREGROUND_TILES.has(payload.tile as TileType) ||
          payload.tile.startsWith('ctile_');
        if (isFg) {
          const nextFg =
            selected.foregroundTiles && selected.foregroundTiles.length === selected.tiles.length
              ? [...selected.foregroundTiles]
              : Array.from({ length: selected.tiles.length }, () => null as string | null);
          nextFg[idx] = payload.tile;
          updateSelected({ foregroundTiles: nextFg });
        } else {
          const next = [...selected.tiles];
          next[idx] = payload.tile as TileType;
          updateSelected({ tiles: next });
        }
      } else if (payload.kind === 'stamp') {
        const stamp = MAP_STAMPS.find((s) => s.id === payload.stampId);
        if (!stamp) return;
        const next = [...selected.tiles];
        const nextCols =
          selected.collisions && selected.collisions.length === selected.tiles.length
            ? [...selected.collisions]
            : selected.tiles.map((tl) => !isTileWalkable(tl));
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tx = x + dx;
            const ty = y + dy;
            if (tx >= 0 && ty >= 0 && tx < selected.gridWidth && ty < selected.gridHeight) {
              const ci = ty * selected.gridWidth + tx;
              const tileVal = stamp.tiles[dy + 1][dx + 1];
              next[ci] = tileVal;
              nextCols[ci] = !isTileWalkable(tileVal);
            }
          }
        }
        updateSelected({ tiles: next, collisions: nextCols });
      } else if (payload.kind === 'spawn_move') {
        updateSelected({ playerSpawn: { x, y } });
      } else if (payload.kind === 'npc_move') {
        updateSelected({
          npcs: selected.npcs.map((n) => (n.id === payload.npcId ? { ...n, x, y } : n)),
        });
        setSelectedNpcId(payload.npcId);
      } else if (payload.kind === 'trigger_move') {
        updateSelected({
          triggers: (selected.triggers || []).map((tr) =>
            tr.id === payload.triggerId ? { ...tr, x, y } : tr,
          ),
        });
        setSelectedTriggerId(payload.triggerId);
      } else if (payload.kind === 'npc_new') {
        placeNpcAt(payload.characterId, x, y);
      } else if (payload.kind === 'trigger_new') {
        const newTrig: MapTrigger = {
          id: `trig_${Date.now()}`,
          type: payload.triggerType,
          x,
          y,
          label: (triggerTypeList(t).find((x) => x.type === payload.triggerType)?.label || '').replace(/^[^\p{L}\d]+\s/u, ''),
          ...(LOGIC_TRIGGER_TYPES.includes(payload.triggerType)
            ? (() => {
                const R = projectRules(project, getUiLang());
                return {
                  enemyIds: payload.triggerType === 'battle' && R.enemies[0] ? [R.enemies[0].id] : undefined,
                  chestTypeId: payload.triggerType === 'logic_chest' ? R.chests[0]?.id : undefined,
                  shopId: payload.triggerType === 'shop' ? R.shops[0]?.id : undefined,
                  statusId:
                    payload.triggerType === 'trap'
                      ? R.statuses.find((st) => st.kind === 'debuff')?.id
                      : payload.triggerType === 'guard_shrine'
                      ? R.statuses.find((st) => st.id === 'guard_up')?.id
                      : payload.triggerType === 'status_zone'
                      ? R.statuses[0]?.id
                      : undefined,
                  amount: payload.triggerType === 'trap' ? 10 : payload.triggerType === 'reward' ? 20 : payload.triggerType === 'heal_zone' ? 0 : undefined,
                };
              })()
            : {}),
          targetSceneId: project.scenes.find((s) => s.id !== selected.id)?.id || selected.id,
          targetNodeId: project.plotNodes[0]?.id,
          rewardVarId: project.variables[0]?.id,
          rewardValue: 'true',
          once: ['pickup_chest', 'battle', 'logic_chest', 'reward', 'guard_shrine'].includes(payload.triggerType),
        };
        updateSelected({
          triggers: (selected.triggers || []).filter((tr) => !(tr.x === x && tr.y === y)).concat(newTrig),
        });
        setSelectedTriggerId(newTrig.id);
      }
    } catch {
      // Ignore
    }
  };

  // Backdrop Drag & Drop
  const startSceneBoxDrag = (e: React.DragEvent, payload: SceneDragPayload) => {
    e.dataTransfer.setData('application/x-indieforge-scene', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const applySceneDrop = (payload: SceneDragPayload, xPct = 50, yPct = 62) => {
    if (!selected) return;
    if (payload.kind === 'atmosphere') {
      const preset = BIOME_PRESETS.find((p) => p.key === payload.presetKey);
      if (preset) {
        updateSelected({
          visualMode: 'atmosphere',
          atmosphere: {
            ...selected.atmosphere,
            timeOfDay: preset.timeOfDay,
            skyTop: preset.skyTop,
            skyBottom: preset.skyBottom,
            groundColor: preset.groundColor,
            weather: preset.weather,
            accentProp: preset.accentProp,
          },
        });
      }
    } else if (payload.kind === 'custom_bg') {
      updateSelected({ visualMode: 'custom', customImageDataUrl: payload.dataUrl });
    } else if (payload.kind === 'scene_character') {
      const charObj = project.characters.find((c) => c.id === payload.characterId);
      const newChar: ScenePlacedCharacter = {
        id: `schar_${Date.now()}`,
        characterId: payload.characterId,
        label: payload.label,
        expression: charObj?.defaultExpression || 'neutral',
        xPct,
        yPct,
        scale: 1,
      };
      updateSelected({ placedCharacters: [...(selected.placedCharacters || []), newChar] });
      setSelectedCharIds([newChar.id]);
      setSelectedPropIds([]);
    } else if (payload.kind === 'scene_prop') {
      const newProp: ScenePlacedProp = {
        id: `prop_${Date.now()}`,
        propType: payload.propType,
        label: payload.label,
        customImageDataUrl: payload.customImageDataUrl,
        customPropId: payload.customPropId,
        xPct,
        yPct,
        scale: payload.defaultScale ?? 1.4,
      };
      updateSelected({ placedProps: [...(selected.placedProps || []), newProp] });
      setSelectedPropIds([newProp.id]);
      setSelectedCharIds([]);
    }
  };

  const handleImportExternalProp = async () => {
    const picked = await pickImageAsset();
    if (!picked.ok || !picked.dataUrl || !selected) return;
    const cleanName = (picked.fileName || 'Custom Object').replace(/\.[^.]+$/, '');
    // a photo / art on a plain backdrop gets its background removed right away (the original is kept)
    const cut = await autoCutoutIfFlatBackground(picked.dataUrl);
    const customDef: CustomPropDef = {
      id: `cprop_${Date.now()}`,
      name: cleanName,
      imageDataUrl: cut || picked.dataUrl,
      originalDataUrl: cut ? picked.dataUrl : undefined,
    };
    const placed: ScenePlacedProp = {
      id: `prop_${Date.now() + 1}`,
      propType: 'custom',
      label: cleanName,
      customImageDataUrl: cut || picked.dataUrl,
      customPropId: customDef.id,
      xPct: simple ? [75, 25, 88, 12][(selected.placedProps || []).length % 4] : 50,
      yPct: 58,
      scale: 1.5,
    };
    onUpdateProject((prev) => ({
      ...prev,
      customProps: [...(prev.customProps || []), customDef],
      scenes: prev.scenes.map((s) =>
        s.id === selected.id ? { ...s, placedProps: [...(s.placedProps || []), placed] } : s,
      ),
    }));
    setSelectedPropIds([placed.id]);
    setSelectedCharIds([]);
  };

  const handleDropOnBackdrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverBackdrop(false);
    const raw = e.dataTransfer.getData('application/x-indieforge-scene');
    if (!raw || !stageRef.current) return;
    try {
      const payload = JSON.parse(raw) as SceneDragPayload;
      const rect = stageRef.current.getBoundingClientRect();
      const xPct = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
      applySceneDrop(payload, xPct, yPct);
    } catch {
      // Ignore
    }
  };

  const getStagePercent = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current) return { xPct: 50, yPct: 50 };
    const rect = stageRef.current.getBoundingClientRect();
    return {
      xPct: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      yPct: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !stageRef.current) return;
    const { xPct, yPct } = getStagePercent(e);
    marqueeStartRef.current = { xPct, yPct };
    setMarqueeRect({ x1: xPct, y1: yPct, x2: xPct, y2: yPct });
    if (!e.shiftKey) {
      setSelectedPropIds([]);
      setSelectedCharIds([]);
    }
  };

  const handleBackdropMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current || !selected) return;
    const { xPct, yPct } = getStagePercent(e);

    if (marqueeStartRef.current) {
      setMarqueeRect({
        x1: Math.min(marqueeStartRef.current.xPct, xPct),
        y1: Math.min(marqueeStartRef.current.yPct, yPct),
        x2: Math.max(marqueeStartRef.current.xPct, xPct),
        y2: Math.max(marqueeStartRef.current.yPct, yPct),
      });
      return;
    }

    if (dragMoveRef.current) {
      const dx = xPct - dragMoveRef.current.lastXPct;
      const dy = yPct - dragMoveRef.current.lastYPct;
      dragMoveRef.current = { lastXPct: xPct, lastYPct: yPct };
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
      updateSelected({
        placedProps: (selected.placedProps || []).map((p) =>
          selectedPropIds.includes(p.id)
            ? {
                ...p,
                xPct: Math.max(3, Math.min(97, p.xPct + dx)),
                yPct: Math.max(5, Math.min(95, p.yPct + dy)),
              }
            : p,
        ),
        placedCharacters: (selected.placedCharacters || []).map((c) =>
          selectedCharIds.includes(c.id)
            ? {
                ...c,
                xPct: Math.max(3, Math.min(97, c.xPct + dx)),
                yPct: Math.max(5, Math.min(95, c.yPct + dy)),
              }
            : c,
        ),
      });
    }
  };

  const handleBackdropMouseUp = () => {
    if (marqueeStartRef.current && marqueeRect && selected) {
      const { x1, y1, x2, y2 } = marqueeRect;
      if (x2 - x1 > 1.5 || y2 - y1 > 1.5) {
        const hitProps = (selected.placedProps || [])
          .filter((p) => p.xPct >= x1 && p.xPct <= x2 && p.yPct >= y1 && p.yPct <= y2)
          .map((p) => p.id);
        const hitChars = (selected.placedCharacters || [])
          .filter((c) => c.xPct >= x1 && c.xPct <= x2 && c.yPct >= y1 && c.yPct <= y2)
          .map((c) => c.id);
        setSelectedPropIds((prev) => Array.from(new Set([...prev, ...hitProps])));
        setSelectedCharIds((prev) => Array.from(new Set([...prev, ...hitChars])));
      }
    }
    marqueeStartRef.current = null;
    setMarqueeRect(null);
    dragMoveRef.current = null;
  };

  const floodFillBackdropCanvas = (startX: number, startY: number, fillHex: string) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;
    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;

    const p0 = (sy * w + sx) * 4;
    const sr = data[p0];
    const sg = data[p0 + 1];
    const sb = data[p0 + 2];

    const fr = parseInt(fillHex.slice(1, 3), 16) || 0;
    const fg = parseInt(fillHex.slice(3, 5), 16) || 0;
    const fb = parseInt(fillHex.slice(5, 7), 16) || 0;
    if (Math.abs(sr - fr) < 6 && Math.abs(sg - fg) < 6 && Math.abs(sb - fb) < 6) return;

    const stack: number[] = [sx, sy];
    const visited = new Uint8Array(w * h);
    while (stack.length > 0) {
      const cy = stack.pop()!;
      const cx = stack.pop()!;
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
      const cell = cy * w + cx;
      if (visited[cell]) continue;
      const i = cell * 4;
      if (
        Math.abs(data[i] - sr) > 28 ||
        Math.abs(data[i + 1] - sg) > 28 ||
        Math.abs(data[i + 2] - sb) > 28
      ) {
        continue;
      }
      visited[cell] = 1;
      data[i] = fr;
      data[i + 1] = fg;
      data[i + 2] = fb;
      data[i + 3] = 255;
      stack.push(cx + 1, cy, cx - 1, cy, cx, cy + 1, cx, cy - 1);
    }
    ctx.putImageData(img, 0, 0);
  };

  const handleBackdropCanvasPointer = (
    e: React.MouseEvent<HTMLCanvasElement>,
    isInitial: boolean,
  ) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;

    if (paintTool === 'picker') {
      const px = ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
      const hex = `#${[px[0], px[1], px[2]]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')}`;
      setBrushColor(hex);
      setPaintTool('pen');
      return;
    }

    if (paintTool === 'bucket' && isInitial) {
      floodFillBackdropCanvas(x, y, brushColor);
      updateSelected({ paintedDataUrl: canvas.toDataURL('image/png') });
      return;
    }

    ctx.fillStyle = paintTool === 'eraser' ? '#0d1117' : brushColor;
    ctx.beginPath();
    ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  if (!selected) return null;

  type Map3dBrushType = 'grass' | 'cobble' | 'water' | 'floor' | 'raised' | 'wall' | 'cliff3';

  const getMap3dElevArray = () =>
    selected.tileElevations && selected.tileElevations.length === selected.tiles.length
      ? [...selected.tileElevations]
      : selected.tiles.map((tile) => (tile === 'wall' ? 2 : 0));

  const getMap3dCollArray = () =>
    selected.collisions && selected.collisions.length === selected.tiles.length
      ? [...selected.collisions]
      : selected.tiles.map((tl) => !isTileWalkable(tl));

  const apply3dTerrainBrushToIdx = (
    idx: number,
    brush: Map3dBrushType,
    nextTiles: TileType[],
    nextElev: number[],
    nextColl: boolean[],
  ) => {
    if (brush === 'grass') {
      nextTiles[idx] = 'grass';
      nextColl[idx] = false;
    } else if (brush === 'cobble') {
      nextTiles[idx] = 'path';
      nextColl[idx] = false;
    } else if (brush === 'water') {
      nextTiles[idx] = 'water';
      nextColl[idx] = true;
    } else {
      const ev = brush === 'cliff3' ? 3 : brush === 'wall' ? 2 : brush === 'raised' ? 1 : 0;
      nextElev[idx] = ev;
      if (ev >= 2) {
        nextTiles[idx] = 'wall';
        nextColl[idx] = true;
      } else {
        if (nextTiles[idx] === 'wall') nextTiles[idx] = 'grass';
        nextColl[idx] = false;
      }
    }
  };

  const apply3dBrushToRect = (
    rect: { x1: number; y1: number; x2: number; y2: number },
    brush: Map3dBrushType,
  ) => {
    const minX = Math.min(rect.x1, rect.x2);
    const maxX = Math.max(rect.x1, rect.x2);
    const minY = Math.min(rect.y1, rect.y2);
    const maxY = Math.max(rect.y1, rect.y2);
    const w = selected.gridWidth;
    const nextElev = getMap3dElevArray();
    const nextTiles = [...selected.tiles];
    const nextColl = getMap3dCollArray();
    for (let yy = minY; yy <= maxY; yy++) {
      for (let xx = minX; xx <= maxX; xx++) {
        apply3dTerrainBrushToIdx(yy * w + xx, brush, nextTiles, nextElev, nextColl);
      }
    }
    updateSelected({
      mapDimension: '3d',
      tileElevations: nextElev,
      tiles: nextTiles,
      collisions: nextColl,
    });
  };

  const floodFillMap3d = (sx: number, sy: number, brush: Map3dBrushType) => {
    const w = selected.gridWidth;
    const h = selected.gridHeight;
    const startIdx = sy * w + sx;
    const nextElev = getMap3dElevArray();
    const nextTiles = [...selected.tiles];
    const nextColl = getMap3dCollArray();
    const origTile = nextTiles[startIdx];
    const origElev = nextElev[startIdx];

    const queue: [number, number][] = [[sx, sy]];
    const seen = new Set<number>();
    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!;
      const idx = cy * w + cx;
      if (seen.has(idx)) continue;
      if (nextTiles[idx] !== origTile || nextElev[idx] !== origElev) continue;
      seen.add(idx);
      apply3dTerrainBrushToIdx(idx, brush, nextTiles, nextElev, nextColl);
      if (cx > 0) queue.push([cx - 1, cy]);
      if (cx < w - 1) queue.push([cx + 1, cy]);
      if (cy > 0) queue.push([cx, cy - 1]);
      if (cy < h - 1) queue.push([cx, cy + 1]);
    }
    updateSelected({
      mapDimension: '3d',
      tileElevations: nextElev,
      tiles: nextTiles,
      collisions: nextColl,
    });
  };

  const objectOverlapsRect = (
    o: Map3DObject,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ) => {
    const swap = o.rotationDeg === 90 || o.rotationDeg === 270;
    const ow = swap ? o.footprintH || 1 : o.footprintW || 1;
    const oh = swap ? o.footprintW || 1 : o.footprintH || 1;
    return o.x + ow - 1 >= minX && o.x <= maxX && o.y + oh - 1 >= minY && o.y <= maxY;
  };

  const duplicateSelected3dObjects = () => {
    if (selected3dObjIds.length === 0) return;
    const idSet = new Set(selected3dObjIds);
    const clones: Map3DObject[] = [];
    (selected.objects3d || []).forEach((o, i) => {
      if (!idSet.has(o.id)) return;
      clones.push({
        ...o,
        id: `m3d_dup_${Date.now()}_${i}`,
        x: Math.min(selected.gridWidth - 1, o.x + 1),
        y: Math.min(selected.gridHeight - 1, o.y + 1),
      });
    });
    if (clones.length > 0) {
      updateSelected({
        mapDimension: '3d',
        objects3d: [...(selected.objects3d || []), ...clones],
      });
      setSelected3dObjIds(clones.map((c) => c.id));
    }
  };

  const deleteSelected3dObjects = () => {
    if (selected3dObjIds.length === 0) return;
    const idSet = new Set(selected3dObjIds);
    updateSelected({
      objects3d: (selected.objects3d || []).filter((o) => !idSet.has(o.id)),
    });
    setSelected3dObjIds([]);
  };

  const clearSelected3dArea = () => {
    if (!map3dSelectRect) return;
    const minX = Math.min(map3dSelectRect.x1, map3dSelectRect.x2);
    const maxX = Math.max(map3dSelectRect.x1, map3dSelectRect.x2);
    const minY = Math.min(map3dSelectRect.y1, map3dSelectRect.y2);
    const maxY = Math.max(map3dSelectRect.y1, map3dSelectRect.y2);
    const w = selected.gridWidth;
    const nextTiles = [...selected.tiles];
    const nextElev = getMap3dElevArray();
    const nextColl = getMap3dCollArray();
    for (let yy = minY; yy <= maxY; yy++) {
      for (let xx = minX; xx <= maxX; xx++) {
        const idx = yy * w + xx;
        nextTiles[idx] = 'grass';
        nextElev[idx] = 0;
        nextColl[idx] = false;
      }
    }
    updateSelected({
      tiles: nextTiles,
      tileElevations: nextElev,
      collisions: nextColl,
      objects3d: (selected.objects3d || []).filter(
        (o) => !objectOverlapsRect(o, minX, maxX, minY, maxY),
      ),
    });
    setSelected3dObjIds([]);
  };

  const clearAll3dMap = () => {
    updateSelected({
      tiles: createEmptyGrid(selected.gridWidth, selected.gridHeight, 'grass'),
      tileElevations: Array.from({ length: selected.tiles.length }, () => 0),
      collisions: Array.from({ length: selected.tiles.length }, () => false),
      objects3d: [],
    });
    setSelected3dObjIds([]);
    setMap3dSelectRect(null);
  };

  const updateSelected3dObjects = (updater: (o: Map3DObject) => Map3DObject) => {
    if (selected3dObjIds.length === 0) return;
    const idSet = new Set(selected3dObjIds);
    updateSelected({
      objects3d: (selected.objects3d || []).map((o) => (idSet.has(o.id) ? updater(o) : o)),
    });
  };

  /** R / Shift+R / right click: rotates the object being placed, or the selected objects. */
  const rotate3d = (delta: number) => {
    const turn = (r: number) => ((((r + delta) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    if (map3dTool === 'object') {
      setActive3dRot((r) => turn(r));
      return;
    }
    if (selected3dObjIds.length > 0) {
      updateSelected3dObjects((o) => {
        const rotationDeg = turn(o.rotationDeg || 0);
        return { ...o, rotationDeg, layoutAxis: rotationDeg === 90 || rotationDeg === 270 ? 'vertical' : 'horizontal' };
      });
    }
  };
  rotate3dRef.current = rotate3d;

  /** Copy / cut / paste (pasted at the hovered cell) and level / size nudges for selected objects. */
  clip3dRef.current = {
    copy: () => setMap3dClipboard((selected?.objects3d || []).filter((o) => selected3dObjIds.includes(o.id))),
    cut: () => {
      setMap3dClipboard((selected?.objects3d || []).filter((o) => selected3dObjIds.includes(o.id)));
      deleteSelected3dObjects();
    },
    paste: () => {
      if (!selected || map3dClipboard.length === 0) return;
      const minX = Math.min(...map3dClipboard.map((o) => o.x));
      const minY = Math.min(...map3dClipboard.map((o) => o.y));
      const ax = map3dHoverCell ? map3dHoverCell.x : minX + 1;
      const ay = map3dHoverCell ? map3dHoverCell.y : minY + 1;
      const stamp = Date.now();
      const clones = map3dClipboard.map((o, i) => ({
        ...o,
        id: `m3d_paste_${stamp}_${i}`,
        x: Math.max(0, Math.min(selected.gridWidth - 1, ax + (o.x - minX))),
        y: Math.max(0, Math.min(selected.gridHeight - 1, ay + (o.y - minY))),
      }));
      updateSelected({ objects3d: [...(selected.objects3d || []), ...clones] });
      setSelected3dObjIds(clones.map((c) => c.id));
    },
    nudge: (key: string) => {
      if (key === 'PageUp') updateSelected3dObjects((o) => ({ ...o, zLevel: Math.min(6, (o.zLevel || 0) + 1) }));
      else if (key === 'PageDown') updateSelected3dObjects((o) => ({ ...o, zLevel: Math.max(0, (o.zLevel || 0) - 1) }));
      else if (key === '-') updateSelected3dObjects((o) => ({ ...o, scale: Math.max(0.3, +((o.scale || 1) - 0.15).toFixed(2)) }));
      else updateSelected3dObjects((o) => ({ ...o, scale: Math.min(3, +((o.scale || 1) + 0.15).toFixed(2)) }));
    },
  };

  /** Translucent preview of what a click / drag will place (shows rotation & fence joints). */
  const ghost3dObjects = ((): Map3DObject[] | null => {
    if (map3dTool !== 'object' || !selected) return null;
    const { fw, fh } = fpOf(active3dObjType, active3dModelId);
    const base = {
      objectType: active3dObjType,
      label: active3dObjLabel,
      customImageDataUrl: active3dCustomUrl,
      customModelId: active3dModelId,
      footprintW: fw,
      footprintH: fh,
      rotationDeg: active3dRot,
      layoutAxis: active3dAxis,
      scale: 1,
    };
    const zAt = (x: number, y: number) => {
      if (active3dStackMode !== 'auto') return active3dStackMode;
      const maxZ = (selected.objects3d || []).filter((o) => o.x === x && o.y === y).reduce((m, o) => Math.max(m, o.zLevel), -1);
      return Math.min(3, maxZ + 1);
    };
    const box = map3dDragBox;
    if (box && fw === 1 && fh === 1 && (box.x1 !== box.x2 || box.y1 !== box.y2)) {
      const linear = active3dObjType === 'iron_fence' || active3dObjType === 'wood_fence' || active3dObjType === 'hedge';
      const out: Map3DObject[] = [];
      for (let yy = Math.min(box.y1, box.y2); yy <= Math.max(box.y1, box.y2); yy++) {
        for (let xx = Math.min(box.x1, box.x2); xx <= Math.max(box.x1, box.x2); xx++) {
          const edge = yy === box.y1 || yy === box.y2 || xx === box.x1 || xx === box.x2;
          if (linear && !edge) continue;
          out.push({ ...base, id: `__ghost_${out.length}`, x: xx, y: yy, zLevel: active3dStackMode === 'auto' ? 0 : active3dStackMode });
          if (out.length >= 160) return out;
        }
      }
      return out;
    }
    const at = box ? { x: box.x1, y: box.y1 } : map3dHoverCell;
    if (!at) return null;
    return [{ ...base, id: '__ghost', x: at.x, y: at.y, zLevel: zAt(at.x, at.y) }];
  })();

  const applyMap3dDragBox = (box: { x1: number; y1: number; x2: number; y2: number }) => {
    const minX = Math.min(box.x1, box.x2);
    const maxX = Math.max(box.x1, box.x2);
    const minY = Math.min(box.y1, box.y2);
    const maxY = Math.max(box.y1, box.y2);
    const w = selected.gridWidth;

    if (map3dTool === 'select_area') {
      const hits = (selected.objects3d || [])
        .filter((o) => objectOverlapsRect(o, minX, maxX, minY, maxY))
        .map((o) => o.id);
      setMap3dSelectRect({ x1: minX, y1: minY, x2: maxX, y2: maxY });
      setSelected3dObjIds(hits);
      return;
    }

    if (map3dTool === 'fill') {
      floodFillMap3d(box.x1, box.y1, map3dFillPaint);
      return;
    }

    if (map3dTool === 'eraser') {
      const nextTiles = [...selected.tiles];
      const nextElev = getMap3dElevArray();
      const nextColl = getMap3dCollArray();
      for (let yy = minY; yy <= maxY; yy++) {
        for (let xx = minX; xx <= maxX; xx++) {
          const idx = yy * w + xx;
          nextTiles[idx] = 'grass';
          nextElev[idx] = 0;
          nextColl[idx] = false;
        }
      }
      updateSelected({
        tiles: nextTiles,
        tileElevations: nextElev,
        collisions: nextColl,
        objects3d: (selected.objects3d || []).filter(
          (o) => !objectOverlapsRect(o, minX, maxX, minY, maxY),
        ),
      });
      return;
    }

    if (map3dTool === 'picker') {
      const hitObj = (selected.objects3d || []).find((o) =>
        objectOverlapsRect(o, box.x1, box.x1, box.y1, box.y1),
      );
      if (hitObj) {
        setActive3dObjType(hitObj.objectType);
        setActive3dObjLabel(hitObj.label);
        setActive3dCustomUrl(hitObj.customImageDataUrl);
        setActive3dModelId(hitObj.customModelId);
        setActive3dRot(hitObj.rotationDeg || 0);
        setMap3dTool('object');
        setSelected3dObjIds([hitObj.id]);
        return;
      }
      const idx = box.y1 * w + box.x1;
      const elev = getMap3dElevArray()[idx] || 0;
      const tile = selected.tiles[idx];
      const picked: Map3dBrushType =
        tile === 'water'
          ? 'water'
          : tile === 'path' || tile === 'stone'
            ? 'cobble'
            : elev >= 3
              ? 'cliff3'
              : elev === 2
                ? 'wall'
                : elev === 1
                  ? 'raised'
                  : 'grass';
      setMap3dFillPaint(picked);
      setMap3dTool(picked);
      return;
    }

    if (map3dTool === 'spawn') {
      updateSelected({ playerSpawn: { x: box.x1, y: box.y1 } });
      return;
    }

    if (map3dTool === 'collision') {
      const nextColl = getMap3dCollArray();
      const targetState = !nextColl[box.y1 * w + box.x1];
      for (let yy = minY; yy <= maxY; yy++) {
        for (let xx = minX; xx <= maxX; xx++) {
          nextColl[yy * w + xx] = targetState;
        }
      }
      updateSelected({ collisions: nextColl });
      return;
    }

    if (map3dTool === 'trigger') {
      const existing = (selected.triggers || []).find((tr) => tr.x === box.x1 && tr.y === box.y1);
      if (existing) {
        setSelectedTriggerId(existing.id);
      } else {
        const newTrig: MapTrigger = {
          id: `trig_${Date.now()}`,
          type: 'proximity_dialogue',
          x: box.x1,
          y: box.y1,
          label: `${t.toolTrigger} (${box.x1},${box.y1})`,
          targetNodeId: project.plotNodes[0]?.id,
          targetSceneId: project.scenes.find((s) => s.id !== selected.id)?.id || selected.id,
          rewardVarId: project.variables[0]?.id,
          rewardValue: 'true',
          once: true,
        };
        updateSelected({ triggers: [...(selected.triggers || []), newTrig] });
        setSelectedTriggerId(newTrig.id);
      }
      return;
    }

    if (
      map3dTool === 'grass' ||
      map3dTool === 'cobble' ||
      map3dTool === 'water' ||
      map3dTool === 'floor' ||
      map3dTool === 'raised' ||
      map3dTool === 'wall' ||
      map3dTool === 'cliff3'
    ) {
      apply3dBrushToRect(box, map3dTool);
      return;
    }

    if (map3dTool === 'object') {
      const fpPlace = fpOf(active3dObjType, active3dModelId);
      const catMeta = { solid: fpPlace.solid };
      const fw = fpPlace.fw;
      const fh = fpPlace.fh;
      const singleClick = minX === maxX && minY === maxY;
      const placedList: Map3DObject[] = [];

      if (singleClick || fw > 1 || fh > 1) {
        const x = box.x1;
        const y = box.y1;
        const existingOnCell = (selected.objects3d || []).filter((o) => o.x === x && o.y === y);
        const maxZ = existingOnCell.reduce((mx, o) => Math.max(mx, o.zLevel), -1);
        const zLevel =
          active3dStackMode === 'auto' ? Math.min(3, maxZ + 1) : active3dStackMode;
        placedList.push({
          id: `m3d_${Date.now()}`,
          objectType: active3dObjType,
          label: active3dObjLabel,
          customImageDataUrl: active3dCustomUrl,
          customModelId: active3dModelId,
          x,
          y,
          zLevel,
          footprintW: fw,
          footprintH: fh,
          rotationDeg: active3dRot,
          layoutAxis: active3dAxis,
          scale: 1,
          solid: zLevel === 0 ? (catMeta?.solid ?? true) : false,
        });
      } else {
        let idxSeq = 0;
        for (let yy = minY; yy <= maxY; yy++) {
          for (let xx = minX; xx <= maxX; xx++) {
            const onEdge =
              yy === minY || yy === maxY || xx === minX || xx === maxX;
            if (!onEdge && (active3dObjType === 'iron_fence' || active3dObjType === 'wood_fence' || active3dObjType === 'hedge')) {
              continue;
            }
            idxSeq += 1;
            placedList.push({
              id: `m3d_${Date.now()}_${idxSeq}`,
              objectType: active3dObjType,
              label: active3dObjLabel,
              customImageDataUrl: active3dCustomUrl,
              customModelId: active3dModelId,
              x: xx,
              y: yy,
              zLevel: active3dStackMode === 'auto' ? 0 : active3dStackMode,
              footprintW: 1,
              footprintH: 1,
              rotationDeg: active3dRot,
              layoutAxis: active3dAxis,
              scale: 1,
              solid: catMeta?.solid ?? true,
            });
          }
        }
      }

      if (placedList.length > 0) {
        updateSelected({
          mapDimension: '3d',
          objects3d: [...(selected.objects3d || []), ...placedList],
        });
        setSelected3dObjIds(placedList.map((p) => p.id));
      }
    }
  };

  const active3dFootprint = (() => {
    if (map3dTool !== 'object') return { w: 1, h: 1 };
    const { fw, fh } = fpOf(active3dObjType, active3dModelId);
    return active3dAxis === 'vertical' ? { w: fh, h: fw } : { w: fw, h: fh };
  })();

  const handleImport3dCustomObj = async () => {
    const picked = await pickImageAsset();
    if (!picked.ok || !picked.dataUrl) return;
    const cleanName = (picked.fileName || '3D Object').replace(/\.[^.]+$/, '');
    setActive3dObjType('custom');
    setActive3dObjLabel(cleanName);
    setActive3dCustomUrl(picked.dataUrl);
    setActive3dModelId(undefined);
    setMap3dTool('object');
  };

  const activeMap3dObject = (selected.objects3d || []).find((o) => o.id === selected3dObjId) || null;

  const activeProp =
    selectedPropIds.length === 1 && selectedCharIds.length === 0
      ? (selected.placedProps || []).find((p) => p.id === selectedPropIds[0])
      : undefined;
  const activeStageChar =
    selectedCharIds.length === 1 && selectedPropIds.length === 0
      ? (selected.placedCharacters || []).find((c) => c.id === selectedCharIds[0])
      : undefined;
  const totalSelectedCount = selectedPropIds.length + selectedCharIds.length;
  const customTiles = project.customTiles || [];
  const backdropImages = (project.assets || []).filter((a) => a.kind === 'image');

  return (
    <div className="h-full flex flex-col bg-[#0d1117] text-slate-100 overflow-hidden">
      {/* Top Scene Tabs Bar (Duplicate + Delete + Single Play From Scene CTA) */}
      <div className="shrink-0 border-b border-[#242d3d] bg-[#111622] px-4 py-2 flex items-center justify-between gap-3 overflow-x-auto">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            {t.scenesTitle}:
          </span>
          {project.scenes.map((scene) => {
            const active = scene.id === selected.id;
            return (
              <div
                key={scene.id}
                onClick={() => setSelectedId(scene.id)}
                className={`group flex items-center gap-2 rounded-lg border px-2.5 py-1 cursor-pointer transition ${
                  active
                    ? 'border-[#2ce8f5] bg-[#2ce8f5]/15 text-white'
                    : 'border-[#242d3d] bg-[#161c2a] text-slate-300 hover:border-slate-500'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5 text-[#feae34]" />
                <span className="text-xs font-semibold whitespace-nowrap">{scene.name}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    duplicateScene(scene);
                  }}
                  title={t.duplicateScene}
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-[#2ce8f5]"
                >
                  <Copy className="h-3 w-3" />
                </button>
                {project.scenes.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteScene(scene.id);
                    }}
                    title={t.btnDelete}
                    className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            onClick={addScene}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2.5 py-1.5 text-xs font-semibold text-white hover:brightness-110 transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.newScene}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {project.genre === 'visual-novel' && (
            <div data-scene-mode="" className="flex rounded-lg border border-[#242d3d] bg-[#0b0f17] p-0.5 text-[11px]">
              <button
                onClick={() => setSimple(true)}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${simple ? 'bg-[#63c74d] text-slate-950' : 'text-slate-400 hover:text-white'}`}
              >
                {tl('Простой режим', 'Simple mode')}
              </button>
              <button
                onClick={() => setSimple(false)}
                title={tl('Карты, 3D, слои, триггеры, рисование кистью', 'Maps, 3D, layers, triggers, brush painting')}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${!simple ? 'bg-[#0099db] text-white' : 'text-slate-400 hover:text-white'}`}
              >
                {tl('Полный', 'Full')}
              </button>
            </div>
          )}
          <button
            onClick={handleImportBackground}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#242d3d] bg-[#161c2a] px-3 py-1 text-xs text-slate-200 hover:border-[#2ce8f5]/60 cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5 text-[#2ce8f5]" />
            {t.importBackdrop}
          </button>
          {onPlayFromScene && (
            <button
              onClick={() => onPlayFromScene(selected.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#63c74d] px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {t.playFromCurrentScene}
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Column World Studio */}
      <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* LEFT COLUMN: MAP ARSENAL + TABBED PALETTE (Tiles / 3x3 Stamps / Heroes) + ACTIVE WORLD LAYERS */}
        <aside className="col-span-12 md:col-span-3 border-r border-[#242d3d] bg-[#121722] p-3.5 flex flex-col gap-3.5 overflow-y-auto">
          {simple ? (
            <div data-simple-left="" className="space-y-4">
              {/* 1. Background */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2ce8f5]">1. {tl('Фон', 'Background')}</div>
                <div className="grid grid-cols-2 gap-2">
                  {BIOME_PRESETS.map((preset) => {
                    const on = selected.visualMode === 'atmosphere' && selected.atmosphere?.skyTop === preset.skyTop && selected.atmosphere?.accentProp === preset.accentProp;
                    return (
                      <button
                        key={preset.key}
                        data-simple-bg={preset.key}
                        onClick={() => applySceneDrop({ kind: 'atmosphere', presetKey: preset.key })}
                        className={`overflow-hidden rounded-xl border text-left cursor-pointer ${on ? 'border-[#2ce8f5] ring-1 ring-[#2ce8f5]' : 'border-[#242d3d] hover:border-slate-500'}`}
                      >
                        <div className="h-12" style={{ background: `linear-gradient(180deg, ${preset.skyTop}, ${preset.skyBottom} 70%, ${preset.groundColor})` }} />
                        <div className="truncate bg-[#181f2e] px-2 py-1 text-[10px] text-slate-200">{t.biomeNames[preset.key]}</div>
                      </button>
                    );
                  })}
                  {backdropImages.map((imgAsset) => (
                    <button
                      key={imgAsset.id}
                      onClick={() => applySceneDrop({ kind: 'custom_bg', dataUrl: imgAsset.dataUrl })}
                      className={`overflow-hidden rounded-xl border text-left cursor-pointer ${selected.visualMode === 'custom' && selected.customImageDataUrl === imgAsset.dataUrl ? 'border-[#2ce8f5] ring-1 ring-[#2ce8f5]' : 'border-[#242d3d] hover:border-slate-500'}`}
                    >
                      <img src={imgAsset.dataUrl} alt={imgAsset.name} className="h-12 w-full object-cover" />
                      <div className="truncate bg-[#181f2e] px-2 py-1 text-[10px] text-slate-200">{imgAsset.name}</div>
                    </button>
                  ))}
                </div>
                <button
                  data-simple-upload-bg=""
                  onClick={handleImportBackground}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0099db] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {tl('Своя картинка фона…', 'Your own background picture…')}
                </button>
              </div>

              {/* 2. Characters */}
              <div className="space-y-2 border-t border-[#242d3d] pt-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2ce8f5]">2. {tl('Кто стоит в кадре', 'Who is on stage')}</div>
                <div className="text-[10px] text-slate-500">{tl('Нажмите — персонаж появится на сцене. Его можно двигать мышкой.', 'Click — the character appears on stage. Drag to move.')}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {project.characters.map((ch) => {
                    const onStage = (selected.placedCharacters || []).some((pc) => pc.characterId === ch.id);
                    return (
                      <button
                        key={ch.id}
                        data-simple-char={ch.id}
                        onClick={() => {
                          const n = (selected.placedCharacters || []).length;
                          applySceneDrop({ kind: 'scene_character', characterId: ch.id, label: ch.name }, [35, 65, 20, 80, 50][n % 5], 62);
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-1.5 text-left cursor-pointer ${onStage ? 'border-[#63c74d]/60 bg-[#63c74d]/10' : 'border-[#242d3d] bg-[#181f2e] hover:border-[#2ce8f5]'}`}
                      >
                        <CharacterAvatar character={ch} size={30} className="shrink-0" />
                        <span className="truncate text-[11px] font-semibold text-white">{ch.name}</span>
                        {onStage && <span className="ml-auto text-[10px] text-[#63c74d]">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Objects */}
              <div className="space-y-2 border-t border-[#242d3d] pt-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2ce8f5]">3. {tl('Предметы (по желанию)', 'Objects (optional)')}</div>
                <button
                  onClick={handleImportExternalProp}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#feae34]/60 bg-[#feae34]/10 px-2.5 py-2 text-[11px] font-semibold text-[#fee761] hover:bg-[#feae34]/20 cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                  {tl('Загрузить картинку (фон уберётся сам)', 'Upload a picture (background is removed)')}
                </button>
                {(project.customProps || []).length > 0 && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {(project.customProps || []).map((cp) => (
                      <button
                        key={cp.id}
                        title={cp.name}
                        onClick={() =>
                          applySceneDrop({ kind: 'scene_prop', propType: 'custom', label: cp.name, customImageDataUrl: cp.imageDataUrl, customPropId: cp.id, defaultScale: 1.5 }, [75, 25, 88, 12][(selected.placedProps || []).length % 4], 64)
                        }
                        className="rounded-lg border border-[#feae34]/40 bg-[#181f2e] p-1 hover:border-[#feae34] cursor-pointer"
                      >
                        <img src={cp.imageDataUrl} alt={cp.name} className="h-12 w-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
                <details className="rounded-xl border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5">
                  <summary className="cursor-pointer text-[11px] text-slate-300">{tl('Готовые предметы', 'Ready-made objects')} ({SCENE_PROP_CATALOG.length})</summary>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {SCENE_PROP_CATALOG.map((prop) => (
                      <button
                        key={prop.type}
                        title={propDisplayName(prop.type, prop.label)}
                        onClick={() => applySceneDrop({ kind: 'scene_prop', propType: prop.type, label: prop.label, defaultScale: prop.defaultScale }, [75, 25, 88, 12][(selected.placedProps || []).length % 4], 64)}
                        className="flex flex-col items-center gap-0.5 rounded-lg border border-[#242d3d] bg-[#181f2e] p-1 hover:border-[#feae34] cursor-pointer"
                      >
                        <ScenePropGraphic type={prop.type} size={30} />
                        <span className="w-full truncate text-center text-[9px] text-slate-400">{propDisplayName(prop.type, prop.label)}</span>
                      </button>
                    ))}
                  </div>
                </details>
              </div>
            </div>
          ) : editorMode === 'tilemap' ? (
            <>
              {/* Map Arsenal with Cursor + Start Point + Collision + Trigger */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t.mapArsenal}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'cursor', label: t.toolCursor, icon: <MousePointer className="h-3.5 w-3.5" /> },
                      { id: 'select', label: t.toolSelect, icon: <BoxSelect className="h-3.5 w-3.5 text-[#2ce8f5]" /> },
                      { id: 'pen', label: t.toolPen, icon: <Pencil className="h-3.5 w-3.5" /> },
                      { id: 'bucket', label: t.toolBucket, icon: <PaintBucket className="h-3.5 w-3.5" /> },
                      { id: 'stamp3', label: '3×3', icon: <Grid2X2 className="h-3.5 w-3.5" /> },
                      { id: 'eraser', label: t.toolEraser, icon: <Eraser className="h-3.5 w-3.5" /> },
                      { id: 'collision', label: t.toolCollision, icon: <ShieldAlert className="h-3.5 w-3.5 text-rose-400" /> },
                      { id: 'trigger', label: t.toolTrigger, icon: <Zap className="h-3.5 w-3.5 text-[#feae34]" /> },
                      { id: 'spawn', label: 'START', icon: <Crosshair className="h-3.5 w-3.5 text-[#feae34]" /> },
                    ] as { id: MapTool; label: string; icon: React.ReactNode }[]
                  ).map((tool) => (
                    <button
                      key={tool.id}
                      onClick={() => {
                        setMapTool(tool.id);
                        if (tool.id === 'collision') setActiveLayer('collision');
                        else if (tool.id === 'trigger') setActiveLayer('triggers');
                      }}
                      className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 text-[10px] font-medium cursor-pointer transition ${
                        mapTool === tool.id
                          ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white'
                          : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {tool.icon}
                      <span className="truncate w-full text-center px-0.5">{tool.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Tabbed Palette: Tiles | 3x3 Stamps | Heroes */}
              <div className="space-y-2.5 border-t border-[#242d3d] pt-3">
                <div className="grid grid-cols-3 rounded-lg border border-[#242d3d] bg-[#0b0f17] p-0.5 text-[11px]">
                  <button
                    onClick={() => setPaletteTab('tiles')}
                    className={`rounded-md py-1 font-medium cursor-pointer ${
                      paletteTab === 'tiles' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                    }`}
                  >
                    {t.paletteTabTiles}
                  </button>
                  <button
                    onClick={() => setPaletteTab('stamps')}
                    className={`rounded-md py-1 font-medium cursor-pointer ${
                      paletteTab === 'stamps' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                    }`}
                  >
                    {t.paletteTabStamps}
                  </button>
                  <button
                    onClick={() => setPaletteTab('heroes')}
                    className={`rounded-md py-1 font-medium cursor-pointer ${
                      paletteTab === 'heroes' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                    }`}
                  >
                    {t.paletteTabHeroes}
                  </button>
                </div>

                {paletteTab === 'tiles' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {PIXEL_TILE_CATALOG.map((tile) => {
                        const active = activeTile === tile.type;
                        return (
                          <div
                            key={tile.type}
                            draggable
                            onDragStart={(e) => startMapDrag(e, { kind: 'tile', tile: tile.type })}
                            onClick={() => {
                              setActiveTile(tile.type);
                              setActiveLayer(
                                FOREGROUND_TILES.has(tile.type) ? 'foreground' : 'ground',
                              );
                              if (mapTool === 'eraser' || mapTool === 'collision' || mapTool === 'trigger' || mapTool === 'cursor') {
                                setMapTool('pen');
                              }
                            }}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 cursor-grab active:cursor-grabbing transition ${
                              active
                                ? 'border-[#2ce8f5] bg-[#0099db]/20 text-white'
                                : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            <div className="h-7 w-7 rounded overflow-hidden border border-black/40">
                              <PixelTileSvg type={tile.type} />
                            </div>
                            <span className="text-[10px] truncate w-full text-center">
                              {t.tileNames[tile.type]}
                            </span>
                          </div>
                        );
                      })}
                      {customTiles.map((ct) => {
                        const active = activeTile === ct.id;
                        return (
                          <div
                            key={ct.id}
                            draggable
                            onDragStart={(e) => startMapDrag(e, { kind: 'tile', tile: ct.id })}
                            onClick={() => {
                              setActiveTile(ct.id);
                              setActiveLayer('foreground');
                              setMapTool('pen');
                            }}
                            className={`flex flex-col items-center gap-1 rounded-xl border p-1.5 cursor-grab transition ${
                              active
                                ? 'border-[#2ce8f5] bg-[#0099db]/20 text-white'
                                : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                            }`}
                          >
                            <img
                              src={ct.imageDataUrl}
                              alt={ct.name}
                              className="h-7 w-7 rounded object-contain bg-black/30"
                              style={{ imageRendering: 'pixelated' }}
                            />
                            <span className="text-[10px] truncate w-full text-center">{ct.name}</span>
                          </div>
                        );
                      })}
                    </div>

                    <button
                      onClick={handleUploadCustomTile}
                      className="w-full rounded-lg border border-dashed border-[#242d3d] bg-[#181f2e] py-1.5 text-[11px] font-medium text-[#2ce8f5] hover:border-[#2ce8f5] cursor-pointer"
                    >
                      {t.addCustomTile}
                    </button>
                  </div>
                )}

                {paletteTab === 'stamps' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      {MAP_STAMPS.map((stamp) => (
                        <div
                          key={stamp.id}
                          draggable
                          onDragStart={(e) => startMapDrag(e, { kind: 'stamp', stampId: stamp.id })}
                          className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-2 text-xs text-slate-200 hover:border-[#63c74d] cursor-grab active:cursor-grabbing"
                        >
                          <div className="h-5 w-5 rounded overflow-hidden shrink-0">
                            <PixelTileSvg type={stamp.iconTile} />
                          </div>
                          <span className="truncate font-medium">{t.stampNames[stamp.id]}</span>
                        </div>
                      ))}
                    </div>

                    {/* Draggable Trigger Boxes */}
                    <div className="grid grid-cols-1 gap-1.5 pt-1 border-t border-[#242d3d]">
                      {triggerTypeList(t).map((tr) => (
                        <div
                          key={tr.type}
                          draggable
                          onDragStart={(e) =>
                            startMapDrag(e, { kind: 'trigger_new', triggerType: tr.type })
                          }
                          className="flex items-center gap-2 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2.5 py-1.5 text-[11px] hover:border-[#feae34] cursor-grab active:cursor-grabbing"
                        >
                          <Zap className={`h-3.5 w-3.5 shrink-0 ${tr.color}`} />
                          <span className="truncate text-slate-200">{tr.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {paletteTab === 'heroes' && (
                  <div className="mb-1.5 text-[10px] leading-snug text-slate-400">
                    {placingCharId
                      ? tl('Щёлкните по клетке карты, чтобы поставить NPC.', 'Click a map cell to place the NPC.')
                      : tl('Нажмите на героя и щёлкните по карте — или перетащите его.', 'Click a hero, then click the map — or drag it.')}
                  </div>
                )}
                {paletteTab === 'heroes' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {project.characters.map((char) => (
                      <div
                        key={char.id}
                        draggable
                        title={tl('Нажмите, затем щёлкните по клетке карты (или перетащите)', 'Click, then click a map cell (or drag it)')}
                        onClick={() => setPlacingCharId((cur) => (cur === char.id ? null : char.id))}
                        onDragStart={(e) =>
                          startMapDrag(e, { kind: 'npc_new', characterId: char.id })
                        }
                        className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 hover:border-[#2ce8f5] cursor-grab active:cursor-grabbing ${placingCharId === char.id ? 'border-[#2ce8f5] bg-[#2ce8f5]/15' : 'border-[#242d3d] bg-[#181f2e]'}`}
                      >
                        <PixelSpriteCanvas
                          grid={ensureCharacterAnimations(char).idle[0]}
                          size={24}
                        />
                        <span className="truncate text-xs font-semibold text-white">{char.name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 5 WORLD LAYERS WITH ACTIVE LAYER HIGHLIGHT */}
              <div className="space-y-1.5 border-t border-[#242d3d] pt-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t.worldLayers}
                </div>
                {(
                  [
                    { key: 'ground', label: t.layerGround },
                    { key: 'foreground', label: t.layerForeground },
                    { key: 'collision', label: t.layerCollision },
                    { key: 'triggers', label: t.layerTriggers },
                    { key: 'lighting', label: t.layerLighting },
                  ] as { key: ActiveWorldLayer; label: string }[]
                ).map((layer) => {
                  const visible = layerVis[layer.key];
                  const isActiveLayer = activeLayer === layer.key;
                  return (
                    <div
                      key={layer.key}
                      onClick={() => selectLayerAndSyncTool(layer.key)}
                      className={`w-full flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition ${
                        isActiveLayer
                          ? 'border-[#2ce8f5] bg-[#0099db]/20 text-white'
                          : visible
                          ? 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                          : 'border-[#242d3d]/40 bg-[#111622] text-slate-500'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setLayerVis((prev) => ({ ...prev, [layer.key]: !prev[layer.key] }));
                          }}
                          className="cursor-pointer"
                        >
                          {visible ? (
                            <Eye className="h-3.5 w-3.5 text-[#2ce8f5]" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                          )}
                        </button>
                        <span className="truncate">{layer.label}</span>
                      </span>
                      {isActiveLayer && (
                        <span className="rounded bg-[#2ce8f5]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#2ce8f5] shrink-0">
                          {t.activeLayerBadge}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : editorMode === 'map3d' ? (
            <div className="space-y-3">
              {/* Activate 3D Mode + DoF + Weather */}
              <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5 space-y-2 text-xs">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="font-semibold text-white">{t.map3dActiveToggle}</span>
                  <input
                    type="checkbox"
                    checked={selected.mapDimension === '3d'}
                    onChange={(e) =>
                      updateSelected({ mapDimension: e.target.checked ? '3d' : '2d' })
                    }
                    className="accent-[#2ce8f5]"
                  />
                </label>
                <div className="flex items-center justify-between gap-2 text-[11px] border-t border-[#242d3d] pt-1.5">
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selected.map3dDof)}
                      onChange={(e) =>
                        updateSelected({ mapDimension: '3d', map3dDof: e.target.checked })
                      }
                      className="accent-[#feae34]"
                    />
                    {t.map3dDofLabel}
                  </label>
                  <select
                    value={selected.map3dWeather || 'none'}
                    onChange={(e) =>
                      updateSelected({
                        mapDimension: '3d',
                        map3dWeather: e.target.value as 'none' | 'snow' | 'petals',
                      })
                    }
                    className="rounded border border-[#242d3d] bg-[#181f2e] px-1.5 py-0.5 text-[10px] text-white"
                  >
                    <option value="none">—</option>
                    <option value="snow">{t.weatherSnowLabel}</option>
                    <option value="petals">{t.weatherPetalsLabel}</option>
                  </select>
                </div>
              </div>

              {/* Camera Mode: Top-Down Editor <-> 3D Perspective + Tilt + Yaw */}
              <div className="space-y-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#2ce8f5]">
                  {t.map3dCameraTitle}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    onClick={() => setMap3dTopDownEdit(true)}
                    className={`rounded-lg py-1.5 font-semibold cursor-pointer ${
                      map3dTopDownEdit
                        ? 'bg-[#feae34] text-slate-950'
                        : 'bg-[#181f2e] text-slate-300'
                    }`}
                  >
                    {t.map3dTopDownBtn}
                  </button>
                  <button
                    onClick={() => setMap3dTopDownEdit(false)}
                    className={`rounded-lg py-1.5 font-semibold cursor-pointer ${
                      !map3dTopDownEdit
                        ? 'bg-[#0099db] text-white'
                        : 'bg-[#181f2e] text-slate-300'
                    }`}
                  >
                    {t.map3dTiltViewBtn}
                  </button>
                </div>

                {!map3dTopDownEdit && (
                  <label className="block space-y-1 text-[10px] text-slate-400">
                    <div className="flex justify-between">
                      <span>{t.map3dTiltLabel}</span>
                      <span className="text-[#2ce8f5]">{map3dTiltDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={58}
                      value={map3dTiltDeg}
                      onChange={(e) => setMap3dTiltDeg(Number(e.target.value))}
                      className="w-full accent-[#2ce8f5]"
                    />
                  </label>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="text-slate-400">{t.map3dRotateCam}:</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setMap3dCameraYaw((y) => (y + 90) % 360)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2.5 py-1 text-white hover:border-[#2ce8f5] cursor-pointer"
                    >
                      <RotateCw className="h-3 w-3 text-[#2ce8f5]" />
                      {map3dCameraYaw}°
                    </button>
                    <button
                      onClick={() => {
                        setMap3dCameraYaw(0);
                        setMap3dTiltDeg(42);
                        setMap3dCameraPan({ x: 0, y: 0 });
                        setMapZoom(100);
                      }}
                      title={t.map3dResetCamBtn}
                      className="rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-[10px] text-slate-300 hover:border-[#2ce8f5] cursor-pointer"
                    >
                      ↺
                    </button>
                  </div>
                </div>
              </div>

              {/* 3D Environment Theme */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {t.map3dThemeLabel}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  {MAP3D_THEMES.map((th) => (
                    <button
                      key={th.id}
                      onClick={() => updateSelected({ mapDimension: '3d', map3dTheme: th.id })}
                      className={`rounded-lg border px-2 py-1.5 font-medium cursor-pointer flex items-center gap-1.5 ${
                        (selected.map3dTheme || 'town') === th.id
                          ? 'border-[#2ce8f5] bg-[#0099db]/20 text-white'
                          : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: th.trim }}
                      />
                      <span className="truncate">{t.map3dThemes[th.id]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3D Terrain, Cliffs, Fill, Select Area, Eraser & Triggers */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {t.mapArsenal}
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px]">
                  {(
                    [
                      { id: 'object', label: t.map3dToolObject },
                      { id: 'select_area', label: t.map3dToolSelectArea },
                      { id: 'fill', label: t.map3dToolFill },
                      { id: 'eraser', label: t.map3dToolEraser },
                      { id: 'picker', label: t.map3dToolPicker },
                      { id: 'select', label: t.toolCursor },
                      { id: 'grass', label: t.tileNames.grass },
                      { id: 'cobble', label: t.tileNames.path },
                      { id: 'water', label: t.tileNames.water },
                      { id: 'floor', label: t.map3dToolFloor },
                      { id: 'raised', label: t.map3dToolRaised },
                      { id: 'wall', label: t.map3dToolWall },
                      { id: 'cliff3', label: t.map3dToolCliff3 },
                      { id: 'collision', label: t.toolCollision },
                      { id: 'trigger', label: t.toolTrigger },
                      { id: 'spawn', label: t.setSpawn },
                    ] as const
                  ).map((tb) => (
                    <button
                      key={tb.id}
                      onClick={() => setMap3dTool(tb.id)}
                      className={`rounded-lg border px-1 py-1.5 font-medium truncate cursor-pointer ${
                        map3dTool === tb.id
                          ? 'border-[#feae34] bg-[#feae34]/20 text-[#fee761]'
                          : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {tb.label}
                    </button>
                  ))}
                </div>

                {map3dTool === 'fill' && (
                  <div className="flex flex-wrap gap-1 rounded-lg border border-[#2ce8f5]/35 bg-[#0b0f17] p-1.5 text-[10px]">
                    {(
                      [
                        { id: 'grass', label: t.tileNames.grass },
                        { id: 'cobble', label: t.tileNames.path },
                        { id: 'water', label: t.tileNames.water },
                        { id: 'floor', label: t.map3dToolFloor },
                        { id: 'raised', label: t.map3dToolRaised },
                        { id: 'wall', label: t.map3dToolWall },
                        { id: 'cliff3', label: t.map3dToolCliff3 },
                      ] as const
                    ).map((fb) => (
                      <button
                        key={fb.id}
                        onClick={() => setMap3dFillPaint(fb.id)}
                        className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                          map3dFillPaint === fb.id
                            ? 'bg-[#0099db] text-white'
                            : 'bg-[#181f2e] text-slate-300'
                        }`}
                      >
                        {fb.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Stacking Level (On Top of Objects) & Horizontal / Vertical Orientation */}
              <div className="space-y-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5 text-[10px]">
                <div className="font-bold uppercase text-[#feae34]">{t.map3dStackTitle}</div>
                <div className="grid grid-cols-4 gap-1">
                  {(['auto', 0, 1, 2] as const).map((st) => (
                    <button
                      key={String(st)}
                      onClick={() => setActive3dStackMode(st)}
                      className={`rounded py-1 font-semibold cursor-pointer ${
                        active3dStackMode === st
                          ? 'bg-[#feae34] text-slate-950'
                          : 'bg-[#181f2e] text-slate-300'
                      }`}
                    >
                      {st === 'auto' ? tl('Авто', 'Auto') : `Z${st}`}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    onClick={() => setActive3dAxis('horizontal')}
                    className={`rounded py-1 font-medium cursor-pointer ${
                      active3dAxis === 'horizontal'
                        ? 'bg-[#0099db] text-white'
                        : 'bg-[#181f2e] text-slate-300'
                    }`}
                  >
                    ↔ {t.map3dAxisHoriz}
                  </button>
                  <button
                    onClick={() => setActive3dAxis('vertical')}
                    className={`rounded py-1 font-medium cursor-pointer ${
                      active3dAxis === 'vertical'
                        ? 'bg-[#0099db] text-white'
                        : 'bg-[#181f2e] text-slate-300'
                    }`}
                  >
                    ↕ {t.map3dAxisVert}
                  </button>
                  <button
                    onClick={() => setActive3dRot((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                    title={tl('Повернуть: R / Shift+R / ПКМ', 'Rotate: R / Shift+R / right click')}
                    className="col-span-2 rounded bg-[#181f2e] py-1 font-medium text-slate-200 cursor-pointer hover:bg-[#232c40]"
                  >
                    ↻ R · {active3dRot}°
                  </button>
                </div>
              </div>

              {/* Category Tabs & Standard 3D Object Palette + External Upload */}
              <div className="flex flex-wrap gap-1 text-[10px]">
                {(['all', 'buildings', 'town', 'nature', 'palace', 'furniture'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      onClick={() => setMap3dCategory(cat)}
                      className={`rounded-lg border px-2 py-1 font-medium cursor-pointer ${
                        map3dCategory === cat
                          ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white'
                          : 'border-[#242d3d] bg-[#0b0f17] text-slate-400'
                      }`}
                    >
                      {t.map3dCatNames[cat]}
                    </button>
                  ),
                )}
              </div>

              <button
                onClick={() => setWorkshop({ open: true, id: active3dObjType === 'custom' ? active3dModelId : undefined })}
                data-workshop-open=""
                className="w-full inline-flex flex-col items-center justify-center rounded-xl border border-dashed border-[#feae34]/60 bg-[#feae34]/10 py-1.5 text-[11px] font-semibold text-[#fee761] hover:bg-[#feae34]/20 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5"><Wand2 className="h-3.5 w-3.5" />{tl('＋ Создать свой объект', '＋ Create your own object')}</span>
                <span className="text-[9px] font-normal text-[#feae34]/80">{tl('редактор · фото · Blender · картинка', 'editor · photos · Blender · image')}</span>
              </button>

              {(project.customModels || []).length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{tl('Мои объекты', 'My objects')}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(project.customModels || []).map((m) => {
                      const on = active3dObjType === 'custom' && active3dModelId === m.id && map3dTool === 'object';
                      return (
                        <button
                          key={m.id}
                          onClick={() => {
                            setActive3dObjType('custom');
                            setActive3dObjLabel(m.name);
                            setActive3dCustomUrl(undefined);
                            setActive3dModelId(m.id);
                            setMap3dTool('object');
                          }}
                          onDoubleClick={() => setWorkshop({ open: true, id: m.id })}
                          title={tl('Двойной клик — редактировать', 'Double-click to edit')}
                          className={`flex flex-col items-center gap-1 rounded-xl border p-2 cursor-pointer transition ${on ? 'border-[#feae34] bg-[#feae34]/15' : 'border-[#242d3d] bg-[#181f2e] hover:border-slate-500'}`}
                        >
                          {m.thumb ? <img src={m.thumb} alt="" className="h-8 w-8 object-contain" /> : <Wand2 className="h-8 w-8 text-slate-500" />}
                          <span className="text-[10px] text-slate-200 text-center truncate w-full">{m.name} · {m.footprintW}×{m.footprintH}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button onClick={handleImport3dCustomObj} className="w-full text-[10px] text-slate-500 hover:text-slate-300 cursor-pointer">
                    {tl('или плоская картинка (старый способ)', 'or a flat picture (old way)')}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                {MAP3D_OBJECT_CATALOG.filter(
                  (it) => map3dCategory === 'all' || it.category === map3dCategory,
                ).map((item) => {
                  const active = active3dObjType === item.type && map3dTool === 'object';
                  const localizedObjName = t.map3dObjNames[item.type] || item.label;
                  return (
                    <button
                      key={item.type}
                      onClick={() => {
                        setActive3dObjType(item.type);
                        setActive3dObjLabel(localizedObjName);
                        setActive3dCustomUrl(undefined);
                        setActive3dModelId(undefined);
                        setMap3dTool('object');
                      }}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 cursor-pointer transition ${
                        active
                          ? 'border-[#feae34] bg-[#feae34]/15'
                          : 'border-[#242d3d] bg-[#181f2e] hover:border-slate-500'
                      }`}
                    >
                      <Map3DObjectGraphic type={item.type} size={32} />
                      <span className="text-[10px] text-slate-200 text-center truncate w-full">
                        {localizedObjName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Backdrop Left Sidebar Tabs: Objects | Characters | Backgrounds */}
              <div className="grid grid-cols-3 rounded-lg border border-[#242d3d] bg-[#0b0f17] p-0.5 text-[11px]">
                <button
                  onClick={() => setBackdropTab('props')}
                  className={`rounded-md py-1 font-medium cursor-pointer ${
                    backdropTab === 'props' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                  }`}
                >
                  {t.scenePropsTab}
                </button>
                <button
                  onClick={() => setBackdropTab('characters')}
                  className={`rounded-md py-1 font-medium cursor-pointer ${
                    backdropTab === 'characters' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                  }`}
                >
                  {t.sceneCharsTab}
                </button>
                <button
                  onClick={() => setBackdropTab('backgrounds')}
                  className={`rounded-md py-1 font-medium cursor-pointer ${
                    backdropTab === 'backgrounds' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                  }`}
                >
                  {t.sceneBgsTab}
                </button>
              </div>

              {backdropTab === 'props' && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t.dragPropsTitle}
                  </div>

                  {/* External Object Importer */}
                  <button
                    onClick={handleImportExternalProp}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#feae34]/60 bg-[#feae34]/10 px-2.5 py-2 text-[11px] font-semibold text-[#fee761] hover:bg-[#feae34]/20 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.uploadExternalPropBtn}</span>
                  </button>

                  {/* Search Input */}
                  <input
                    type="text"
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    placeholder={t.propSearchPlaceholder}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white focus:border-[#2ce8f5] focus:outline-none"
                  />

                  {/* Category Filter Pills */}
                  <div className="flex flex-wrap gap-1">
                    {(['all', 'custom', ...SCENE_PROP_CATEGORIES] as const).map((cat) => {
                      const active = propCategoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          onClick={() => setPropCategoryFilter(cat)}
                          className={`rounded-lg px-2 py-1 text-[10px] font-medium border transition cursor-pointer ${
                            active
                              ? 'border-[#feae34] bg-[#feae34]/20 text-[#fee761]'
                              : 'border-[#242d3d] bg-[#0b0f17] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {t.propCatNames[cat]}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Uploaded Objects Grid (customProps + image assets from Media library) */}
                  {(propCategoryFilter === 'all' || propCategoryFilter === 'custom') && (
                    <>
                      {[
                        ...(project.customProps || []).map((cp) => ({
                          id: cp.id,
                          name: cp.name,
                          imageDataUrl: cp.imageDataUrl,
                          deletable: true,
                        })),
                        ...(project.assets || [])
                          .filter((a) => a.kind === 'image')
                          .map((a) => ({
                            id: `asset_${a.id}`,
                            name: a.name,
                            imageDataUrl: a.dataUrl,
                            deletable: false,
                          })),
                      ]
                        .filter((item) =>
                          item.name.toLowerCase().includes(propSearch.trim().toLowerCase()),
                        )
                        .map((customItem) => (
                          <div
                            key={customItem.id}
                            draggable
                            onDragStart={(e) =>
                              startSceneBoxDrag(e, {
                                kind: 'scene_prop',
                                propType: 'custom',
                                label: customItem.name,
                                customImageDataUrl: customItem.imageDataUrl,
                                customPropId: customItem.id,
                                defaultScale: 1.5,
                              })
                            }
                            onClick={() =>
                              applySceneDrop({
                                kind: 'scene_prop',
                                propType: 'custom',
                                label: customItem.name,
                                customImageDataUrl: customItem.imageDataUrl,
                                customPropId: customItem.id,
                                defaultScale: 1.5,
                              })
                            }
                            className="relative flex items-center gap-2 rounded-xl border border-[#feae34]/40 bg-[#181f2e] p-2 hover:border-[#feae34] cursor-grab active:cursor-grabbing"
                          >
                            <img
                              src={customItem.imageDataUrl}
                              alt={customItem.name}
                              className="h-10 w-10 rounded-lg object-contain bg-black/25 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11px] font-semibold text-white">
                                {customItem.name}
                              </div>
                              <div className="text-[10px] text-[#feae34]">
                                {t.propCatNames.custom}
                              </div>
                            </div>
                            {customItem.deletable && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateProject((prev) => ({
                                    ...prev,
                                    customProps: (prev.customProps || []).filter(
                                      (cp) => cp.id !== customItem.id,
                                    ),
                                  }));
                                }}
                                className="rounded p-1 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        ))}
                    </>
                  )}

                  {/* Categorized Built-in Vector Objects */}
                  {propCategoryFilter !== 'custom' && (
                    <div className="grid grid-cols-2 gap-2">
                      {SCENE_PROP_CATALOG.filter(
                        (p) =>
                          (propCategoryFilter === 'all' || p.category === propCategoryFilter) &&
                          p.label.toLowerCase().includes(propSearch.trim().toLowerCase()),
                      ).map((prop) => (
                        <div
                          key={prop.type}
                          draggable
                          onDragStart={(e) =>
                            startSceneBoxDrag(e, {
                              kind: 'scene_prop',
                              propType: prop.type,
                              label: prop.label,
                              defaultScale: prop.defaultScale,
                            })
                          }
                          onClick={() =>
                            applySceneDrop({
                              kind: 'scene_prop',
                              propType: prop.type,
                              label: prop.label,
                              defaultScale: prop.defaultScale,
                            })
                          }
                          className="flex flex-col items-center gap-1 rounded-xl border border-[#242d3d] bg-[#181f2e] p-2 hover:border-[#feae34] cursor-grab active:cursor-grabbing"
                        >
                          <ScenePropGraphic type={prop.type} size={44} />
                          <span className="text-[10px] text-slate-300 text-center truncate w-full">
                            {propDisplayName(prop.type, prop.label)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {backdropTab === 'characters' && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t.sceneCharsTab}
                  </div>
                  <div className="space-y-1.5">
                    {project.characters.map((ch) => (
                      <div
                        key={ch.id}
                        draggable
                        onDragStart={(e) =>
                          startSceneBoxDrag(e, {
                            kind: 'scene_character',
                            characterId: ch.id,
                            label: ch.name,
                          })
                        }
                        onClick={() =>
                          applySceneDrop({
                            kind: 'scene_character',
                            characterId: ch.id,
                            label: ch.name,
                          })
                        }
                        className="flex items-center gap-2.5 rounded-xl border border-[#242d3d] bg-[#181f2e] p-2 hover:border-[#2ce8f5] cursor-grab active:cursor-grabbing"
                      >
                        <CharacterAvatar character={ch} size={40} className="shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-white">{ch.name}</div>
                          <div className="truncate text-[10px] text-slate-400">{ch.role}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {backdropTab === 'backgrounds' && (
                <div className="space-y-2.5">
                  <button
                    onClick={handleImportBackground}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0099db] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {t.importBackdrop}
                  </button>
                  {backdropImages.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      {backdropImages.map((imgAsset) => (
                        <div
                          key={imgAsset.id}
                          draggable
                          onDragStart={(e) =>
                            startSceneBoxDrag(e, { kind: 'custom_bg', dataUrl: imgAsset.dataUrl })
                          }
                          onClick={() =>
                            applySceneDrop({ kind: 'custom_bg', dataUrl: imgAsset.dataUrl })
                          }
                          className={`rounded-xl border overflow-hidden cursor-pointer ${
                            selected.visualMode === 'custom' &&
                            selected.customImageDataUrl === imgAsset.dataUrl
                              ? 'border-[#2ce8f5] ring-1 ring-[#2ce8f5]'
                              : 'border-[#242d3d] hover:border-slate-500'
                          }`}
                        >
                          <img
                            src={imgAsset.dataUrl}
                            alt={imgAsset.name}
                            className="h-16 w-full object-cover"
                          />
                          <div className="truncate bg-[#181f2e] px-1.5 py-1 text-[10px] text-slate-300">
                            {imgAsset.name}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>

        {/* CENTER VIEWPORT: 2D PIXEL MAP OR BACKDROP */}
        <section className="col-span-12 md:col-span-6 border-r border-[#242d3d] bg-[#0b0f17] p-4 flex flex-col justify-between gap-3 overflow-y-auto">
          {simple ? (
            <div className="text-[11px] text-slate-400">{tl('Выберите фон слева, добавьте персонажей и двигайте их мышкой прямо на картинке.', 'Pick a background on the left, add characters and drag them right on the picture.')}</div>
          ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap rounded-xl border border-[#242d3d] bg-[#131823] p-1 text-xs gap-1">
              <button
                data-subtab="" onClick={() => setEditorMode('tilemap')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                  editorMode === 'tilemap'
                    ? 'bg-[#0099db] text-white font-semibold'
                    : 'text-slate-300'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                {t.tabTilemap}
              </button>
              <button
                data-subtab="" onClick={() => setEditorMode('map3d')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                  editorMode === 'map3d'
                    ? 'bg-[#0099db] text-white font-semibold'
                    : 'text-slate-300'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                {t.tabMap3d}
              </button>
              <button
                data-subtab="" onClick={() => setEditorMode('backdrop')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                  editorMode === 'backdrop'
                    ? 'bg-[#0099db] text-white font-semibold'
                    : 'text-slate-300'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                {t.tabBackdrop}
              </button>
            </div>
            <span
              title={tl('Какая карта будет в игре', 'Which map the game uses')}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${selected.mapDimension === '3d' ? 'border-violet-400/40 bg-violet-500/15 text-violet-200' : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'}`}
            >
              {tl('В игре: ', 'In game: ')}
              {selected.mapDimension === '3d' ? '2.5D / 3D' : tl('2D-карта', '2D map')}
            </span>
          </div>
          )}

          {editorMode === 'map3d' && selected.mapDimension !== '3d' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              <span>
                {tl('Вы редактируете 3D-версию карты, но в игре сейчас используется 2D-карта.', 'You are editing the 3D map, but the game currently uses the 2D map.')}
              </span>
              <button
                onClick={() => updateSelected({ mapDimension: '3d' })}
                className="rounded-lg bg-amber-400 px-3 py-1 font-bold text-slate-950 cursor-pointer"
              >
                {tl('Использовать 3D в игре', 'Use 3D in game')}
              </button>
            </div>
          )}
          {editorMode === 'tilemap' && selected.mapDimension === '3d' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
              <span>{tl('В игре сейчас используется 3D-карта этой сцены.', 'The game currently uses the 3D map of this scene.')}</span>
              <button onClick={() => updateSelected({ mapDimension: '2d' })} className="rounded-lg bg-amber-400 px-3 py-1 font-bold text-slate-950 cursor-pointer">
                {tl('Использовать 2D в игре', 'Use 2D in game')}
              </button>
            </div>
          )}

          {editorMode === 'map3d' ? (
            <div className="flex-1 flex flex-col gap-2 overflow-hidden">
              {/* Top 3D Action Toolbar: Select, Fill, Duplicate, Delete, Overlays */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-[#242d3d] bg-[#131823] px-2.5 py-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    onClick={() => setMap3dTool('select_area')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium cursor-pointer ${
                      map3dTool === 'select_area'
                        ? 'bg-[#0099db] text-white'
                        : 'bg-[#181f2e] text-slate-300 hover:bg-[#242d3d]'
                    }`}
                  >
                    <BoxSelect className="h-3.5 w-3.5" />
                    {t.map3dToolSelectArea}
                  </button>
                  <button
                    onClick={() => setMap3dTool('fill')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium cursor-pointer ${
                      map3dTool === 'fill'
                        ? 'bg-[#0099db] text-white'
                        : 'bg-[#181f2e] text-slate-300 hover:bg-[#242d3d]'
                    }`}
                  >
                    <PaintBucket className="h-3.5 w-3.5" />
                    {t.map3dToolFill}
                  </button>
                  <button
                    onClick={() => setMap3dTool('eraser')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium cursor-pointer ${
                      map3dTool === 'eraser'
                        ? 'bg-[#0099db] text-white'
                        : 'bg-[#181f2e] text-slate-300 hover:bg-[#242d3d]'
                    }`}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    {t.map3dToolEraser}
                  </button>
                  <button
                    onClick={() => setSelected3dObjIds((selected.objects3d || []).map((o) => o.id))}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#181f2e] px-2 py-1 text-slate-300 hover:bg-[#242d3d] cursor-pointer"
                    title={kbd('Ctrl+A')}
                  >
                    <MousePointer className="h-3 w-3" />
                    {t.map3dSelectAllBtn}
                  </button>
                  <button
                    disabled={selected3dObjIds.length === 0}
                    onClick={duplicateSelected3dObjects}
                    title={kbd('Ctrl+D')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium ${
                      selected3dObjIds.length > 0
                        ? 'bg-[#feae34] text-slate-950 cursor-pointer hover:brightness-110'
                        : 'bg-[#181f2e] text-slate-600 cursor-not-allowed'
                    }`}
                  >
                    <Copy className="h-3 w-3" />
                    {t.map3dDuplicateBtn}
                  </button>
                  <button
                    disabled={selected3dObjIds.length === 0 && !map3dSelectRect}
                    onClick={() => {
                      if (selected3dObjIds.length > 0) deleteSelected3dObjects();
                      else clearSelected3dArea();
                    }}
                    title={tl('Удалить (Del)', 'Delete (Del)')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium ${
                      selected3dObjIds.length > 0 || map3dSelectRect
                        ? 'bg-rose-500 text-white cursor-pointer hover:brightness-110'
                        : 'bg-[#181f2e] text-slate-600 cursor-not-allowed'
                    }`}
                  >
                    <Trash2 className="h-3 w-3" />
                    {t.deleteSelectedBtn}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    onClick={() => setLayerVis((v) => ({ ...v, grid: !v.grid }))}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 cursor-pointer ${
                      layerVis.grid
                        ? 'border-[#2ce8f5]/60 bg-[#2ce8f5]/15 text-[#2ce8f5]'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
                    }`}
                  >
                    <Grid2X2 className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => setLayerVis((v) => ({ ...v, collision: !v.collision }))}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 cursor-pointer ${
                      layerVis.collision
                        ? 'border-rose-400/60 bg-rose-500/15 text-rose-300'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
                    }`}
                  >
                    <ShieldAlert className="h-3 w-3" />
                    {t.map3dCollisionsLabel}
                  </button>
                  <button
                    onClick={() => setLayerVis((v) => ({ ...v, triggers: !v.triggers }))}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 cursor-pointer ${
                      layerVis.triggers
                        ? 'border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-300'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    {t.map3dTriggersLabel}
                  </button>
                  <button
                    onClick={clearAll3dMap}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                  >
                    {t.map3dClearSceneBtn}
                  </button>
                </div>
              </div>

              <div ref={map3dWrapRef} className="relative flex-1 rounded-xl border border-[#2ce8f5]/35 overflow-hidden bg-[#060911]">
                {objMenu && (() => {
                  const ru = /[а-я]/i.test(t.map3dControlsHint);
                  void ru;
                  const L = tl;
                  const idSet = new Set(objMenu.ids);
                  const sel = (selected.objects3d || []).filter((o) => idSet.has(o.id));
                  if (!sel.length) return null;
                  const upd = (fn: (o: Map3DObject) => Map3DObject) =>
                    updateSelected({ objects3d: (selected.objects3d || []).map((o) => (idSet.has(o.id) ? fn(o) : o)) });
                  const del = () => {
                    updateSelected({ objects3d: (selected.objects3d || []).filter((o) => !idSet.has(o.id)) });
                    setSelected3dObjIds([]);
                  };
                  const dup = () => {
                    const stamp = Date.now();
                    const clones = sel.map((o, i) => ({ ...o, id: `m3d_dup_${stamp}_${i}`, x: Math.min(selected.gridWidth - 1, o.x + 1), y: Math.min(selected.gridHeight - 1, o.y + 1) }));
                    updateSelected({ objects3d: [...(selected.objects3d || []), ...clones] });
                    setSelected3dObjIds(clones.map((c) => c.id));
                  };
                  const turn = (o: Map3DObject) => {
                    const rotationDeg = ((((o.rotationDeg || 0) + 90) % 360) as 0 | 90 | 180 | 270);
                    return { ...o, rotationDeg, layoutAxis: rotationDeg === 90 || rotationDeg === 270 ? ('vertical' as const) : ('horizontal' as const) };
                  };
                  const first = sel[0];
                  const close = () => setObjMenu(null);
                  const item = (label: string, onClick: () => void, opts: { danger?: boolean; active?: boolean; hint?: string } = {}) => (
                    <button
                      key={label}
                      onClick={() => {
                        onClick();
                        close();
                      }}
                      className={`flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-[11px] cursor-pointer ${
                        opts.danger ? 'text-rose-300 hover:bg-rose-500/20' : opts.active ? 'text-[#2ce8f5] hover:bg-white/10' : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span>{opts.active ? '✓ ' : ''}{label}</span>
                      {opts.hint && <span className="text-[10px] text-slate-500">{opts.hint}</span>}
                    </button>
                  );
                  const sep = (k: string) => <div key={k} className="my-1 h-px bg-white/10" />;
                  const vis = first?.hidden ? 'hidden' : (first?.opacity ?? 1) < 1 ? 'ghost' : 'normal';
                  return (
                    <>
                      <div className="absolute inset-0 z-40" onMouseDown={close} onContextMenu={(e) => { e.preventDefault(); close(); }} />
                      <div
                        className="absolute z-50 w-56 rounded-xl border border-white/15 bg-[#121722]/95 p-1.5 shadow-2xl backdrop-blur"
                        style={{ left: Math.min(objMenu.x, (map3dWrapRef.current?.clientWidth || 800) - 236), top: Math.min(objMenu.y, (map3dWrapRef.current?.clientHeight || 600) - 430) }}
                      >
                        <div className="truncate px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {sel.length > 1 ? L(`Выбрано: ${sel.length}`, `${sel.length} selected`) : first?.label}
                        </div>
                        {item(L('Копировать', 'Copy'), () => setMap3dClipboard(sel), { hint: kbd('Ctrl+C') })}
                        {item(L('Вырезать', 'Cut'), () => { setMap3dClipboard(sel); del(); }, { hint: kbd('Ctrl+X') })}
                        {item(L('Дублировать', 'Duplicate'), dup, { hint: kbd('Ctrl+D') })}
                        {item(L('Удалить', 'Delete'), del, { danger: true, hint: 'Del' })}
                        {sep('s1')}
                        {item(L('Повернуть на 90°', 'Rotate 90°'), () => upd(turn), { hint: 'R' })}
                        {item(L('Поднять на уровень', 'Raise one level'), () => upd((o) => ({ ...o, zLevel: Math.min(6, (o.zLevel || 0) + 1) })), { hint: 'PgUp' })}
                        {item(L('Опустить на уровень', 'Lower one level'), () => upd((o) => ({ ...o, zLevel: Math.max(0, (o.zLevel || 0) - 1) })), { hint: 'PgDn' })}
                        {item(L('Увеличить', 'Scale up'), () => upd((o) => ({ ...o, scale: Math.min(3, +((o.scale || 1) + 0.15).toFixed(2)) })), { hint: '+' })}
                        {item(L('Уменьшить', 'Scale down'), () => upd((o) => ({ ...o, scale: Math.max(0.3, +((o.scale || 1) - 0.15).toFixed(2)) })), { hint: '−' })}
                        {(first?.scale || 1) !== 1 && item(L('Исходный размер', 'Reset size'), () => upd((o) => ({ ...o, scale: 1 })))}
                        {sep('s2')}
                        {item(L('Отбрасывать тень', 'Cast shadow'), () => upd((o) => ({ ...o, noShadow: !first?.noShadow ? true : undefined })), { active: !first?.noShadow })}
                        {item(L('Непроходимый', 'Blocks movement'), () => upd((o) => ({ ...o, solid: first?.solid === false ? undefined : false })), { active: first?.solid !== false })}
                        {sep('s3')}
                        {item(L('Отображение: обычное', 'Display: normal'), () => upd((o) => ({ ...o, hidden: undefined, opacity: undefined })), { active: vis === 'normal' })}
                        {item(L('Отображение: полупрозрачное', 'Display: semi-transparent'), () => upd((o) => ({ ...o, hidden: undefined, opacity: 0.45 })), { active: vis === 'ghost' })}
                        {item(L('Отображение: скрыто', 'Display: hidden'), () => upd((o) => ({ ...o, hidden: true })), { active: vis === 'hidden' })}
                      </div>
                    </>
                  );
                })()}
                <Map3DGL
                  scene={selected}
                  characters={project.characters}
                  topDownEdit={map3dTopDownEdit}
                  cameraYaw={map3dCameraYaw}
                  cameraTiltDeg={map3dTiltDeg}
                  cameraPan={map3dCameraPan}
                  zoomPct={mapZoom}
                  interactive
                  selectedObjectId={selected3dObjId}
                  selectedObjectIds={selected3dObjIds}
                  hoverCell={map3dHoverCell}
                  dragBox={map3dDragBox}
                  selectionBox={map3dSelectRect}
                  previewFootprint={active3dFootprint}
                  ghostObjects={ghost3dObjects}
                  onRightClick={() => rotate3d(90)}
                  onObjectContextMenu={(objId, cx, cy) => {
                    const ids = selected3dObjIds.includes(objId) ? selected3dObjIds : [objId];
                    setSelected3dObjIds(ids);
                    const host = map3dWrapRef.current?.getBoundingClientRect();
                    setObjMenu({ x: cx - (host?.left || 0), y: cy - (host?.top || 0), ids });
                  }}
                  showGrid={layerVis.grid}
                  showCollisions={layerVis.collision}
                  showTriggers={layerVis.triggers}
                  startLabel={t.map3dStartLabel}
                  hintText={t.map3dControlsHint}
                  onCellMouseDown={(x, y) => {
                    if (map3dTool === 'select') {
                      setSelected3dObjIds([]);
                      setMap3dSelectRect(null);
                      return;
                    }
                    setMap3dDragBox({ x1: x, y1: y, x2: x, y2: y });
                  }}
                  onCellMouseEnter={(x, y) => {
                    setMap3dHoverCell({ x, y });
                    setMap3dDragBox((prev) => (prev ? { ...prev, x2: x, y2: y } : null));
                  }}
                  onHoverClear={() => setMap3dHoverCell(null)}
                  onMouseUpStage={() => {
                    if (map3dDragBox) {
                      applyMap3dDragBox(map3dDragBox);
                      setMap3dDragBox(null);
                    }
                  }}
                  onSelectObject={(id, multiToggle) => {
                    if (multiToggle) {
                      setSelected3dObjIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                      );
                    } else {
                      setSelected3dObjIds((prev) => (prev.includes(id) ? prev : [id]));
                    }
                  }}
                  onMoveObject={(objId, nx, ny) => {
                    const target = (selected.objects3d || []).find((o) => o.id === objId);
                    if (!target || (target.x === nx && target.y === ny)) return;
                    const dx = nx - target.x;
                    const dy = ny - target.y;
                    const moveSet = selected3dObjIds.includes(objId)
                      ? new Set(selected3dObjIds)
                      : new Set([objId]);
                    updateSelected({
                      objects3d: (selected.objects3d || []).map((o) =>
                        moveSet.has(o.id)
                          ? {
                              ...o,
                              x: Math.max(0, Math.min(selected.gridWidth - 1, o.x + dx)),
                              y: Math.max(0, Math.min(selected.gridHeight - 1, o.y + dy)),
                            }
                          : o,
                      ),
                    });
                  }}
                  onCameraChange={(patch) => {
                    if (typeof patch.yaw === 'number') setMap3dCameraYaw(patch.yaw);
                    if (typeof patch.tilt === 'number') setMap3dTiltDeg(patch.tilt);
                    if (typeof patch.panX === 'number' || typeof patch.panY === 'number') {
                      setMap3dCameraPan((prev) => ({
                        x: patch.panX ?? prev.x,
                        y: patch.panY ?? prev.y,
                      }));
                    }
                    if (typeof patch.zoom === 'number') setMapZoom(patch.zoom);
                  }}
                />
              </div>

              {map3dSelectRect && (
                <div className="rounded-xl border border-[#2ce8f5]/40 bg-[#2ce8f5]/10 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#2ce8f5]">
                    {t.map3dFillSelectionLabel} ({map3dSelectRect.x1},{map3dSelectRect.y1}) → ({map3dSelectRect.x2},{map3dSelectRect.y2})
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'grass', label: t.tileNames.grass },
                        { id: 'cobble', label: t.tileNames.path },
                        { id: 'water', label: t.tileNames.water },
                        { id: 'floor', label: t.map3dToolFloor },
                        { id: 'raised', label: t.map3dToolRaised },
                        { id: 'wall', label: t.map3dToolWall },
                      ] as const
                    ).map((fb) => (
                      <button
                        key={fb.id}
                        onClick={() => apply3dBrushToRect(map3dSelectRect, fb.id)}
                        className="rounded bg-[#181f2e] px-2 py-0.5 text-[11px] text-slate-200 hover:bg-[#0099db] hover:text-white cursor-pointer"
                      >
                        {fb.label}
                      </button>
                    ))}
                    <button
                      onClick={clearSelected3dArea}
                      className="rounded bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      {t.deleteSelectedBtn}
                    </button>
                    <button
                      onClick={() => setMap3dSelectRect(null)}
                      className="rounded bg-white/10 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {selected3dObjIds.length > 0 && activeMap3dObject && (
                <div className="rounded-xl border border-[#feae34]/40 bg-[#feae34]/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#fee761] truncate">
                    {selected3dObjIds.length > 1
                      ? `${selected3dObjIds.length} ${t.map3dSelectedObjectsLabel}`
                      : `${activeMap3dObject.objectType === 'custom' ? activeMap3dObject.label : t.map3dObjNames[activeMap3dObject.objectType] || activeMap3dObject.label} (${activeMap3dObject.x},${activeMap3dObject.y}) • Z${activeMap3dObject.zLevel} • ${activeMap3dObject.rotationDeg}°`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() =>
                        updateSelected3dObjects((o) => ({ ...o, zLevel: Math.max(0, o.zLevel - 1) }))
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      Z-
                    </button>
                    <button
                      onClick={() =>
                        updateSelected3dObjects((o) => ({
                          ...o,
                          zLevel: Math.min(4, o.zLevel + 1),
                          solid: false,
                        }))
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      Z+
                    </button>
                    <button
                      onClick={() =>
                        updateSelected3dObjects((o) => ({
                          ...o,
                          rotationDeg: (((o.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270),
                          layoutAxis: o.layoutAxis === 'vertical' ? 'horizontal' : 'vertical',
                        }))
                      }
                      className="rounded bg-[#0099db] px-2.5 py-0.5 text-white cursor-pointer"
                    >
                      ↻ 90°
                    </button>
                    <button
                      onClick={() =>
                        updateSelected3dObjects((o) => ({
                          ...o,
                          scale: Math.min(2.6, Number(((o.scale ?? 1) + 0.2).toFixed(1))),
                        }))
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      +
                    </button>
                    <button
                      onClick={() =>
                        updateSelected3dObjects((o) => ({
                          ...o,
                          scale: Math.max(0.5, Number(((o.scale ?? 1) - 0.2).toFixed(1))),
                        }))
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      -
                    </button>
                    <button
                      onClick={duplicateSelected3dObjects}
                      title={kbd('Ctrl+D')}
                      className="inline-flex items-center gap-1 rounded bg-[#feae34] px-2 py-0.5 text-slate-950 font-semibold cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      {t.map3dDuplicateBtn}
                    </button>
                    <button
                      onClick={deleteSelected3dObjects}
                      className="rounded bg-rose-500/25 p-1 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : editorMode === 'tilemap' ? (
            <div className="flex-1 flex flex-col items-center justify-center overflow-auto">
              {mapSelectRect && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#2ce8f5]/40 bg-[#2ce8f5]/10 px-3 py-1.5 text-xs">
                  <span className="text-[#2ce8f5] font-semibold">
                    {t.selectedCountLabel}: ({Math.min(mapSelectRect.x1, mapSelectRect.x2)},{Math.min(mapSelectRect.y1, mapSelectRect.y2)}) → ({Math.max(mapSelectRect.x1, mapSelectRect.x2)},{Math.max(mapSelectRect.y1, mapSelectRect.y2)})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={clearSelectedMapArea}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-110 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      {t.deleteSelectedBtn}
                    </button>
                    <button
                      onClick={() => setMapSelectRect(null)}
                      className="rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}
              <div
                onMouseUp={() => {
                  isPaintingMapRef.current = false;
                  mapSelectStartRef.current = null;
                }}
                onMouseLeave={() => {
                  isPaintingMapRef.current = false;
                  mapSelectStartRef.current = null;
                  setHoverCell(null);
                }}
                style={{
                  minWidth: Math.max(360, selected.gridWidth * Math.round((28 * mapZoom) / 100)),
                }}
                className="relative rounded-xl border border-[#2ce8f5]/35 bg-[#101520] p-2.5 shadow-2xl select-none transition-all"
              >
                <div
                  className="grid relative"
                  style={{
                    gridTemplateColumns: `repeat(${selected.gridWidth}, minmax(0, 1fr))`,
                    gap: layerVis.grid ? '2px' : '0px',
                  }}
                >
                  {selected.tiles.map((tile, index) => {
                    const x = index % selected.gridWidth;
                    const y = Math.floor(index / selected.gridWidth);
                    const inMapSelection =
                      mapSelectRect &&
                      x >= Math.min(mapSelectRect.x1, mapSelectRect.x2) &&
                      x <= Math.max(mapSelectRect.x1, mapSelectRect.x2) &&
                      y >= Math.min(mapSelectRect.y1, mapSelectRect.y2) &&
                      y <= Math.max(mapSelectRect.y1, mapSelectRect.y2);
                    const fgValue = selected.foregroundTiles?.[index] || null;
                    const customFg = fgValue
                      ? customTiles.find((c) => c.id === fgValue)
                      : undefined;
                    const blocked = getCellBlocked(index, tile);
                    const triggerHere = (selected.triggers || []).find(
                      (tr) => tr.x === x && tr.y === y,
                    );
                    const isSpawn = selected.playerSpawn.x === x && selected.playerSpawn.y === y;
                    const npcHere = selected.npcs.find((n) => n.x === x && n.y === y);
                    const npcChar = npcHere
                      ? project.characters.find((c) => c.id === npcHere.characterId)
                      : null;

                    return (
                      <div
                        key={`${x}-${y}`}
                        onMouseDown={() => {
                          if (placingCharId) {
                            placeNpcAt(placingCharId, x, y);
                            setPlacingCharId(null);
                            return;
                          }
                          if (mapTool === 'select') {
                            mapSelectStartRef.current = { x, y };
                            setMapSelectRect({ x1: x, y1: y, x2: x, y2: y });
                            return;
                          }
                          isPaintingMapRef.current = true;
                          applyTileAction(x, y);
                        }}
                        onMouseEnter={() => {
                          setHoverCell({ x, y, tile });
                          if (mapTool === 'select' && mapSelectStartRef.current) {
                            setMapSelectRect({
                              x1: mapSelectStartRef.current.x,
                              y1: mapSelectStartRef.current.y,
                              x2: x,
                              y2: y,
                            });
                            return;
                          }
                          if (
                            isPaintingMapRef.current &&
                            (mapTool === 'pen' || mapTool === 'eraser')
                          ) {
                            applyTileAction(x, y);
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverTileIdx(index);
                        }}
                        onDragLeave={() => setDragOverTileIdx(null)}
                        onDrop={(e) => handleDropOnTile(e, x, y)}
                        className={`aspect-square relative cursor-crosshair overflow-hidden transition ${
                          inMapSelection
                            ? 'ring-2 ring-[#2ce8f5] bg-[#2ce8f5]/25 z-10'
                            : dragOverTileIdx === index
                            ? 'ring-2 ring-[#2ce8f5] scale-105 z-10'
                            : 'hover:brightness-125'
                        }`}
                      >
                        {layerVis.ground && <PixelTileSvg type={tile} />}

                        {/* Foreground Object Layer (sits on top of ground!) */}
                        {layerVis.foreground && fgValue && (
                          <div className="pointer-events-none absolute inset-0">
                            {customFg ? (
                              <img
                                src={customFg.imageDataUrl}
                                alt={customFg.name}
                                className="h-full w-full object-contain"
                                style={{ imageRendering: 'pixelated' }}
                              />
                            ) : (
                              <PixelTileSvg type={fgValue as TileType} />
                            )}
                          </div>
                        )}

                        {layerVis.collision && blocked && (
                          // strong tint only while editing barriers; otherwise a faint outline so tiles look like they do in the game
                          <div
                            className={`pointer-events-none absolute inset-0 ${
                              activeLayer === 'collision' || mapTool === 'collision'
                                ? 'bg-rose-500/25 border border-rose-400/50'
                                : 'border border-dashed border-rose-400/25'
                            }`}
                          />
                        )}

                        {layerVis.triggers && triggerHere && (
                          <div
                            draggable
                            onDragStart={(e) =>
                              startMapDrag(e, { kind: 'trigger_move', triggerId: triggerHere.id })
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTriggerId(triggerHere.id);
                              setSelectedNpcId(null);
                            }}
                            title={triggerHere.label}
                            className={`absolute top-0.5 right-0.5 h-3.5 w-3.5 rounded-full border border-white/70 flex items-center justify-center text-[8px] font-black shadow cursor-grab ${
                              triggerHere.id === selectedTriggerId
                                ? 'bg-[#2ce8f5] text-slate-950 scale-110'
                                : triggerTypeList(t).find((x) => x.type === triggerHere.type)?.bg || 'bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {triggerTypeList(t).find((x) => x.type === triggerHere.type)?.glyph || '!'}
                          </div>
                        )}

                        {isSpawn && (
                          <div
                            draggable
                            onDragStart={(e) => startMapDrag(e, { kind: 'spawn_move' })}
                            className="absolute bottom-0.5 left-0.5 rounded bg-[#feae34] px-1 text-[8px] font-black text-slate-950 shadow cursor-grab"
                          >
                            START
                          </div>
                        )}

                        {npcHere && npcChar && (
                          <div
                            draggable
                            onDragStart={(e) =>
                              startMapDrag(e, { kind: 'npc_move', npcId: npcHere.id })
                            }
                            onMouseDown={(e) => {
                              if (mapTool === 'cursor') {
                                e.stopPropagation();
                                setSelectedNpcId(npcHere.id);
                                setSelectedTriggerId(null);
                              }
                            }}
                            className={`absolute inset-0 flex items-center justify-center cursor-grab ${
                              npcHere.id === selectedNpcId ? 'ring-2 ring-[#2ce8f5] bg-[#2ce8f5]/15' : 'bg-black/20'
                            }`}
                          >
                            <PixelSpriteCanvas
                              grid={ensureCharacterAnimations(npcChar).idle[0]}
                              size={26}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {layerVis.lighting && selected.lightingTint && (selected.lightingOpacity || 0) > 0 && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-xl"
                    style={{
                      backgroundColor: selected.lightingTint,
                      opacity: selected.lightingOpacity || 0,
                    }}
                  />
                )}
              </div>
            </div>
          ) : (
            /* Backdrop Drawing Toolbar & Stage */
            <div className="flex-1 flex flex-col gap-2.5">
              <div className="rounded-xl border border-[#242d3d] bg-[#131823] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className={`${simple && selected.visualMode !== 'painted' ? 'hidden' : 'flex'} rounded-lg border border-[#242d3d] bg-[#0d1117] p-0.5 text-xs`}>
                      <button
                        onClick={() => updateSelected({ visualMode: 'atmosphere' })}
                        className={`rounded-md px-2.5 py-1 cursor-pointer ${
                          selected.visualMode !== 'painted'
                            ? 'bg-[#0099db] text-white font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        Canvas
                      </button>
                      <button
                        onClick={() => updateSelected({ visualMode: 'painted' })}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 cursor-pointer ${
                          selected.visualMode === 'painted'
                            ? 'bg-[#0099db] text-white font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        <Brush className="h-3 w-3" />
                        {t.toolPen}
                      </button>
                    </div>
                    {selected.visualMode !== 'painted' && !simple && (
                      <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <BoxSelect className="h-3.5 w-3.5 text-[#2ce8f5]" />
                        {t.dragMarqueeHint}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {totalSelectedCount > 0 && (
                      <button
                        onClick={deleteSelectedBackdropItems}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.deleteSelectedBtn} ({totalSelectedCount})
                      </button>
                    )}
                    {((selected.placedProps?.length || 0) > 0 ||
                      (selected.placedCharacters?.length || 0) > 0) &&
                      selected.visualMode !== 'painted' && (
                        <button
                          onClick={() => {
                            updateSelected({ placedProps: [], placedCharacters: [] });
                            setSelectedPropIds([]);
                            setSelectedCharIds([]);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                        >
                          {t.clearAllObjectsBtn}
                        </button>
                      )}
                    <button
                      onClick={clearOrResetBackdrop}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.deleteBackdrop}
                    </button>
                  </div>
                </div>

                {selected.visualMode === 'painted' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#242d3d]">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'pen', label: t.toolPen, icon: <Pencil className="h-3 w-3" /> },
                          { id: 'bucket', label: t.toolBucket, icon: <PaintBucket className="h-3 w-3" /> },
                          { id: 'picker', label: t.toolPicker, icon: <Droplet className="h-3 w-3" /> },
                          { id: 'eraser', label: t.toolEraser, icon: <Eraser className="h-3 w-3" /> },
                        ] as { id: PaintTool; label: string; icon: React.ReactNode }[]
                      ).map((tool) => (
                        <button
                          key={tool.id}
                          onClick={() => setPaintTool(tool.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] cursor-pointer ${
                            paintTool === tool.id
                              ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white'
                              : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                          }`}
                        >
                          {tool.icon}
                          {tool.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="text-slate-400">{t.brushNib}:</span>
                      <input
                        type="range"
                        min="4"
                        max="40"
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                        className="w-20 accent-[#2ce8f5]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1 w-full pt-1">
                      {ENDESGA_32.slice(0, 16).map((c) => (
                        <button
                          key={c}
                          onClick={() => {
                            setBrushColor(c);
                            if (paintTool === 'eraser') setPaintTool('pen');
                          }}
                          className={`h-5 w-5 rounded border cursor-pointer ${
                            brushColor === c ? 'border-white ring-1 ring-[#2ce8f5]' : 'border-black/40'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {selected.visualMode === 'painted' ? (
                <canvas
                  ref={canvasRef}
                  width={800}
                  height={450}
                  onMouseDown={(e) => {
                    isDrawingBackdropRef.current = true;
                    handleBackdropCanvasPointer(e, true);
                  }}
                  onMouseMove={(e) => {
                    if (isDrawingBackdropRef.current && (paintTool === 'pen' || paintTool === 'eraser')) {
                      handleBackdropCanvasPointer(e, false);
                    }
                  }}
                  onMouseUp={() => {
                    isDrawingBackdropRef.current = false;
                    if (canvasRef.current && paintTool !== 'picker') {
                      updateSelected({ paintedDataUrl: canvasRef.current.toDataURL('image/png') });
                    }
                  }}
                  className="w-full aspect-video rounded-xl border border-[#242d3d] cursor-crosshair bg-[#0d1117]"
                />
              ) : (
                <div
                  ref={stageRef}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOverBackdrop(true);
                  }}
                  onDragLeave={() => setIsDragOverBackdrop(false)}
                  onDrop={handleDropOnBackdrop}
                  onMouseDown={handleBackdropMouseDown}
                  onMouseMove={handleBackdropMouseMove}
                  onMouseUp={handleBackdropMouseUp}
                  onMouseLeave={handleBackdropMouseUp}
                  className={`relative w-full aspect-video rounded-xl overflow-hidden border-2 shadow-2xl select-none cursor-crosshair transition ${
                    isDragOverBackdrop ? 'border-dashed border-[#2ce8f5]' : 'border-[#242d3d]'
                  }`}
                >
                  <SceneBackdrop scene={selected} hidePlacedProps className="h-full w-full" />

                  {layerVis.foreground &&
                    (selected.placedProps || []).map((prop) => {
                      const isSel = selectedPropIds.includes(prop.id);
                      return (
                        <div
                          key={prop.id}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (!e.shiftKey && !isSel) {
                              setSelectedPropIds([prop.id]);
                              setSelectedCharIds([]);
                            } else if (e.shiftKey) {
                              setSelectedPropIds((prev) =>
                                prev.includes(prop.id)
                                  ? prev.filter((id) => id !== prop.id)
                                  : [...prev, prop.id],
                              );
                            }
                            const pt = getStagePercent(e);
                            dragMoveRef.current = { lastXPct: pt.xPct, lastYPct: pt.yPct };
                          }}
                          style={{
                            left: `${prop.xPct}%`,
                            top: `${prop.yPct}%`,
                            transform: `translate(-50%, -50%) scale(${prop.scale})`,
                          }}
                          className={`absolute cursor-move rounded-lg p-1 ${
                            isSel
                              ? 'ring-2 ring-[#feae34] bg-black/35'
                              : 'hover:ring-1 hover:ring-white/40'
                          }`}
                        >
                          <ScenePropGraphic
                            type={prop.propType}
                            customImageDataUrl={prop.customImageDataUrl}
                            size={96}
                          />
                        </div>
                      );
                    })}

                  {layerVis.foreground &&
                    (selected.placedCharacters || []).map((sc) => {
                      const charObj = project.characters.find((c) => c.id === sc.characterId);
                      if (!charObj) return null;
                      const isSel = selectedCharIds.includes(sc.id);
                      return (
                        <div
                          key={sc.id}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (!e.shiftKey && !isSel) {
                              setSelectedCharIds([sc.id]);
                              setSelectedPropIds([]);
                            } else if (e.shiftKey) {
                              setSelectedCharIds((prev) =>
                                prev.includes(sc.id)
                                  ? prev.filter((id) => id !== sc.id)
                                  : [...prev, sc.id],
                              );
                            }
                            const pt = getStagePercent(e);
                            dragMoveRef.current = { lastXPct: pt.xPct, lastYPct: pt.yPct };
                          }}
                          style={{
                            left: `${sc.xPct}%`,
                            top: `${sc.yPct}%`,
                            height: `${vnKit.PLACED_H * (sc.scale || 1)}%`,
                            transform: 'translate(-50%, -50%)',
                            filter: 'drop-shadow(0 6px 10px rgba(0,0,0,.35))',
                          }}
                          className={`absolute z-[2] cursor-move rounded-md ${
                            isSel
                              ? 'outline outline-2 outline-offset-2 outline-[#2ce8f5]'
                              : 'hover:outline hover:outline-1 hover:outline-white/50'
                          }`}
                          dangerouslySetInnerHTML={{
                            __html: vnKit.sprite(vnPortraitHtml(charObj, sc.expression || charObj.defaultExpression)),
                          }}
                        />
                      );
                    })}

                  {/* Active Marquee Selection Box */}
                  {marqueeRect && (
                    <div
                      className="pointer-events-none absolute z-30 border-2 border-dashed border-[#2ce8f5] bg-[#2ce8f5]/15"
                      style={{
                        left: `${marqueeRect.x1}%`,
                        top: `${marqueeRect.y1}%`,
                        width: `${marqueeRect.x2 - marqueeRect.x1}%`,
                        height: `${marqueeRect.y2 - marqueeRect.y1}%`,
                      }}
                    />
                  )}
                </div>
              )}

              {activeProp && selected.visualMode !== 'painted' && (
                <div className="rounded-xl border border-[#feae34]/40 bg-[#feae34]/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#fee761] truncate">{propDisplayName(activeProp.propType, activeProp.label)}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-300">{t.propSizeLabel}:</span>
                    <button
                      onClick={() =>
                        updateSelected({
                          placedProps: (selected.placedProps || []).map((p) =>
                            p.id === activeProp.id
                              ? { ...p, scale: Math.max(0.3, Number((p.scale - 0.15).toFixed(2))) }
                              : p,
                          ),
                        })
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="range"
                      min={0.3}
                      max={4.0}
                      step={0.1}
                      value={activeProp.scale}
                      onChange={(e) =>
                        updateSelected({
                          placedProps: (selected.placedProps || []).map((p) =>
                            p.id === activeProp.id ? { ...p, scale: Number(e.target.value) } : p,
                          ),
                        })
                      }
                      className="w-24 accent-[#feae34]"
                    />
                    <span className="w-9 text-right font-mono">{activeProp.scale.toFixed(1)}x</span>
                    <button
                      onClick={() =>
                        updateSelected({
                          placedProps: (selected.placedProps || []).map((p) =>
                            p.id === activeProp.id
                              ? { ...p, scale: Math.min(4.0, Number((p.scale + 0.15).toFixed(2))) }
                              : p,
                          ),
                        })
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      +
                    </button>
                    {activeProp.customImageDataUrl && (
                      <button
                        data-prop-cutout=""
                        onClick={() => setPropCutoutId(activeProp.id)}
                        title={tl('Убрать фон у картинки, чтобы объект стоял прямо в сцене', 'Remove the picture background so the object sits in the scene')}
                        className="rounded border border-[#ff6ab0]/50 bg-[#ff6ab0]/10 px-2 py-0.5 text-[11px] text-[#ffc2e0] hover:bg-[#ff6ab0]/20 cursor-pointer"
                      >
                        ✂ {tl('Вырезать фон', 'Cut out background')}
                      </button>
                    )}
                    {activeProp.customPropId && (project.customProps || []).find((c) => c.id === activeProp.customPropId)?.originalDataUrl && (
                      <button
                        onClick={() => setPropImage(activeProp, (project.customProps || []).find((c) => c.id === activeProp.customPropId)!.originalDataUrl!, true)}
                        title={tl('Вернуть оригинал', 'Restore original')}
                        className="rounded border border-[#242d3d] bg-white/5 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                      >
                        ↺
                      </button>
                    )}
                    <button
                      onClick={deleteSelectedBackdropItems}
                      className="rounded bg-rose-500/20 p-1 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
              {propCutoutId && (() => {
                const pr = (selected.placedProps || []).find((p) => p.id === propCutoutId);
                const def = pr?.customPropId ? (project.customProps || []).find((c) => c.id === pr.customPropId) : undefined;
                const src = def?.originalDataUrl || pr?.customImageDataUrl;
                if (!pr || !src) return null;
                return (
                  <CutoutEditor
                    original={src}
                    ru={getUiLang() === 'ru'}
                    onClose={() => setPropCutoutId(null)}
                    onApply={(url) => {
                      setPropImage(pr, url, false);
                      setPropCutoutId(null);
                    }}
                  />
                );
              })()}

              {activeStageChar && selected.visualMode !== 'painted' && (
                <div className="rounded-xl border border-[#2ce8f5]/40 bg-[#2ce8f5]/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#2ce8f5]">{activeStageChar.label}</span>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={activeStageChar.expression || 'neutral'}
                      onChange={(e) =>
                        updateSelected({
                          placedCharacters: (selected.placedCharacters || []).map((c) =>
                            c.id === activeStageChar.id
                              ? { ...c, expression: e.target.value as CharacterExpression }
                              : c,
                          ),
                        })
                      }
                      className="rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-0.5 text-[11px] text-white"
                    >
                      {(['neutral', 'happy', 'sad', 'angry', 'surprised'] as CharacterExpression[]).map(
                        (exp) => (
                          <option key={exp} value={exp}>
                            {t.expressionNames[exp]}
                          </option>
                        ),
                      )}
                    </select>
                    <button
                      onClick={() =>
                        updateSelected({
                          placedCharacters: (selected.placedCharacters || []).map((c) =>
                            c.id === activeStageChar.id
                              ? { ...c, scale: Math.max(0.5, Number((c.scale - 0.15).toFixed(2))) }
                              : c,
                          ),
                        })
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      -
                    </button>
                    <span>{activeStageChar.scale.toFixed(1)}x</span>
                    <button
                      onClick={() =>
                        updateSelected({
                          placedCharacters: (selected.placedCharacters || []).map((c) =>
                            c.id === activeStageChar.id
                              ? { ...c, scale: Math.min(2.4, Number((c.scale + 0.15).toFixed(2))) }
                              : c,
                          ),
                        })
                      }
                      className="rounded bg-white/10 px-2 py-0.5 cursor-pointer"
                    >
                      +
                    </button>
                    <button
                      onClick={deleteSelectedBackdropItems}
                      className="rounded bg-rose-500/20 p-1 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* RIGHT PANEL: CLEAN SCENE PROPERTIES, START X/Y, BIOME, TRIGGERS & NPCS */}
        <aside className="col-span-12 md:col-span-3 bg-[#121722] p-4 overflow-y-auto space-y-4">
          {/* Scene Name, Music, Entry & Start Coordinates */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.sceneNameLabel}
            </div>
            <input
              type="text"
              value={selected.name}
              onChange={(e) => updateSelected({ name: e.target.value })}
              className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs text-white"
            />
            <label className="block space-y-1 text-[11px]">
              <span className="flex items-center gap-1.5 text-[#63c74d] font-medium">
                <Music className="h-3.5 w-3.5" />
                {t.sceneMusicLabel}
              </span>
              <select
                value={selected.musicTrackId || ''}
                onChange={(e) => updateSelected({ musicTrackId: e.target.value || undefined })}
                className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-2 text-xs text-white"
              >
                <option value="">{t.noMusic}</option>
                {project.musicTracks.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>

            {/* Start Point X / Y */}
            {!simple && (
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#fee761]">{t.startPointTitle}</span>
                <button
                  onClick={() => setMapTool('spawn')}
                  className="text-[10px] text-[#2ce8f5] hover:underline cursor-pointer"
                >
                  {t.setSpawn}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-400">X:</span>
                  <input
                    type="number"
                    min={0}
                    max={selected.gridWidth - 1}
                    value={selected.playerSpawn.x}
                    onChange={(e) =>
                      updateSelected({
                        playerSpawn: {
                          ...selected.playerSpawn,
                          x: Math.max(0, Math.min(selected.gridWidth - 1, Number(e.target.value) || 0)),
                        },
                      })
                    }
                    className="w-full rounded border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-white"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-400">Y:</span>
                  <input
                    type="number"
                    min={0}
                    max={selected.gridHeight - 1}
                    value={selected.playerSpawn.y}
                    onChange={(e) =>
                      updateSelected({
                        playerSpawn: {
                          ...selected.playerSpawn,
                          y: Math.max(0, Math.min(selected.gridHeight - 1, Number(e.target.value) || 0)),
                        },
                      })
                    }
                    className="w-full rounded border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-white"
                  />
                </label>
              </div>
            </div>
            )}
          </div>

          {simple && (
            <div data-simple-usage="" className="space-y-1.5 border-t border-[#242d3d] pt-3 text-[11px]">
              <div className="font-bold uppercase tracking-wider text-slate-400">{tl('Где используется', 'Where it is used')}</div>
              {project.plotNodes.filter((n) => n.sceneId === selected.id || n.targetSceneId === selected.id).length === 0 ? (
                <div className="text-slate-500">{tl('Пока ни в одном шаге. В сюжете выберите эту сцену в поле «Сцена кадра».', 'Not in any step yet. In the story, pick this scene in the “Frame scene” field.')}</div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {project.plotNodes
                    .filter((n) => n.sceneId === selected.id || n.targetSceneId === selected.id)
                    .slice(0, 12)
                    .map((n) => (
                      <span key={n.id} className="rounded-md border border-[#242d3d] bg-[#181f2e] px-1.5 py-0.5 text-slate-300">{n.title || n.type}</span>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Localized Biome & Lighting Presets */}
          {!simple && (
          <div className="space-y-1.5 border-t border-[#242d3d] pt-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.stepBiomePreset}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {BIOME_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  onClick={() => applySceneDrop({ kind: 'atmosphere', presetKey: preset.key })}
                  className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#181f2e] px-2 py-1.5 text-[11px] text-slate-200 hover:border-[#2ce8f5]/60 cursor-pointer"
                >
                  <span
                    className="h-3 w-3 rounded-full shrink-0 border border-white/20"
                    style={{
                      background: `linear-gradient(180deg, ${preset.skyTop}, ${preset.skyBottom})`,
                    }}
                  />
                  <span className="truncate">{t.biomeNames[preset.key]}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-1.5 text-[11px]">
              <span className="text-slate-300">{t.lightingColor}:</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={selected.lightingTint || '#38bdf8'}
                  onChange={(e) => updateSelected({ lightingTint: e.target.value })}
                  className="h-5 w-7 cursor-pointer bg-transparent"
                />
                <input
                  type="range"
                  min="0"
                  max="0.45"
                  step="0.05"
                  value={selected.lightingOpacity || 0}
                  onChange={(e) => updateSelected({ lightingOpacity: Number(e.target.value) })}
                  className="w-16 accent-[#2ce8f5]"
                />
              </div>
            </div>
          </div>
          )}

          {/* Episode Textbox Override */}
          <div className="space-y-2 border-t border-[#242d3d] pt-3 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-slate-400">
                {t.uiEpisodeBoxOverride}
              </span>
              {(selected.dialogueBoxColorOverride ||
                selected.dialogueBorderColorOverride ||
                selected.dialogueTextColorOverride ||
                selected.dialoguePositionOverride) && (
                <button
                  onClick={() =>
                    updateSelected({
                      dialogueBoxColorOverride: undefined,
                      dialogueBorderColorOverride: undefined,
                      dialogueTextColorOverride: undefined,
                      dialoguePositionOverride: undefined,
                    })
                  }
                  className="text-[10px] text-rose-300 hover:underline cursor-pointer"
                >
                  {t.uiClearArt}
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 flex items-center justify-between">
                <span className="text-slate-400">BG</span>
                <input
                  type="color"
                  value={selected.dialogueBoxColorOverride || project.dialogueBoxColor || '#090d18'}
                  onChange={(e) => updateSelected({ dialogueBoxColorOverride: e.target.value })}
                  className="h-5 w-6 bg-transparent cursor-pointer"
                />
              </label>
              <label className="rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 flex items-center justify-between">
                <span className="text-slate-400">{t.uiBorderColorLabel.split(' ')[0]}</span>
                <input
                  type="color"
                  value={selected.dialogueBorderColorOverride || '#2ce8f5'}
                  onChange={(e) => updateSelected({ dialogueBorderColorOverride: e.target.value })}
                  className="h-5 w-6 bg-transparent cursor-pointer"
                />
              </label>
              <select
                value={selected.dialoguePositionOverride || ''}
                onChange={(e) =>
                  updateSelected({
                    dialoguePositionOverride: (e.target.value || undefined) as
                      | DialogueBoxPosition
                      | undefined,
                  })
                }
                className="rounded-lg border border-[#242d3d] bg-[#181f2e] px-1.5 py-1 text-white text-[10px]"
              >
                <option value="">{tl('Авто', 'Auto')}</option>
                {(['bottom', 'top', 'center'] as DialogueBoxPosition[]).map((pos) => (
                  <option key={pos} value={pos}>
                    {t.uiTextboxPositions[pos]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Triggers Inspector */}
          {!simple && (selected.triggers || []).length > 0 && (
            <div className="space-y-2 border-t border-[#242d3d] pt-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#feae34]">
                {t.triggersTitle} ({(selected.triggers || []).length})
              </div>
              {(selected.triggers || []).map((tr) => {
                const isSel = tr.id === selectedTriggerId;
                return (
                  <div
                    key={tr.id}
                    onClick={() => setSelectedTriggerId(tr.id)}
                    className={`rounded-xl border p-2.5 space-y-1.5 text-[11px] cursor-pointer ${
                      isSel
                        ? 'border-[#2ce8f5] bg-[#182334]'
                        : 'border-[#242d3d] bg-[#181f2e]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {tr.label} ({tr.x},{tr.y})
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSelected({
                            triggers: (selected.triggers || []).filter((item) => item.id !== tr.id),
                          });
                        }}
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <select
                      value={tr.type}
                      onChange={(e) =>
                        updateSelected({
                          triggers: (selected.triggers || []).map((item) =>
                            item.id === tr.id
                              ? { ...item, type: e.target.value as MapTriggerType }
                              : item,
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                    >
                      {triggerTypeList(t).map((o) => (
                        <option key={o.type} value={o.type}>
                          {o.label}
                        </option>
                      ))}
                    </select>

                    <LogicTriggerFields
                      project={project}
                      tr={tr}
                      onChange={(patch) =>
                        updateSelected({
                          triggers: (selected.triggers || []).map((item) => (item.id === tr.id ? { ...item, ...patch } : item)),
                        })
                      }
                    />

                    {tr.type === 'portal' && (
                      <select
                        value={tr.targetSceneId || ''}
                        onChange={(e) =>
                          updateSelected({
                            triggers: (selected.triggers || []).map((item) =>
                              item.id === tr.id
                                ? { ...item, targetSceneId: e.target.value }
                                : item,
                            ),
                          })
                        }
                        className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                      >
                        {project.scenes.map((s) => (
                          <option key={s.id} value={s.id}>
                            → {s.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {tr.type === 'proximity_dialogue' && (
                      <select
                        value={tr.targetNodeId || ''}
                        onChange={(e) =>
                          updateSelected({
                            triggers: (selected.triggers || []).map((item) =>
                              item.id === tr.id
                                ? { ...item, targetNodeId: e.target.value }
                                : item,
                            ),
                          })
                        }
                        className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                      >
                        {project.plotNodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            → {n.title}
                          </option>
                        ))}
                      </select>
                    )}

                    {tr.type === 'pickup_chest' && (
                      <div className="space-y-1.5">
                        <UnifiedVarSelect
                          project={project}
                          t={t}
                          value={tr.rewardVarId || ''}
                          emptyLabel="--"
                          onChange={(vid) => {
                            const vDef = findUnifiedVar(project, vid);
                            updateSelected({
                              triggers: (selected.triggers || []).map((item) =>
                                item.id === tr.id
                                  ? {
                                      ...item,
                                      rewardVarId: vid || undefined,
                                      rewardOp: vDef?.type === 'number' ? 'add' : 'set',
                                      rewardValue: vDef?.type === 'number' ? '1' : 'true',
                                    }
                                  : item,
                              ),
                            });
                          }}
                          className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                        />
                        {tr.rewardVarId && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <VariableOpSelect
                              t={t}
                              value={tr.rewardOp || (findUnifiedVar(project, tr.rewardVarId)?.type === 'number' ? 'add' : 'set')}
                              varType={findUnifiedVar(project, tr.rewardVarId)?.type || 'text'}
                              onChange={(op) =>
                                updateSelected({
                                  triggers: (selected.triggers || []).map((item) =>
                                    item.id === tr.id ? { ...item, rewardOp: op } : item,
                                  ),
                                })
                              }
                              className="rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                            />
                            <input
                              type="text"
                              value={tr.rewardValue || 'true'}
                              onChange={(e) =>
                                updateSelected({
                                  triggers: (selected.triggers || []).map((item) =>
                                    item.id === tr.id
                                      ? { ...item, rewardValue: e.target.value }
                                      : item,
                                  ),
                                })
                              }
                              className="rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                            />
                          </div>
                        )}
                        {(project.items || []).length > 0 && (
                          <select
                            value={tr.rewardItemId || ''}
                            onChange={(e) =>
                              updateSelected({
                                triggers: (selected.triggers || []).map((item) =>
                                  item.id === tr.id
                                    ? { ...item, rewardItemId: e.target.value || undefined }
                                    : item,
                                ),
                              })
                            }
                            className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                          >
                            <option value="">{t.rewardItemLabel}: --</option>
                            {(project.items || []).map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.icon} {it.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-[10px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(tr.once)}
                        onChange={(e) =>
                          updateSelected({
                            triggers: (selected.triggers || []).map((item) =>
                              item.id === tr.id ? { ...item, once: e.target.checked } : item,
                            ),
                          })
                        }
                      />
                      {t.onceOnly}
                    </label>
                  </div>
                );
              })}
            </div>
          )}

          {/* NPCs & Conditions */}
          {!simple && selected.npcs.length > 0 && (
            <div className="space-y-2 border-t border-[#242d3d] pt-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.placedNpcsDialogue}
              </div>
              {selected.npcs.map((npc) => {
                const isSel = npc.id === selectedNpcId;
                return (
                  <div
                    key={npc.id}
                    onClick={() => setSelectedNpcId(npc.id)}
                    className={`rounded-xl border p-2.5 space-y-1.5 text-[11px] cursor-pointer ${
                      isSel
                        ? 'border-[#2ce8f5] bg-[#182334]'
                        : 'border-[#242d3d] bg-[#181f2e]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {npc.label} ({npc.x},{npc.y})
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSelected({
                            npcs: selected.npcs.filter((n) => n.id !== npc.id),
                          });
                        }}
                        className="text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>

                    <select
                      value={npc.startNodeId}
                      onChange={(e) =>
                        updateSelected({
                          npcs: selected.npcs.map((n) =>
                            n.id === npc.id ? { ...n, startNodeId: e.target.value } : n,
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-slate-200"
                    >
                      {project.plotNodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title}
                        </option>
                      ))}
                    </select>

                    <div className="space-y-1.5">
                      <UnifiedVarSelect
                        project={project}
                        t={t}
                        value={npc.conditionVarId || ''}
                        emptyLabel={t.noCondition}
                        prefixLabel={t.ifFlagEquals}
                        onChange={(vidRaw) => {
                          const vid = vidRaw || undefined;
                          const vObj = findUnifiedVar(project, vid);
                          updateSelected({
                            npcs: selected.npcs.map((n) =>
                              n.id === npc.id
                                ? {
                                    ...n,
                                    conditionVarId: vid,
                                    conditionOp: vObj?.type === 'number' ? 'gte' : 'eq',
                                    conditionValue: vObj?.type === 'number' ? '1' : 'true',
                                  }
                                : n,
                            ),
                          });
                        }}
                        className="w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-slate-300"
                      />
                      {npc.conditionVarId && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <ConditionOpSelect
                            t={t}
                            value={npc.conditionOp || 'eq'}
                            isBoolean={findUnifiedVar(project, npc.conditionVarId)?.type === 'boolean'}
                            onChange={(op) =>
                              updateSelected({
                                npcs: selected.npcs.map((n) =>
                                  n.id === npc.id ? { ...n, conditionOp: op } : n,
                                ),
                              })
                            }
                            className="rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                          />
                          <input
                            type="text"
                            value={npc.conditionValue || 'true'}
                            onChange={(e) =>
                              updateSelected({
                                npcs: selected.npcs.map((n) =>
                                  n.id === npc.id ? { ...n, conditionValue: e.target.value } : n,
                                ),
                              })
                            }
                            className="rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* BOTTOM BAR: MAP SIZE + ZOOM + GRID + LIVE CURSOR (X, Y) */}
      {!simple && (
      <div className="shrink-0 border-t border-[#242d3d] bg-[#101520] px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400">{t.mapSizeLabel}:</span>
            <input
              type="number"
              min={4}
              max={80}
              value={selected.gridWidth}
              onChange={(e) => resizeMap(Number(e.target.value) || 14, selected.gridHeight)}
              className="w-12 rounded border border-[#242d3d] bg-[#181f2e] px-1.5 py-0.5 text-center text-xs text-white"
            />
            <span>×</span>
            <input
              type="number"
              min={4}
              max={80}
              value={selected.gridHeight}
              onChange={(e) => resizeMap(selected.gridWidth, Number(e.target.value) || 9)}
              className="w-12 rounded border border-[#242d3d] bg-[#181f2e] px-1.5 py-0.5 text-center text-xs text-white"
            />
            {[
              [10, 8],
              [14, 9],
              [24, 16],
              [40, 28],
            ].map(([pw, ph]) => (
              <button
                key={`${pw}x${ph}`}
                onClick={() => resizeMap(pw, ph)}
                className={`rounded border px-1.5 py-0.5 text-[10px] cursor-pointer ${
                  selected.gridWidth === pw && selected.gridHeight === ph
                    ? 'border-[#2ce8f5] bg-[#2ce8f5]/20 text-[#2ce8f5]'
                    : 'border-[#242d3d] bg-[#181f2e] text-slate-400 hover:text-white'
                }`}
              >
                {pw}×{ph}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 border-l border-[#242d3d] pl-3">
            <span className="text-slate-400">{t.zoomLabel}:</span>
            <button
              onClick={() => setMapZoom((z) => Math.max(40, z - 15))}
              className="rounded border border-[#242d3d] bg-[#181f2e] px-2 py-0.5 cursor-pointer"
            >
              -
            </button>
            <span className="w-10 text-center">{mapZoom}%</span>
            <button
              onClick={() => setMapZoom((z) => Math.min(200, z + 15))}
              className="rounded border border-[#242d3d] bg-[#181f2e] px-2 py-0.5 cursor-pointer"
            >
              +
            </button>
          </div>

          <button
            onClick={() => setLayerVis((l) => ({ ...l, grid: !l.grid }))}
            className={`rounded border px-2.5 py-0.5 cursor-pointer ${
              layerVis.grid
                ? 'border-[#2ce8f5]/50 bg-[#2ce8f5]/15 text-[#2ce8f5]'
                : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
            }`}
          >
            {t.gridLabel}
          </button>
        </div>

        <div className="font-mono text-xs text-[#2ce8f5]">
          {hoverCell
            ? `X: ${hoverCell.x}  Y: ${hoverCell.y}  (${t.tileNames[hoverCell.tile]})`
            : `X: —  Y: —`}
        </div>
      </div>
      )}
      {workshop.open && (
        <ObjectWorkshop
          project={project}
          onUpdateProject={onUpdateProject}
          initialId={workshop.id}
          onClose={() => setWorkshop({ open: false })}
          onPlace={(m) => {
            setActive3dObjType('custom');
            setActive3dObjLabel(m.name);
            setActive3dCustomUrl(undefined);
            setActive3dModelId(m.id);
            setMap3dTool('object');
            if (editorMode !== 'map3d') setEditorMode('map3d');
            setWorkshop({ open: false });
          }}
        />
      )}
    </div>
  );
};
