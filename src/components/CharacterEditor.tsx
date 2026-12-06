import React, { useEffect, useMemo, useRef, useState } from 'react';
import { kbd } from '../utils/platform';
import {
  ArrowDown,
  ArrowUp,
  BoxSelect,
  Copy,
  Crown,
  Database,
  Droplet,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Gamepad2,
  Grid2X2,
  ImagePlus,
  Layers,
  Lock,
  Move,
  PaintBucket,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCw,
  Shield,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Volume2,
} from 'lucide-react';
import type {
  AmuletRelic,
  CharacterArchetype,
  CharacterEquipSlot,
  CharacterExpression,
  CharacterTrait,
  CustomCharacterStat,
  GameCharacter,
  GameProject,
  HairStyle,
  HeldWeapon,
  OutfitStyle,
  SpriteAnimKey,
  SpriteCanvasSize,
  SpriteLayerMeta,
  VariableValueType,
} from '../types/game';
import { getCharacterEffectiveStats } from '../utils/variableEngine';
import type { TranslationStrings } from '../i18n/translations';
import { PixelSpriteCanvas } from './PixelSpriteCanvas';
import { CharacterAvatar } from './CharacterAvatar';
import {
  ANIMATION_DEFINITIONS,
  ENDESGA_32,
  clonePixelGrid,
  createEmptyPixelGrid,
  ensureCharacterAnimations,
  getDefaultSpriteLayers,
  regenerateModularAnimation,
  renderModularPixelFrame,
  rescalePixelGrid,
} from '../utils/pixelSpriteEngine';
import { pickImageAsset } from '../utils/ipcBridge';
import { autoCutoutIfFlatBackground } from '../utils/removeBackground';
import { deriveFromPortrait } from '../utils/portraitDerive';
import { chibiBattler } from '../engine3d/chibi';
import { ChibiPreview } from './ChibiPreview';
import { hasHandDrawnPixels } from '../engine3d/sheets';
import { CutoutEditor } from './CutoutEditor';
import { tl } from '../i18n/extra';
import { SpriteLayersEditor } from './SpriteLayersEditor';

interface CharacterEditorProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
  onTestInGame?: () => void;
}

type PixelTool = 'pen' | 'bucket' | 'picker' | 'eraser' | 'swap' | 'select' | 'move';

interface SelectionRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const ARCHETYPES: { id: CharacterArchetype; outfit: OutfitStyle; held: HeldWeapon }[] = [
  { id: 'hero', outfit: 'armor', held: 'broadsword' },
  { id: 'mage', outfit: 'robe', held: 'staff' },
  { id: 'rogue', outfit: 'cloak', held: 'daggers' },
  { id: 'beastfolk', outfit: 'jacket', held: 'daggers' },
  { id: 'cyborg', outfit: 'armor', held: 'blaster' },
];

const OUTFIT_IDS: ('armor' | 'jacket' | 'robe' | 'cloak')[] = ['armor', 'jacket', 'robe', 'cloak'];
const OUTFIT_TIERS: Record<'armor' | 'jacket' | 'robe' | 'cloak', string> = {
  armor: 'Tier 2',
  jacket: 'Tier 1',
  robe: 'Tier 3',
  cloak: 'Tier 2',
};

const HELD_ITEMS: HeldWeapon[] = ['broadsword', 'staff', 'daggers', 'shield', 'blaster', 'none'];
const AMULETS: AmuletRelic[] = ['sunstone', 'moontear', 'starcore', 'shadoweye', 'none'];
const EXPRESSIONS: CharacterExpression[] = ['neutral', 'happy', 'surprised', 'angry', 'sad'];
const CANVAS_SIZES: SpriteCanvasSize[] = [16, 24, 32, 64];

export const playVoiceBlip = (pitch = 1.0) => {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320 * pitch, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, ctx.currentTime + 0.06);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {
    // Ignore muted audio context
  }
};

export const CharacterEditor: React.FC<CharacterEditorProps> = ({
  project,
  t,
  onUpdateProject,
  onTestInGame,
}) => {
  const [selectedId, setSelectedId] = useState<string>(project.characters[0]?.id || '');
  const [activeTool, setActiveTool] = useState<PixelTool>('pen');
  const [brushNib, setBrushNib] = useState<number>(1);
  const [mirrorX, setMirrorX] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [onionSkin, setOnionSkin] = useState<boolean>(false);
  const [activeColor, setActiveColor] = useState<string>('#2ce8f5');
  const [activeAnim, setActiveAnim] = useState<SpriteAnimKey>('idle');
  const [charWorkspaceTab, setCharWorkspaceTab] = useState<'database' | 'sprite'>('database');
  const [frameIdx, setFrameIdx] = useState<number>(0);
  const [isPlayingAnim, setIsPlayingAnim] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(8);
  const [zoomPx, setZoomPx] = useState<number>(304);
  const [hoverPixel, setHoverPixel] = useState<{ x: number; y: number; color: string } | null>(null);
  const [previewExp, setPreviewExp] = useState<CharacterExpression>('neutral');
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string>('layer_face');
  const [layerToast, setLayerToast] = useState<string | null>(null);

  // Undo / Redo for pixel edits
  const [undoStack, setUndoStack] = useState<string[][][]>([]);
  const [redoStack, setRedoStack] = useState<string[][][]>([]);

  const isPaintingRef = useRef<boolean>(false);
  const selStartRef = useRef<{ x: number; y: number } | null>(null);
  const moveStartRef = useRef<{ x: number; y: number; origGrid: string[][] } | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);

  const selected = project.characters.find((c) => c.id === selectedId) || project.characters[0];
  const gridSize: SpriteCanvasSize = selected?.spriteSize || 16;

  const animations = useMemo(
    () => (selected ? ensureCharacterAnimations(selected) : null),
    [selected],
  );
  const currentFrames = animations ? animations[activeAnim] : [];
  const safeFrameIdx = Math.min(frameIdx, Math.max(0, currentFrames.length - 1));
  const activeGrid = currentFrames[safeFrameIdx] || createEmptyPixelGrid(gridSize);
  const prevOnionGrid =
    onionSkin && currentFrames.length > 1
      ? currentFrames[(safeFrameIdx - 1 + currentFrames.length) % currentFrames.length]
      : undefined;

  const spriteLayers: SpriteLayerMeta[] = useMemo(() => {
    if (!selected) return getDefaultSpriteLayers();
    return selected.spriteLayers && selected.spriteLayers.length > 0
      ? selected.spriteLayers
      : getDefaultSpriteLayers();
  }, [selected]);

  const activeLayerObj =
    spriteLayers.find((l) => l.id === selectedLayerId) || spriteLayers[0];

  const currentDurations = selected?.frameDurationsMs?.[activeAnim] || [];
  const activeFrameDurationMs = currentDurations[safeFrameIdx] || Math.round(1000 / fps);

  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    setSelection(null);
  }, [selected?.id, activeAnim, safeFrameIdx]);

  // Individual frame duration aware playback
  useEffect(() => {
    if (!isPlayingAnim || currentFrames.length <= 1) return;
    const ms = Math.max(40, currentDurations[safeFrameIdx] || Math.round(1000 / fps));
    const timer = window.setTimeout(() => {
      setFrameIdx((idx) => (idx + 1) % currentFrames.length);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [isPlayingAnim, fps, safeFrameIdx, currentFrames.length, currentDurations]);

  const getLayerDisplayName = (layer: SpriteLayerMeta): string => {
    if (layer.kind === 'custom') return layer.name;
    switch (layer.builtinKey) {
      case 'hair':
        return t.layerHair;
      case 'face':
        return t.layerFace;
      case 'armor':
        return t.layerArmor;
      case 'body':
        return t.layerBody;
      case 'shadow':
        return t.layerShadow;
      default:
        return layer.name;
    }
  };

  const updateSelected = (patch: Partial<GameCharacter>) => {
    if (!selected) return;
    onUpdateProject((prev) => ({
      ...prev,
      characters: prev.characters.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)),
    }));
  };

  const applyModularChange = (
    avatarPatch: Partial<GameCharacter['avatar']>,
    extraPatch?: Partial<GameCharacter>,
  ) => {
    if (!selected) return;
    const updatedChar: GameCharacter = {
      ...selected,
      ...extraPatch,
      avatarMode: 'builder',
      avatar: { ...selected.avatar, ...avatarPatch },
    };
    const regen = regenerateModularAnimation(updatedChar);
    updateSelected({
      ...extraPatch,
      avatarMode: 'builder',
      avatar: updatedChar.avatar,
      pixelAnimations: regen,
    });
  };

  const commitFrameGrid = (newGrid: string[][], pushUndo = false) => {
    if (!selected || !animations) return;
    if (pushUndo) {
      setUndoStack((u) => [...u.slice(-24), clonePixelGrid(activeGrid)]);
      setRedoStack([]);
    }
    const nextFrames = currentFrames.map((fr, i) => (i === safeFrameIdx ? newGrid : fr));
    updateSelected({
      pixelAnimations: {
        ...animations,
        [activeAnim]: nextFrames,
      },
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || !animations) return;
    const prevGrid = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, clonePixelGrid(activeGrid)]);
    const nextFrames = currentFrames.map((fr, i) => (i === safeFrameIdx ? prevGrid : fr));
    updateSelected({
      pixelAnimations: { ...animations, [activeAnim]: nextFrames },
    });
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !animations) return;
    const nextGrid = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, clonePixelGrid(activeGrid)]);
    const nextFrames = currentFrames.map((fr, i) => (i === safeFrameIdx ? nextGrid : fr));
    updateSelected({
      pixelAnimations: { ...animations, [activeAnim]: nextFrames },
    });
  };

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const normalizedSelection = (): SelectionRect | null => {
    if (!selection) return null;
    return {
      x1: Math.max(0, Math.min(selection.x1, selection.x2)),
      y1: Math.max(0, Math.min(selection.y1, selection.y2)),
      x2: Math.min(gridSize - 1, Math.max(selection.x1, selection.x2)),
      y2: Math.min(gridSize - 1, Math.max(selection.y1, selection.y2)),
    };
  };

  const checkLocked = (): boolean => {
    if (activeLayerObj?.locked) {
      setLayerToast(t.layerLockedToast);
      setTimeout(() => setLayerToast(null), 1800);
      return true;
    }
    return false;
  };

  const paintAtCell = (gx: number, gy: number, isInitialPress: boolean) => {
    if (gx < 0 || gy < 0 || gx >= gridSize || gy >= gridSize) return;
    const targetColor = activeGrid[gy]?.[gx] || '';

    if (activeTool === 'picker') {
      if (targetColor) setActiveColor(targetColor);
      setActiveTool('pen');
      return;
    }

    if (checkLocked()) return;

    if (activeTool === 'swap') {
      if (!targetColor) return;
      const next = activeGrid.map((row) =>
        row.map((cell) => (cell === targetColor ? activeColor : cell)),
      );
      commitFrameGrid(next, true);
      return;
    }

    if (activeTool === 'bucket') {
      if (targetColor === activeColor) return;
      const next = clonePixelGrid(activeGrid);
      const queue: [number, number][] = [[gx, gy]];
      const visited = new Set<string>();
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        const key = `${cx},${cy}`;
        if (visited.has(key)) continue;
        visited.add(key);
        if (cx < 0 || cy < 0 || cx >= gridSize || cy >= gridSize) continue;
        if ((next[cy][cx] || '') !== targetColor) continue;
        next[cy][cx] = activeColor;
        queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
      commitFrameGrid(next, true);
      return;
    }

    const next = clonePixelGrid(activeGrid);
    const paintValue = activeTool === 'eraser' ? '' : activeColor;
    const radius = brushNib === 1 ? 0 : brushNib === 2 ? 1 : 2;
    const normSel = normalizedSelection();

    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const px = gx + dx;
        const py = gy + dy;
        if (px >= 0 && py >= 0 && px < gridSize && py < gridSize) {
          if (normSel && (px < normSel.x1 || px > normSel.x2 || py < normSel.y1 || py > normSel.y2)) {
            continue;
          }
          next[py][px] = paintValue;
          if (mirrorX) {
            const mx = gridSize - 1 - px;
            next[py][mx] = paintValue;
          }
        }
      }
    }
    commitFrameGrid(next, isInitialPress);
  };

  // Transform Selection or Full Frame
  const flipSelectionHorizontal = () => {
    if (checkLocked()) return;
    const box = normalizedSelection() || { x1: 0, y1: 0, x2: gridSize - 1, y2: gridSize - 1 };
    const next = clonePixelGrid(activeGrid);
    for (let y = box.y1; y <= box.y2; y++) {
      for (let x = box.x1; x <= box.x2; x++) {
        const mirroredX = box.x2 - (x - box.x1);
        next[y][x] = activeGrid[y][mirroredX];
      }
    }
    commitFrameGrid(next, true);
  };

  const rotateSelection90 = () => {
    if (checkLocked()) return;
    const box = normalizedSelection() || { x1: 0, y1: 0, x2: gridSize - 1, y2: gridSize - 1 };
    const w = box.x2 - box.x1 + 1;
    const h = box.y2 - box.y1 + 1;
    const size = Math.min(w, h);
    const next = clonePixelGrid(activeGrid);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        next[box.y1 + x][box.x1 + (size - 1 - y)] = activeGrid[box.y1 + y][box.x1 + x];
      }
    }
    commitFrameGrid(next, true);
  };

  const getCellFromMouse = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canvasWrapRef.current) return null;
    const rect = canvasWrapRef.current.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * gridSize);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * gridSize);
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return null;
    return { x, y };
  };

  const changeCanvasSize = (newSize: SpriteCanvasSize) => {
    if (!selected || !animations || newSize === gridSize) return;
    const nextAnims: Partial<Record<SpriteAnimKey, string[][][]>> = {};
    for (const def of ANIMATION_DEFINITIONS) {
      nextAnims[def.key] = (animations[def.key] || []).map((fr) => rescalePixelGrid(fr, newSize));
    }
    updateSelected({ spriteSize: newSize, pixelAnimations: nextAnims });
    setSelection(null);
  };

  const addCharacter = () => {
    // pick a look that differs from the characters already in the project
    const n = project.characters.length;
    const pick = <T,>(arr: readonly T[], k = 0): T => arr[(n * 7 + k * 3 + Math.floor(Math.random() * arr.length)) % arr.length];
    const look = {
      archetype: pick(['hero', 'mage', 'rogue', 'beastfolk', 'cyborg'] as const),
      skinTone: pick(['#e8b796', '#f3d2b3', '#c68a5e', '#8d5a3b', '#f0c8a0'], 1),
      hairStyle: pick(['short', 'long', 'spiky', 'bob', 'hood'] as const, 2),
      hairColor: pick(['#262b44', '#7a3b1e', '#e4a672', '#b13e53', '#f4f4f4', '#3e8948'], 3),
      eyeColor: pick(['#2ce8f5', '#63c74d', '#feae34', '#b55088', '#5a6988'], 4),
      outfitStyle: pick(['jacket', 'robe', 'armor', 'casual', 'cloak'] as const, 5),
      outfitColor: pick(['#0099db', '#b13e53', '#3e8948', '#68386c', '#feae34', '#5a6988'], 6),
      themeColor: pick(['#2ce8f5', '#feae34', '#63c74d', '#f77622', '#b55088', '#c0cbdc'], 7),
    };
    const newChar: GameCharacter = {
      id: `char_${Date.now()}`,
      name: `${tl('Персонаж', 'Character')} ${project.characters.length + 1}`,
      role: tl('Персонаж', 'Character'),
      bio: '',
      themeColor: look.themeColor,
      voicePitch: 1.0,
      spriteSize: 16,
      avatarMode: 'builder',
      defaultExpression: 'neutral',
      stats: { hp: 100, speed: 5, attack: 15, startingItems: 'Potion' },
      customStats: [
        { id: 'hp', name: 'HP', type: 'number', value: '100', maxValue: '100', showInHud: true },
        { id: 'speed', name: 'Speed', type: 'number', value: '5', showInHud: false },
        { id: 'attack', name: 'Attack', type: 'number', value: '15', showInHud: false },
      ],
      avatar: {
        archetype: look.archetype,
        skinTone: look.skinTone,
        hairStyle: look.hairStyle,
        hairColor: look.hairColor,
        eyeColor: look.eyeColor,
        outfitStyle: look.outfitStyle,
        outfitColor: look.outfitColor,
        accentColor: '#feae34',
        accessory: 'none',
        heldItem: 'none',
        amulet: 'none',
      },
    };
    newChar.pixelAnimations = regenerateModularAnimation(newChar);
    onUpdateProject((prev) => ({ ...prev, characters: [...prev.characters, newChar] }));
    setSelectedId(newChar.id);
    setFrameIdx(0);
  };

  const duplicateCharacter = (char: GameCharacter) => {
    const copy: GameCharacter = {
      ...(JSON.parse(JSON.stringify(char)) as GameCharacter),
      id: `char_${Date.now()}`,
      name: `${char.name} (Copy)`,
      isPlayer: false,
    };
    onUpdateProject((prev) => ({ ...prev, characters: [...prev.characters, copy] }));
    setSelectedId(copy.id);
  };

  const setAsMainPlayer = (id: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      characters: prev.characters.map((c) => ({ ...c, isPlayer: c.id === id })),
    }));
  };

  const deleteCharacter = (id: string) => {
    if (project.characters.length <= 1) return;
    onUpdateProject((prev) => ({
      ...prev,
      characters: prev.characters.filter((c) => c.id !== id),
    }));
    const rem = project.characters.find((c) => c.id !== id);
    if (rem) setSelectedId(rem.id);
  };

  const randomizeAll = () => {
    if (!selected) return;
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const arch = pick(ARCHETYPES);
    applyModularChange(
      {
        archetype: arch.id,
        skinTone: pick(['#ead4aa', '#e8b796', '#b86f50', '#733e39']),
        hairStyle: pick<HairStyle>(['short', 'spiky', 'long', 'bob', 'hood']),
        hairColor: pick(ENDESGA_32),
        eyeColor: pick(['#2ce8f5', '#feae34', '#63c74d', '#e43b44', '#ffffff']),
        outfitStyle: arch.outfit,
        outfitColor: pick(['#124e89', '#0099db', '#68386c', '#265c42', '#a22633']),
        accentColor: pick(['#feae34', '#2ce8f5', '#fee761', '#f77622']),
        accessory: pick(['none', 'crown', 'visor', 'headband']),
        heldItem: pick(HELD_ITEMS),
        amulet: pick(AMULETS),
      },
      { themeColor: pick(['#2ce8f5', '#feae34', '#63c74d', '#f6757a']) },
    );
  };

  const updateLayers = (nextLayers: SpriteLayerMeta[]) => {
    if (!selected) return;
    const updated = { ...selected, spriteLayers: nextLayers };
    updateSelected({
      spriteLayers: nextLayers,
      pixelAnimations: regenerateModularAnimation(updated),
    });
  };

  const addCustomLayer = () => {
    const newLayer: SpriteLayerMeta = {
      id: `custom_${Date.now()}`,
      name: `Layer ${spriteLayers.length + 1}`,
      visible: true,
      locked: false,
      opacity: 1,
      kind: 'custom',
    };
    updateLayers([newLayer, ...spriteLayers]);
    setSelectedLayerId(newLayer.id);
  };

  const moveLayerOrder = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= spriteLayers.length) return;
    const copy = [...spriteLayers];
    const [item] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, item);
    updateLayers(copy);
  };

  const duplicateCurrentFrame = () => {
    if (!selected || !animations) return;
    const copy = clonePixelGrid(activeGrid);
    const nextFrames = [
      ...currentFrames.slice(0, safeFrameIdx + 1),
      copy,
      ...currentFrames.slice(safeFrameIdx + 1),
    ];
    const nextDurs = [...currentDurations];
    if (nextDurs.length > 0) {
      nextDurs.splice(safeFrameIdx + 1, 0, activeFrameDurationMs);
    }
    updateSelected({
      pixelAnimations: { ...animations, [activeAnim]: nextFrames },
      frameDurationsMs: { ...(selected.frameDurationsMs || {}), [activeAnim]: nextDurs },
    });
    setFrameIdx(safeFrameIdx + 1);
  };

  const deleteCurrentFrame = (idxToDelete: number) => {
    if (!selected || !animations || currentFrames.length <= 1) return;
    const nextFrames = currentFrames.filter((_, i) => i !== idxToDelete);
    const nextDurs = currentDurations.filter((_, i) => i !== idxToDelete);
    updateSelected({
      pixelAnimations: { ...animations, [activeAnim]: nextFrames },
      frameDurationsMs: { ...(selected.frameDurationsMs || {}), [activeAnim]: nextDurs },
    });
    setFrameIdx(Math.max(0, Math.min(safeFrameIdx, nextFrames.length - 1)));
  };

  const updateFrameDuration = (ms: number) => {
    if (!selected) return;
    const nextDurs = Array.from({ length: currentFrames.length }, (_, i) =>
      i === safeFrameIdx ? Math.max(40, ms) : currentDurations[i] || Math.round(1000 / fps),
    );
    updateSelected({
      frameDurationsMs: { ...(selected.frameDurationsMs || {}), [activeAnim]: nextDurs },
    });
  };

  const handleUploadImage = async () => {
    const res = await pickImageAsset();
    if (res.ok && res.dataUrl) {
      const cut = await autoCutoutIfFlatBackground(res.dataUrl);
      updateSelected({
        avatarMode: 'custom',
        customImageDataUrl: cut || res.dataUrl,
        customImageOriginalDataUrl: cut ? res.dataUrl : undefined,
      });
    }
  };
  const [cutoutOpen, setCutoutOpen] = useState(false);
  const [deriving, setDeriving] = useState(false);
  /**
   * One portrait -> everything else: the walking pixel sprite takes the portrait's palette & hair length,
   * the SV battler becomes a pixel-art version of the art, and (if there is no body art yet) the cut-out
   * portrait is used as the character's stage image in scenes.
   */
  const applyPortrait = async (dataUrl: string) => {
    if (!selected) return;
    setDeriving(true);
    try {
      const [d, cut] = await Promise.all([
        deriveFromPortrait(dataUrl).catch(() => null),
        selected.customImageDataUrl ? Promise.resolve(null) : autoCutoutIfFlatBackground(dataUrl),
      ]);
      const patch: Partial<GameCharacter> = { faceImageDataUrl: dataUrl, mapSprite: 'chibi' };
      if (d) {
        const avatar = { ...selected.avatar, ...d.avatar };
        patch.avatar = avatar;
        patch.pixelAnimations = regenerateModularAnimation({ ...selected, avatar });
        // The battler is the chibi itself (drawn live from the avatar, so later tweaks stay in sync).
        patch.battlerImageDataUrl = undefined;
      }
      if (!selected.customImageDataUrl) {
        patch.avatarMode = 'custom';
        patch.customImageDataUrl = cut || dataUrl;
        patch.customImageOriginalDataUrl = cut ? dataUrl : undefined;
      }
      updateSelected(patch);
    } finally {
      setDeriving(false);
    }
  };
  const isRuUi = /[а-яё]/i.test(t.charImportArt || '');

  /** Re-derive chibi sprite + battler for every character that has a portrait. */
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const applyPortraitToAll = async () => {
    const list = project.characters.filter((c) => c.faceImageDataUrl);
    if (!list.length) {
      setBulkMsg(tl('Нет персонажей с портретом', 'No characters with a portrait'));
      return;
    }
    setDeriving(true);
    const patches: Record<string, Partial<GameCharacter>> = {};
    try {
      for (const c of list) {
        const d = await deriveFromPortrait(c.faceImageDataUrl!).catch(() => null);
        if (!d) continue;
        const avatar = { ...c.avatar, ...d.avatar };
        patches[c.id] = { avatar, mapSprite: 'chibi', battlerImageDataUrl: undefined, pixelAnimations: regenerateModularAnimation({ ...c, avatar }) };
      }
      onUpdateProject((p) => ({ ...p, characters: p.characters.map((c) => (patches[c.id] ? { ...c, ...patches[c.id] } : c)) }));
      setBulkMsg(tl(`Обновлено: ${Object.keys(patches).length} из ${list.length}`, `Updated ${Object.keys(patches).length} of ${list.length}`));
    } finally {
      setDeriving(false);
      setTimeout(() => setBulkMsg(null), 4000);
    }
  };
  const battlerFromArt = async () => {
    if (!selected?.faceImageDataUrl) return;
    setDeriving(true);
    try {
      const d = await deriveFromPortrait(selected.faceImageDataUrl).catch(() => null);
      if (d?.battlerDataUrl) updateSelected({ battlerImageDataUrl: d.battlerDataUrl });
    } finally {
      setDeriving(false);
    }
  };
  const [showRpgFields, setShowRpgFieldsRaw] = useState<boolean>(() => {
    try {
      return localStorage.getItem('indieforge_char_rpg_fields') === '1';
    } catch {
      return false;
    }
  });
  const setShowRpgFields = (v: boolean) => {
    setShowRpgFieldsRaw(v);
    try {
      localStorage.setItem('indieforge_char_rpg_fields', v ? '1' : '0');
    } catch {
      /* storage blocked */
    }
  };
  const useChibi = selected ? selected.mapSprite !== 'pixel' && !hasHandDrawnPixels(selected) : true;
  const liveBattler = useMemo(() => (selected && !selected.battlerImageDataUrl ? chibiBattler(selected.avatar) : null), [selected?.avatar, selected?.battlerImageDataUrl]);

  if (!selected || !animations) return null;

  const normSel = normalizedSelection();
  const isMainPlayer = Boolean(selected.isPlayer || selected.id === 'char_hero');
  const cutTarget: 'body' | 'face' | null =
    selected.avatarMode === 'custom' && selected.customImageDataUrl ? 'body' : selected.faceImageDataUrl ? 'face' : null;
  // novels don't need classes, levels, equipment, stats or walk animations — they stay one click away
  const vnLite = project.genre === 'visual-novel' && !showRpgFields;

  return (
    <div className="h-full flex flex-col bg-[#0d1117] text-slate-100 overflow-hidden">
      {/* Compact Cast Selector Bar */}
      <div className="shrink-0 border-b border-[#242d3d] bg-[#111622] px-4 py-2 flex items-center justify-between gap-3 overflow-x-auto">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            {t.castTitle}:
          </span>
          {project.characters.map((char) => {
            const active = char.id === selected.id;
            const isPlayer = Boolean(char.isPlayer || (!project.characters.some((c) => c.isPlayer) && char.id === 'char_hero'));
            const idleGrid = ensureCharacterAnimations(char).idle[0];
            return (
              <div
                key={char.id}
                onClick={() => {
                  setSelectedId(char.id);
                  setFrameIdx(0);
                }}
                className={`group flex items-center gap-2 rounded-lg border px-2.5 py-1 cursor-pointer transition ${
                  active
                    ? 'border-[#2ce8f5] bg-[#2ce8f5]/15 text-white'
                    : 'border-[#242d3d] bg-[#161c2a] text-slate-300 hover:border-slate-500'
                }`}
              >
                <PixelSpriteCanvas grid={idleGrid} size={22} />
                <span className="text-xs font-semibold whitespace-nowrap">{char.name}</span>
                {isPlayer && (
                  <span className="rounded bg-[#feae34]/20 px-1 py-0.5 text-[9px] font-bold text-[#feae34]">
                    ★
                  </span>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    duplicateCharacter(char);
                  }}
                  title={t.duplicateHero}
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-[#2ce8f5]"
                >
                  <Copy className="h-3 w-3" />
                </button>
                {project.characters.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteCharacter(char.id);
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
            onClick={addCharacter}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2ce8f5] hover:text-slate-950 transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.newCharacter}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* RPG Database vs Sprite Painter Mode Switcher */}
          <div className="inline-flex rounded-lg border border-[#242d3d] bg-[#0b0f17] p-0.5 text-[11px]">
            <button
              onClick={() => setCharWorkspaceTab('database')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                charWorkspaceTab === 'database' ? 'bg-[#0099db] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {t.charTabDatabase}
            </button>
            <button
              onClick={() => setCharWorkspaceTab('sprite')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                charWorkspaceTab === 'sprite' ? 'bg-[#0099db] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              {t.charTabSprite}
            </button>
          </div>

          {!isMainPlayer ? (
            <button
              onClick={() => setAsMainPlayer(selected.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#feae34]/40 bg-[#feae34]/15 px-2.5 py-1 text-xs font-medium text-[#fee761] hover:bg-[#feae34]/25 cursor-pointer"
            >
              <Crown className="h-3.5 w-3.5" />
              {t.setAsPlayer}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#feae34]/20 border border-[#feae34]/50 px-2.5 py-1 text-[10px] font-bold text-[#fee761]">
              <Crown className="h-3 w-3" />
              {t.playerHeroBadge}
            </span>
          )}
          <button
            onClick={handleUploadImage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#242d3d] bg-[#161c2a] px-3 py-1 text-xs text-slate-200 hover:border-[#2ce8f5]/60 cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5 text-[#2ce8f5]" />
            {t.charImportArt}
          </button>
          {cutTarget && (
            <button
              data-cutout=""
              onClick={() => setCutoutOpen(true)}
              title={tl('Убрать однотонный фон, чтобы персонаж стоял прямо в сцене', 'Remove the flat background so the character blends into scenes')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#ff6ab0]/50 bg-[#ff6ab0]/10 px-3 py-1 text-xs text-[#ffc2e0] hover:bg-[#ff6ab0]/20 cursor-pointer disabled:opacity-50"
            >
              ✂ {tl('Вырезать фон', 'Cut out background')}
            </button>
          )}
          {cutoutOpen && cutTarget === 'body' && selected.customImageDataUrl && (
            <CutoutEditor
              original={selected.customImageOriginalDataUrl || selected.customImageDataUrl}
              ru={isRuUi}
              onClose={() => setCutoutOpen(false)}
              onApply={(url) => {
                updateSelected({
                  customImageDataUrl: url,
                  customImageOriginalDataUrl: selected.customImageOriginalDataUrl || selected.customImageDataUrl,
                });
                setCutoutOpen(false);
              }}
            />
          )}
          {cutoutOpen && cutTarget === 'face' && selected.faceImageDataUrl && (
            <CutoutEditor
              original={selected.faceImageOriginalDataUrl || selected.faceImageDataUrl}
              ru={isRuUi}
              onClose={() => setCutoutOpen(false)}
              onApply={(url) => {
                updateSelected({
                  faceImageDataUrl: url,
                  faceImageOriginalDataUrl: selected.faceImageOriginalDataUrl || selected.faceImageDataUrl,
                });
                setCutoutOpen(false);
              }}
            />
          )}
          {(cutTarget === 'body' ? selected.customImageOriginalDataUrl : selected.faceImageOriginalDataUrl) && (
            <button
              onClick={() =>
                cutTarget === 'body'
                  ? updateSelected({ customImageDataUrl: selected.customImageOriginalDataUrl, customImageOriginalDataUrl: undefined })
                  : updateSelected({ faceImageDataUrl: selected.faceImageOriginalDataUrl, faceImageOriginalDataUrl: undefined })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#242d3d] bg-[#161c2a] px-3 py-1 text-xs text-slate-300 hover:border-slate-400 cursor-pointer"
            >
              ↺ {tl('Вернуть оригинал', 'Restore original')}
            </button>
          )}
        </div>
      </div>

      {charWorkspaceTab === 'database' ? (
        /* RPG DATABASE ACTORS VIEW */
        <div className="flex-1 grid grid-cols-12 overflow-hidden">
          {/* LEFT: ACTORS NUMBERED LIST */}
          <aside className="col-span-12 md:col-span-3 lg:col-span-2 border-r border-[#242d3d] bg-[#121722] p-3 flex flex-col justify-between gap-3 overflow-y-auto">
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.castTitle}
              </div>
              <div className="space-y-1">
                {project.characters.map((ch, idx) => {
                  const active = ch.id === selected.id;
                  const code = String(idx + 1).padStart(4, '0');
                  return (
                    <button
                      key={ch.id}
                      onClick={() => {
                        setSelectedId(ch.id);
                        setFrameIdx(0);
                      }}
                      className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                        active
                          ? 'bg-[#0099db] text-white font-semibold'
                          : 'bg-[#0b0f17]/70 text-slate-300 hover:bg-[#181f2e]'
                      }`}
                    >
                      <span className="truncate font-mono">
                        {code} {ch.name}
                      </span>
                      {(ch.isPlayer || ch.id === 'char_hero') && (
                        <span className="text-[10px] text-[#feae34] shrink-0">★</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[#242d3d]">
              <button
                onClick={addCharacter}
                className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-[#0099db] py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.newCharacter}
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => duplicateCharacter(selected)}
                  className="rounded-lg border border-[#242d3d] bg-[#181f2e] py-1 text-[11px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
                >
                  {t.duplicateHero}
                </button>
                {project.characters.length > 1 && (
                  <button
                    onClick={() => deleteCharacter(selected.id)}
                    className="rounded-lg border border-rose-500/35 bg-rose-500/10 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    {t.btnDelete}
                  </button>
                )}
              </div>
            </div>
          </aside>

          {/* CENTER: GENERAL SETTINGS + IMAGES (FACE / CHAR / SV BATTLER) + INITIAL EQUIPMENT */}
          <section className="col-span-12 md:col-span-5 border-r border-[#242d3d] bg-[#0b0f17] p-4 space-y-4 overflow-y-auto">
            {/* General Settings */}
            <div className="rounded-xl border border-[#242d3d] bg-[#121722] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2ce8f5]">
                  {t.dbGeneralSettings}
                </div>
                {project.genre === 'visual-novel' && (
                  <button
                    data-rpg-toggle=""
                    onClick={() => setShowRpgFields(!showRpgFields)}
                    title={tl('Класс, уровни, экипировка, характеристики и анимации ходьбы нужны в основном для RPG', 'Class, levels, equipment, stats and walk animations are mostly for RPGs')}
                    className="rounded-lg border border-[#242d3d] px-2 py-0.5 text-[10px] text-slate-400 hover:text-white hover:border-slate-500 cursor-pointer"
                  >
                    {showRpgFields ? tl('Скрыть RPG-поля', 'Hide RPG fields') : tl('Показать RPG-поля', 'Show RPG fields')}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">{t.heroNamePlaceholder}</span>
                  <input
                    type="text"
                    value={selected.name}
                    onChange={(e) => updateSelected({ name: e.target.value })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">{t.dbNicknameLabel}</span>
                  <input
                    type="text"
                    value={selected.nickname || ''}
                    onChange={(e) => updateSelected({ nickname: e.target.value })}
                    placeholder={selected.role}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-white"
                  />
                </label>
{!vnLite && (<>
                <label className="space-y-1">
                  <span className="text-slate-400">{t.dbClassLabel}</span>
                  <input
                    type="text"
                    list="indieforge-class-presets"
                    value={selected.charClass ?? selected.role ?? ''}
                    onChange={(e) =>
                      updateSelected({ charClass: e.target.value, role: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-white"
                  />
                  <datalist id="indieforge-class-presets">
                    <option value="Swordsman" />
                    <option value="Mage" />
                    <option value="Ranger" />
                    <option value="Rogue" />
                    <option value="Cleric" />
                    <option value="Knight" />
                  </datalist>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-400">{t.dbInitLevelLabel}</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={selected.initialLevel ?? 1}
                      onChange={(e) =>
                        updateSelected({ initialLevel: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">{t.dbMaxLevelLabel}</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={selected.maxLevel ?? 99}
                      onChange={(e) =>
                        updateSelected({ maxLevel: Math.max(1, Number(e.target.value) || 99) })
                      }
                      className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                    />
                  </label>
                </div>
</>)}
              </div>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">{t.dbProfileLabel}</span>
                <textarea
                  rows={2}
                  value={selected.bio}
                  onChange={(e) => updateSelected({ bio: e.target.value })}
                  placeholder={t.bioPlaceholder}
                  className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-slate-200"
                />
              </label>
            </div>

            {/* Images Card: Face | Character | [SV] Battler */}
            <div className="rounded-xl border border-[#242d3d] bg-[#121722] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2ce8f5]">
                  {t.dbImagesTitle}
                </div>
                {deriving ? (
                  <span className="text-[10px] text-[#feae34]">{tl('Создаю спрайт и баттлер…', 'Generating sprite & battler…')}</span>
                ) : (
                  selected.faceImageDataUrl && (
                    <button
                      onClick={() => selected.faceImageDataUrl && void applyPortrait(selected.faceImageDataUrl)}
                      title={tl('Заново создать спрайт и баттлер из портрета', 'Regenerate sprite & battler from the portrait')}
                      className="rounded border border-[#2ce8f5]/40 px-2 py-0.5 text-[10px] text-[#7ff3fb] hover:bg-[#2ce8f5]/10 cursor-pointer"
                    >
                      ↻ {tl('Из портрета', 'From portrait')}
                    </button>
                  )
                )}
                {!deriving && (
                  <button
                    onClick={() => void applyPortraitToAll()}
                    title={tl('Пересоздать чиби-спрайт и баттлер у всех персонажей с портретом', 'Regenerate chibi sprite & battler for every character with a portrait')}
                    className="rounded border border-[#feae34]/40 px-2 py-0.5 text-[10px] text-[#feae34] hover:bg-[#feae34]/10 cursor-pointer"
                  >
                    ✦ {tl('Чиби для всех', 'Chibi for all')}
                  </button>
                )}
                {bulkMsg && <span className="text-[10px] text-emerald-300">{bulkMsg}</span>}
              </div>
              <div className="text-[10px] text-slate-500">
                {tl('Загрузите портрет — спрайт для карты и боевой баттлер создадутся по нему автоматически.', 'Upload a portrait — the map sprite and battler are generated from it automatically.')}
              </div>
              <div className={`grid gap-2.5 ${vnLite ? 'grid-cols-1 max-w-[180px]' : 'grid-cols-3'}`}>
                {/* Face */}
                <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2 flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-400">{t.dbImgFace}</span>
                  <div className="h-20 w-20 rounded-lg border border-[#242d3d] bg-[#161c2a] flex items-center justify-center overflow-hidden">
                    {selected.faceImageDataUrl ? (
                      <img
                        src={selected.faceImageDataUrl}
                        alt="Face"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <CharacterAvatar character={selected} expression={previewExp} size={76} />
                    )}
                  </div>
                  <div className="flex gap-1 w-full">
                    <button
                      onClick={async () => {
                        const res = await pickImageAsset();
                        if (res.ok && res.dataUrl) await applyPortrait(res.dataUrl);
                      }}
                      className="flex-1 rounded bg-[#181f2e] border border-[#242d3d] py-0.5 text-[10px] text-[#2ce8f5] hover:border-[#2ce8f5] cursor-pointer"
                    >
                      {tl('Загрузить портрет', 'Upload portrait')}
                    </button>
                    {selected.faceImageDataUrl && cutTarget && (
                      <button
                        data-cutout-face=""
                        title={tl('Убрать фон у картинки', 'Remove the picture background')}
                        onClick={() => setCutoutOpen(true)}
                        className="rounded bg-[#ff6ab0]/15 px-1.5 text-[10px] text-[#ffc2e0] cursor-pointer"
                      >
                        ✂
                      </button>
                    )}
                    {selected.faceImageDataUrl && (
                      <button
                        onClick={() => updateSelected({ faceImageDataUrl: undefined, faceImageOriginalDataUrl: undefined })}
                        className="rounded bg-rose-500/15 px-1.5 text-[10px] text-rose-300 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

{!vnLite && (<>
                {/* Walking Character */}
                <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2 flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-400">{t.dbImgCharacter}</span>
                  <div
                    onClick={() => setCharWorkspaceTab('sprite')}
                    title={tl('Редактировать спрайт', 'Edit sprite')}
                    className="h-20 w-20 rounded-lg border border-[#242d3d] bg-[#161c2a] flex items-center justify-center cursor-pointer hover:border-[#2ce8f5]"
                  >
                    {useChibi ? <ChibiPreview avatar={selected.avatar} size={64} /> : <PixelSpriteCanvas grid={animations?.idle[0] || activeGrid} size={64} showChecker />}
                  </div>
                  <div className="flex w-full gap-1">
                    <button
                      onClick={() => updateSelected({ mapSprite: 'chibi' })}
                      title={tl('Детальный чиби 32×32 из настроек внешности (на картах)', 'Detailed 32×32 chibi')}
                      className={`flex-1 rounded border py-0.5 text-[10px] cursor-pointer ${useChibi ? 'border-[#2ce8f5] bg-[#0e7490]/30 text-white' : 'border-[#242d3d] bg-[#181f2e] text-slate-400'}`}
                    >
                      {tl('Чиби', 'Chibi')}
                    </button>
                    <button
                      onClick={() => {
                        updateSelected({ mapSprite: 'pixel' });
                        setCharWorkspaceTab('sprite');
                      }}
                      className={`flex-1 rounded border py-0.5 text-[10px] cursor-pointer ${!useChibi ? 'border-[#2ce8f5] bg-[#0e7490]/30 text-white' : 'border-[#242d3d] bg-[#181f2e] text-slate-400'}`}
                    >
                      {tl('Пиксель', 'Pixel')}
                    </button>
                  </div>
                </div>

                {/* [SV] Battler */}
                <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2 flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-400">{t.dbImgBattler}</span>
                  <div className="h-20 w-20 rounded-lg border border-[#242d3d] bg-[#161c2a] flex items-center justify-center overflow-hidden">
                    {selected.battlerImageDataUrl ? (
                      <img
                        src={selected.battlerImageDataUrl}
                        alt="Battler"
                        style={{ imageRendering: 'pixelated' }}
                        className="h-full w-full object-contain"
                      />
                    ) : liveBattler ? (
                      <img src={liveBattler} alt="Battler" style={{ imageRendering: 'pixelated' }} className="h-full w-full object-contain" />
                    ) : (
                      <PixelSpriteCanvas
                        grid={(animations?.attack?.[0] || animations?.idle[0]) || activeGrid}
                        size={64}
                        showChecker
                      />
                    )}
                  </div>
                  <div className="flex gap-1 w-full">
                    <button
                      onClick={async () => {
                        const res = await pickImageAsset();
                        if (res.ok && res.dataUrl) updateSelected({ battlerImageDataUrl: res.dataUrl });
                      }}
                      className="flex-1 rounded bg-[#181f2e] border border-[#242d3d] py-0.5 text-[10px] text-[#feae34] hover:border-[#feae34] cursor-pointer"
                    >
                      {tl('Загрузить спрайт', 'Upload sprite')}
                    </button>
                    {selected.faceImageDataUrl && (
                      <button
                        onClick={() => void battlerFromArt()}
                        title={tl('Пиксельный баттлер из самого арта портрета', 'Pixel battler from the portrait art')}
                        className="rounded bg-[#181f2e] border border-[#242d3d] px-1.5 text-[10px] text-slate-300 hover:border-[#feae34] cursor-pointer"
                      >
                        {tl('арт', 'art')}
                      </button>
                    )}
                    {selected.battlerImageDataUrl && (
                      <button
                        title={tl('Вернуть чиби-баттлер', 'Back to chibi battler')}
                        onClick={() => updateSelected({ battlerImageDataUrl: undefined })}
                        className="rounded bg-rose-500/15 px-1.5 text-[10px] text-rose-300 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
</>)}
              </div>
            </div>

            {project.genre === 'visual-novel' && <SpriteLayersEditor character={selected} update={updateSelected} />}

{!vnLite && (<>
            {/* Initial Equipment Table */}
            <div className="rounded-xl border border-[#242d3d] bg-[#121722] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#feae34] flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5" />
                  {t.dbInitialEquipTitle}
                </span>
                <button
                  onClick={() => {
                    const next: CharacterEquipSlot = {
                      id: `eq_${Date.now()}`,
                      slot: 'Weapon',
                      itemName: project.items?.[0]?.name || 'Long Sword',
                      linkedItemId: project.items?.[0]?.id,
                    };
                    updateSelected({
                      initialEquipment: [...(selected.initialEquipment || []), next],
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {t.dbAddRowBtn}
                </button>
              </div>
              <div className="rounded-lg border border-[#242d3d] bg-[#0b0f17] overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#242d3d] bg-[#141a26] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-2.5 py-1.5 w-32">{t.dbEquipTypeCol}</th>
                      <th className="px-2.5 py-1.5">{t.dbEquipItemCol}</th>
                      <th className="w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#242d3d]/60">
                    {(selected.initialEquipment || []).length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-3 text-center text-[11px] text-slate-500">
                          {tl('Оружие / щит / броня / аксессуар', 'Weapon / Shield / Body / Accessory')}
                        </td>
                      </tr>
                    ) : (
                      (selected.initialEquipment || []).map((eq) => (
                        <tr key={eq.id}>
                          <td className="px-2 py-1.5">
                            <select
                              value={eq.slot}
                              onChange={(e) =>
                                updateSelected({
                                  initialEquipment: (selected.initialEquipment || []).map((x) =>
                                    x.id === eq.id ? { ...x, slot: e.target.value } : x,
                                  ),
                                })
                              }
                              className="w-full rounded border border-[#242d3d] bg-[#161c2a] px-1.5 py-1 text-[11px] text-white"
                            >
                              {['Weapon', 'Shield', 'Head', 'Body', 'Accessory'].map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={eq.itemName}
                              list="indieforge-equip-items"
                              onChange={(e) =>
                                updateSelected({
                                  initialEquipment: (selected.initialEquipment || []).map((x) =>
                                    x.id === eq.id ? { ...x, itemName: e.target.value } : x,
                                  ),
                                })
                              }
                              className="w-full rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-[#fee761]"
                            />
                            <datalist id="indieforge-equip-items">
                              {(project.items || []).map((it) => (
                                <option key={it.id} value={it.name} />
                              ))}
                            </datalist>
                          </td>
                          <td className="px-1.5 text-center">
                            <button
                              onClick={() =>
                                updateSelected({
                                  initialEquipment: (selected.initialEquipment || []).filter(
                                    (x) => x.id !== eq.id,
                                  ),
                                })
                              }
                              className="text-rose-400 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
</>)}
          </section>

          {/* RIGHT: TRAITS TABLE + CUSTOM GAMEPLAY STATS + DEVELOPER NOTE */}
          <aside className="col-span-12 md:col-span-4 lg:col-span-5 bg-[#121722] p-4 space-y-4 overflow-y-auto">
{!vnLite && (<>
            {/* Traits Table */}
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#2ce8f5]">
                  {t.dbTraitsTitle}
                </span>
                <button
                  onClick={() => {
                    const nextTr: CharacterTrait = {
                      id: `tr_${Date.now()}`,
                      traitType: 'Param',
                      content: 'ATK +10%',
                    };
                    updateSelected({ traits: [...(selected.traits || []), nextTr] });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {t.dbAddRowBtn}
                </button>
              </div>
              <div className="flex flex-wrap gap-1 text-[10px]">
                {[
                  { traitType: tl('Параметр', 'Param'), content: tl('АТК +15%', 'ATK +15%') },
                  { traitType: tl('Стихия', 'Element Rate'), content: tl('Огонь ×50%', 'Fire * 50%') },
                  { traitType: tl('Снаряжение', 'Equip Type'), content: tl('Тяжёлая броня', 'Heavy Armor') },
                  { traitType: tl('Тип навыков', 'Skill Type'), content: tl('Магия', 'Magic') },
                  { traitType: tl('Защита', 'State Resist'), content: tl('Яд', 'Poison') },
                ].map((preset) => (
                  <button
                    key={preset.content}
                    onClick={() =>
                      updateSelected({
                        traits: [
                          ...(selected.traits || []),
                          { id: `tr_${Date.now()}_${Math.random()}`, ...preset },
                        ],
                      })
                    }
                    className="rounded border border-[#242d3d] bg-[#161c2a] px-1.5 py-0.5 text-slate-300 hover:border-[#2ce8f5] cursor-pointer"
                  >
                    + {preset.content}
                  </button>
                ))}
              </div>
              <div className="rounded-lg border border-[#242d3d] bg-[#121722] overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#242d3d] bg-[#141a26] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-2.5 py-1.5 w-32">{t.dbTraitTypeCol}</th>
                      <th className="px-2.5 py-1.5">{t.dbTraitContentCol}</th>
                      <th className="w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#242d3d]/60">
                    {(selected.traits || []).map((tr) => (
                      <tr key={tr.id}>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={tr.traitType}
                            onChange={(e) =>
                              updateSelected({
                                traits: (selected.traits || []).map((x) =>
                                  x.id === tr.id ? { ...x, traitType: e.target.value } : x,
                                ),
                              })
                            }
                            className="w-full rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-[#2ce8f5]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={tr.content}
                            onChange={(e) =>
                              updateSelected({
                                traits: (selected.traits || []).map((x) =>
                                  x.id === tr.id ? { ...x, content: e.target.value } : x,
                                ),
                              })
                            }
                            className="w-full rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-white"
                          />
                        </td>
                        <td className="px-1.5 text-center">
                          <button
                            onClick={() =>
                              updateSelected({
                                traits: (selected.traits || []).filter((x) => x.id !== tr.id),
                              })
                            }
                            className="text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Custom Gameplay Stats */}
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#63c74d]">
                  {t.stepStatsTitle}
                </span>
                <button
                  onClick={() => {
                    const base = getCharacterEffectiveStats(selected);
                    updateSelected({
                      customStats: [
                        ...base,
                        {
                          id: `stat_${Date.now()}`,
                          name: `Stat ${base.length + 1}`,
                          type: 'number',
                          value: '10',
                          showInHud: true,
                        },
                      ],
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {t.addCustomStatBtn}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {getCharacterEffectiveStats(selected).map((st) => (
                  <div key={st.id} className="rounded-lg border border-[#242d3d] bg-[#121722] p-2 space-y-1">
                    <input
                      type="text"
                      value={st.name}
                      onChange={(e) =>
                        updateSelected({
                          customStats: getCharacterEffectiveStats(selected).map((x) =>
                            x.id === st.id ? { ...x, name: e.target.value } : x,
                          ),
                        })
                      }
                      className="w-full bg-transparent text-[10px] font-bold text-[#2ce8f5] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={st.value}
                      onChange={(e) =>
                        updateSelected({
                          customStats: getCharacterEffectiveStats(selected).map((x) =>
                            x.id === st.id ? { ...x, value: e.target.value } : x,
                          ),
                        })
                      }
                      className="w-full rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-xs text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

</>)}
            {/* Note Box */}
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3.5 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.dbNoteTitle}
              </div>
              <textarea
                rows={4}
                value={selected.note || ''}
                onChange={(e) => updateSelected({ note: e.target.value })}
                placeholder={tl('Заметки для себя: идеи, особенности персонажа…', 'Notes for yourself: ideas, character quirks…')}
                className="w-full rounded-lg border border-[#242d3d] bg-[#121722] px-2.5 py-2 font-mono text-xs text-slate-200"
              />
            </div>
          </aside>
        </div>
      ) : (
        /* Main 3-Column Pixel & Modular Studio */
        <div className="flex-1 grid grid-cols-12 overflow-hidden">
        {/* LEFT COLUMN: PIXEL ARSENAL + ENDESGA 32 + ADVANCED SPRITE LAYERS */}
        <aside className="col-span-12 md:col-span-3 border-r border-[#242d3d] bg-[#121722] p-3.5 flex flex-col gap-3.5 overflow-y-auto">
          {/* PIXEL ARSENAL */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              <span>{t.pixelArsenal}</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title={`${t.toolUndo} (${kbd('Ctrl+Z')})`}
                  className="rounded border border-[#242d3d] bg-[#181f2e] p-1 text-slate-200 disabled:opacity-35 cursor-pointer"
                >
                  <Undo2 className="h-3 w-3" />
                </button>
                <button
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title={`${t.toolRedo} (${kbd('Ctrl+Y')})`}
                  className="rounded border border-[#242d3d] bg-[#181f2e] p-1 text-slate-200 disabled:opacity-35 cursor-pointer"
                >
                  <Redo2 className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'pen', label: t.toolPen, icon: <Pencil className="h-3.5 w-3.5" /> },
                  { id: 'bucket', label: t.toolBucket, icon: <PaintBucket className="h-3.5 w-3.5" /> },
                  { id: 'picker', label: t.toolPicker, icon: <Droplet className="h-3.5 w-3.5" /> },
                  { id: 'eraser', label: t.toolEraser, icon: <Eraser className="h-3.5 w-3.5" /> },
                  { id: 'select', label: t.toolSelect, icon: <BoxSelect className="h-3.5 w-3.5" /> },
                  { id: 'move', label: t.toolMove, icon: <Move className="h-3.5 w-3.5" /> },
                  { id: 'swap', label: t.toolSwap, icon: <RefreshCw className="h-3.5 w-3.5" /> },
                ] as { id: PixelTool; label: string; icon: React.ReactNode }[]
              ).map((tool) => (
                <button
                  key={tool.id}
                  onClick={() => setActiveTool(tool.id)}
                  className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 text-[10px] font-medium transition cursor-pointer ${
                    activeTool === tool.id
                      ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white'
                      : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {tool.icon}
                  <span className="truncate w-full text-center px-0.5">{tool.label}</span>
                </button>
              ))}
              <button
                onClick={() => setMirrorX((m) => !m)}
                className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 text-[10px] font-medium cursor-pointer ${
                  mirrorX
                    ? 'border-[#feae34] bg-[#feae34]/20 text-[#fee761]'
                    : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                {t.toolMirror}
              </button>
            </div>

            {/* Transform Selection / Frame + Canvas Size + Onion Skin */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={rotateSelection90}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] py-1 text-[10px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
              >
                <RotateCw className="h-3 w-3" />
                {t.toolRotate}
              </button>
              <button
                onClick={flipSelectionHorizontal}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] py-1 text-[10px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
              >
                <FlipHorizontal2 className="h-3 w-3" />
                {t.toolFlipSel}
              </button>
              <button
                onClick={() =>
                  commitFrameGrid(
                    renderModularPixelFrame(selected, activeAnim, safeFrameIdx, previewExp),
                    true,
                  )
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] py-1 text-[10px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                {t.toolSync}
              </button>
            </div>

            {selection && (
              <button
                onClick={() => setSelection(null)}
                className="w-full rounded-lg border border-[#2ce8f5]/40 bg-[#2ce8f5]/10 py-1 text-[10px] text-[#2ce8f5] cursor-pointer"
              >
                {t.clearSelection}
              </button>
            )}

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <label className="flex items-center justify-between rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1">
                <span className="text-slate-400">{t.canvasSizeLabel}:</span>
                <select
                  value={gridSize}
                  onChange={(e) => changeCanvasSize(Number(e.target.value) as SpriteCanvasSize)}
                  className="bg-transparent font-bold text-[#2ce8f5] focus:outline-none cursor-pointer"
                >
                  {CANVAS_SIZES.map((sz) => (
                    <option key={sz} value={sz} className="bg-[#121722]">
                      {sz}×{sz}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1">
                <span className="text-slate-400">{t.brushNib}:</span>
                <div className="flex gap-0.5">
                  {[1, 2, 3].map((nib) => (
                    <button
                      key={nib}
                      onClick={() => setBrushNib(nib)}
                      className={`px-1.5 rounded text-[10px] font-bold cursor-pointer ${
                        brushNib === nib ? 'bg-[#0099db] text-white' : 'text-slate-400'
                      }`}
                    >
                      {nib}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <button
                onClick={() => setShowGrid((g) => !g)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1 cursor-pointer ${
                  showGrid
                    ? 'border-[#2ce8f5]/50 bg-[#2ce8f5]/15 text-[#2ce8f5]'
                    : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
                }`}
              >
                <Grid2X2 className="h-3 w-3" />
                {t.gridLabel}
              </button>
              <button
                onClick={() => setOnionSkin((o) => !o)}
                className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1 cursor-pointer ${
                  onionSkin
                    ? 'border-[#feae34]/60 bg-[#feae34]/15 text-[#fee761]'
                    : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
                }`}
              >
                <Layers className="h-3 w-3" />
                {t.onionSkin}
              </button>
            </div>
          </div>

          {/* PALETTE ENDESGA 32 */}
          <div className="space-y-2 border-t border-[#242d3d] pt-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wider text-slate-400">
                {t.paletteTitle} <span className="text-[#feae34]">Endesga 32</span>
              </span>
              <span className="font-mono text-slate-300 uppercase">{activeColor}</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-[#242d3d] bg-[#181f2e] p-1.5">
              <span
                className="h-6 w-6 rounded border border-white/25 shrink-0"
                style={{ backgroundColor: activeColor }}
              />
              <input
                type="color"
                value={activeColor}
                onChange={(e) => setActiveColor(e.target.value)}
                className="h-6 w-full cursor-pointer bg-transparent"
              />
            </div>
            <div className="grid grid-cols-8 gap-1">
              {ENDESGA_32.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    setActiveColor(c);
                    if (activeTool === 'eraser') setActiveTool('pen');
                  }}
                  className={`aspect-square rounded-sm border cursor-pointer transition ${
                    activeColor.toLowerCase() === c.toLowerCase()
                      ? 'border-white scale-110 ring-1 ring-[#2ce8f5] z-10'
                      : 'border-black/40 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {/* ADVANCED SPRITE LAYERS (Visibility, Lock, Opacity, Order, + Custom Layer) */}
          <div className="space-y-1.5 border-t border-[#242d3d] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.spriteLayers}
              </span>
              <button
                onClick={addCustomLayer}
                className="text-[10px] font-semibold text-[#2ce8f5] hover:underline cursor-pointer"
              >
                {t.addCustomLayer}
              </button>
            </div>

            {spriteLayers.map((layer, idx) => {
              const isSel = layer.id === activeLayerObj?.id;
              return (
                <div
                  key={layer.id}
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`rounded-lg border p-2 space-y-1.5 cursor-pointer transition ${
                    isSel
                      ? 'border-[#2ce8f5]/70 bg-[#182334]'
                      : 'border-[#242d3d] bg-[#181f2e]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayers(
                            spriteLayers.map((l) =>
                              l.id === layer.id ? { ...l, visible: !l.visible } : l,
                            ),
                          );
                        }}
                        className="text-slate-300 hover:text-white cursor-pointer"
                      >
                        {layer.visible ? (
                          <Eye className="h-3.5 w-3.5 text-[#2ce8f5]" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </button>
                      <span
                        className={`truncate text-[11px] ${
                          layer.visible ? 'text-slate-100' : 'text-slate-500'
                        }`}
                      >
                        {getLayerDisplayName(layer)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(idx, -1);
                        }}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          moveLayerOrder(idx, 1);
                        }}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          updateLayers(
                            spriteLayers.map((l) =>
                              l.id === layer.id ? { ...l, locked: !l.locked } : l,
                            ),
                          );
                        }}
                        className="text-slate-400 hover:text-[#feae34] cursor-pointer"
                      >
                        {layer.locked ? (
                          <Lock className="h-3 w-3 text-[#feae34]" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                      </button>
                      {layer.kind === 'custom' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLayers(spriteLayers.filter((l) => l.id !== layer.id));
                          }}
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isSel && (
                    <div className="flex items-center gap-2 text-[10px] text-slate-400">
                      <span>{t.opacityLabel}:</span>
                      <input
                        type="range"
                        min="0.1"
                        max="1"
                        step="0.1"
                        value={layer.opacity}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          updateLayers(
                            spriteLayers.map((l) =>
                              l.id === layer.id ? { ...l, opacity: Number(e.target.value) } : l,
                            ),
                          )
                        }
                        className="flex-1 accent-[#2ce8f5]"
                      />
                      <span>{Math.round(layer.opacity * 100)}%</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER VIEWPORT: PIXEL CANVAS + ONION SKIN + BUST DIALOGUE PREVIEW */}
        <section className="col-span-12 md:col-span-5 border-r border-[#242d3d] bg-[#0b0f17] p-4 flex flex-col justify-between gap-3 overflow-y-auto">
          {/* Top Localized Face Expression Bar & 1:1 Box */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#242d3d] bg-[#131823] px-2 py-1 text-[11px]">
              {EXPRESSIONS.map((exp) => (
                <button
                  key={exp}
                  onClick={() => {
                    setPreviewExp(exp);
                    updateSelected({
                      defaultExpression: exp,
                      pixelAnimations: regenerateModularAnimation({
                        ...selected,
                        defaultExpression: exp,
                      }),
                    });
                  }}
                  className={`rounded-md px-2 py-0.5 cursor-pointer ${
                    previewExp === exp
                      ? 'bg-[#0099db] text-white font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.expressionNames[exp]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#131823] px-2 py-1">
                <PixelSpriteCanvas grid={activeGrid} size={24} />
                <span className="text-[10px] text-slate-400">{t.gameBoxLabel}</span>
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => setZoomPx((z) => Math.max(224, z - 32))}
                  className="rounded border border-[#242d3d] bg-[#131823] px-2 py-0.5 text-xs hover:bg-white/10 cursor-pointer"
                >
                  -
                </button>
                <button
                  onClick={() => setZoomPx((z) => Math.min(368, z + 32))}
                  className="rounded border border-[#242d3d] bg-[#131823] px-2 py-0.5 text-xs hover:bg-white/10 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {layerToast && (
            <div className="rounded-lg border border-[#feae34]/50 bg-[#feae34]/15 px-3 py-1 text-center text-xs font-semibold text-[#fee761]">
              {layerToast}
            </div>
          )}

          {/* Interactive Pixel Grid Canvas */}
          <div className="flex-1 flex flex-col items-center justify-center gap-2">
            <div
              ref={canvasWrapRef}
              onMouseDown={(e) => {
                isPaintingRef.current = true;
                const cell = getCellFromMouse(e);
                if (!cell) return;
                if (activeTool === 'select') {
                  selStartRef.current = cell;
                  setSelection({ x1: cell.x, y1: cell.y, x2: cell.x, y2: cell.y });
                } else if (activeTool === 'move') {
                  if (!checkLocked()) {
                    moveStartRef.current = { x: cell.x, y: cell.y, origGrid: clonePixelGrid(activeGrid) };
                  }
                } else {
                  paintAtCell(cell.x, cell.y, true);
                }
              }}
              onMouseMove={(e) => {
                const cell = getCellFromMouse(e);
                if (!cell) {
                  setHoverPixel(null);
                  return;
                }
                setHoverPixel({
                  x: cell.x,
                  y: cell.y,
                  color: activeGrid[cell.y]?.[cell.x] || 'transparent',
                });

                if (!isPaintingRef.current) return;

                if (activeTool === 'select' && selStartRef.current) {
                  setSelection({
                    x1: selStartRef.current.x,
                    y1: selStartRef.current.y,
                    x2: cell.x,
                    y2: cell.y,
                  });
                } else if (activeTool === 'move' && moveStartRef.current) {
                  const dx = cell.x - moveStartRef.current.x;
                  const dy = cell.y - moveStartRef.current.y;
                  const orig = moveStartRef.current.origGrid;
                  const next = clonePixelGrid(orig);
                  const box = normSel || { x1: 0, y1: 0, x2: gridSize - 1, y2: gridSize - 1 };
                  for (let y = box.y1; y <= box.y2; y++) {
                    for (let x = box.x1; x <= box.x2; x++) {
                      next[y][x] = '';
                    }
                  }
                  for (let y = box.y1; y <= box.y2; y++) {
                    for (let x = box.x1; x <= box.x2; x++) {
                      const tx = x + dx;
                      const ty = y + dy;
                      if (tx >= 0 && ty >= 0 && tx < gridSize && ty < gridSize) {
                        next[ty][tx] = orig[y][x];
                      }
                    }
                  }
                  commitFrameGrid(next, false);
                } else if (activeTool === 'pen' || activeTool === 'eraser') {
                  paintAtCell(cell.x, cell.y, false);
                }
              }}
              onMouseUp={() => {
                if (activeTool === 'move' && moveStartRef.current) {
                  setUndoStack((u) => [...u.slice(-24), moveStartRef.current!.origGrid]);
                  moveStartRef.current = null;
                }
                isPaintingRef.current = false;
                selStartRef.current = null;
              }}
              onMouseLeave={() => {
                isPaintingRef.current = false;
                selStartRef.current = null;
                moveStartRef.current = null;
                setHoverPixel(null);
              }}
              style={{ width: zoomPx, height: zoomPx }}
              className="relative rounded-xl border border-[#2ce8f5]/40 bg-[#101520] shadow-2xl cursor-crosshair select-none overflow-hidden"
            >
              <PixelSpriteCanvas
                grid={activeGrid}
                onionGrid={prevOnionGrid}
                size={zoomPx}
                showChecker
              />

              {showGrid && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
                    backgroundSize: `${zoomPx / gridSize}px ${zoomPx / gridSize}px`,
                  }}
                />
              )}

              {normSel && (
                <div
                  className="pointer-events-none absolute border-2 border-dashed border-[#2ce8f5] bg-[#2ce8f5]/10"
                  style={{
                    left: `${(normSel.x1 / gridSize) * 100}%`,
                    top: `${(normSel.y1 / gridSize) * 100}%`,
                    width: `${((normSel.x2 - normSel.x1 + 1) / gridSize) * 100}%`,
                    height: `${((normSel.y2 - normSel.y1 + 1) / gridSize) * 100}%`,
                  }}
                />
              )}

              {mirrorX && (
                <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[1px] bg-[#feae34]/70" />
              )}

              {hoverPixel && (
                <div className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/75 px-2 py-0.5 text-[10px] font-mono text-slate-200">
                  X:{hoverPixel.x} Y:{hoverPixel.y} | {hoverPixel.color}
                </div>
              )}
            </div>
          </div>

          {/* LIVE DIALOGUE BUST / PORTRAIT PREVIEW */}
          <div className="rounded-xl border border-[#242d3d] bg-[#131823] p-2.5 flex items-center gap-3">
            <CharacterAvatar
              character={selected}
              expression={previewExp}
              size={64}
              className="shrink-0 rounded-xl border border-[#242d3d]"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                {t.liveDialoguePreview} • {t.expressionNames[previewExp]}
              </div>
              <div className="text-xs font-bold" style={{ color: selected.themeColor }}>
                {selected.name} <span className="text-slate-400 font-normal">({selected.role})</span>
              </div>
              <div className="truncate text-[11px] italic text-slate-300">
                {selected.bio || '...'}
              </div>
            </div>
            <button
              onClick={() => playVoiceBlip(selected.voicePitch)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2ce8f5]/35 bg-[#2ce8f5]/10 px-2.5 py-2 text-[11px] font-medium text-[#2ce8f5] hover:bg-[#2ce8f5]/20 cursor-pointer shrink-0"
            >
              <Volume2 className="h-3.5 w-3.5" />
              {Math.round(selected.voicePitch * 140)}Hz
            </button>
          </div>
        </section>

        {/* RIGHT PANEL: MODULAR AVATAR BUILDER + BIO + RPG STATS */}
        <aside className="col-span-12 md:col-span-4 bg-[#121722] p-4 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">{t.modularAvatarBuilder}</h3>
              <p className="text-[11px] text-slate-400">{t.modularAvatarDesc}</p>
            </div>
            <span className="rounded bg-[#feae34]/20 border border-[#feae34]/40 px-2 py-0.5 text-[10px] font-bold text-[#feae34]">
              {t.beginnerMode}
            </span>
          </div>

          {/* 1. BASE ARCHETYPE */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.stepBaseArchetype}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {ARCHETYPES.map((arch) => {
                const active = (selected.avatar.archetype || 'hero') === arch.id;
                return (
                  <button
                    key={arch.id}
                    onClick={() =>
                      applyModularChange({
                        archetype: arch.id,
                        outfitStyle: arch.outfit,
                        heldItem: arch.held,
                      })
                    }
                    className={`rounded-xl border py-2 px-2 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {t.archetypeNames[arch.id]}
                  </button>
                );
              })}
              <button
                onClick={randomizeAll}
                className="rounded-xl border border-[#242d3d] bg-[#181f2e] py-2 px-2 text-xs font-semibold text-[#feae34] hover:border-[#feae34]/60 cursor-pointer flex items-center justify-center gap-1"
              >
                <Shuffle className="h-3.5 w-3.5" />
                {t.charRandomize}
              </button>
            </div>
          </div>

          {/* 2. HAIRSTYLE & TINT */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.stepHairTint}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selected.avatar.hairStyle}
                onChange={(e) => applyModularChange({ hairStyle: e.target.value as HairStyle })}
                className="flex-1 rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-2 text-xs text-white"
              >
                {(['spiky', 'short', 'long', 'bob', 'hood', 'none'] as HairStyle[]).map((h) => (
                  <option key={h} value={h}>
                    {t.hairNames[h]}
                  </option>
                ))}
              </select>
              <input
                type="color"
                value={selected.avatar.hairColor}
                onChange={(e) => applyModularChange({ hairColor: e.target.value })}
                className="h-9 w-11 rounded-lg border border-[#242d3d] bg-[#181f2e] cursor-pointer"
              />
            </div>
          </div>

          {/* 3. OUTFITS & ARMOR */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.stepOutfitsArmor}
            </div>
            <div className="space-y-1.5">
              {OUTFIT_IDS.map((oId) => {
                const active = selected.avatar.outfitStyle === oId;
                return (
                  <button
                    key={oId}
                    onClick={() => applyModularChange({ outfitStyle: oId })}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition cursor-pointer ${
                      active
                        ? 'border-[#2ce8f5] bg-[#0099db]/20 text-white font-semibold'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span>{t.outfitNames[oId]}</span>
                    <span className="text-[10px] text-slate-400">{OUTFIT_TIERS[oId]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. GEAR & WEAPONRY */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.stepGearWeaponry}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[10px] text-slate-400">
                <span className="uppercase">{t.heldItemLabel}</span>
                <select
                  value={selected.avatar.heldItem || 'broadsword'}
                  onChange={(e) => applyModularChange({ heldItem: e.target.value as HeldWeapon })}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-2 text-xs text-[#2ce8f5] font-medium"
                >
                  {HELD_ITEMS.map((item) => (
                    <option key={item} value={item}>
                      {t.weaponNames[item]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-[10px] text-slate-400">
                <span className="uppercase">{t.amuletLabel}</span>
                <select
                  value={selected.avatar.amulet || 'sunstone'}
                  onChange={(e) => applyModularChange({ amulet: e.target.value as AmuletRelic })}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-2 text-xs text-[#feae34] font-medium"
                >
                  {AMULETS.map((am) => (
                    <option key={am} value={am}>
                      {t.amuletNames[am]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* 5. DIALOGUE, PROFILE & BIO */}
          <div className="space-y-2 border-t border-[#242d3d] pt-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.stepDialogueProfile}
            </div>
            <input
              type="text"
              value={selected.name}
              onChange={(e) => updateSelected({ name: e.target.value })}
              placeholder={t.heroNamePlaceholder}
              className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={selected.role}
              onChange={(e) => updateSelected({ role: e.target.value })}
              placeholder={t.partyRolePlaceholder}
              className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs text-slate-200"
            />
            <textarea
              rows={2}
              value={selected.bio}
              onChange={(e) => updateSelected({ bio: e.target.value })}
              placeholder={t.bioPlaceholder}
              className="w-full rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs text-slate-200"
            />
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>{t.charVoicePitch}</span>
                <span className="text-[#2ce8f5]">{selected.voicePitch.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.05"
                value={selected.voicePitch}
                onChange={(e) => updateSelected({ voicePitch: Number(e.target.value) })}
                className="w-full accent-[#2ce8f5]"
              />
            </div>
          </div>

          {/* 6. FULLY CUSTOM STATS & GAMEPLAY ATTRIBUTES */}
          <div className="space-y-2.5 border-t border-[#242d3d] pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#63c74d]">
                {t.stepStatsTitle}
              </div>
              <button
                onClick={() => {
                  const base = getCharacterEffectiveStats(selected);
                  const nextStat: CustomCharacterStat = {
                    id: `stat_${Date.now()}`,
                    name: `Stat ${base.length + 1}`,
                    type: 'number',
                    value: '10',
                    showInHud: true,
                  };
                  updateSelected({ customStats: [...base, nextStat] });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2 py-1 text-[10px] font-semibold text-white hover:brightness-110 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                {t.addCustomStatBtn}
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              <span className="text-slate-500 mr-0.5">{t.presetStatsLabel}:</span>
              {[
                { name: 'Mana', value: '50', maxValue: '50' },
                { name: 'Strength', value: '10', maxValue: '' },
                { name: 'Agility', value: '10', maxValue: '' },
                { name: 'Luck', value: '5', maxValue: '' },
                { name: 'Armor', value: '0', maxValue: '' },
              ].map((preset) => (
                <button
                  key={preset.name}
                  onClick={() => {
                    const base = getCharacterEffectiveStats(selected);
                    const nextStat: CustomCharacterStat = {
                      id: `stat_${preset.name.toLowerCase()}_${Date.now()}`,
                      name: preset.name,
                      type: 'number',
                      value: preset.value,
                      maxValue: preset.maxValue || undefined,
                      showInHud: true,
                    };
                    updateSelected({ customStats: [...base, nextStat] });
                  }}
                  className="rounded border border-[#242d3d] bg-[#181f2e] px-1.5 py-0.5 text-slate-300 hover:border-[#2ce8f5] cursor-pointer"
                >
                  + {preset.name}
                </button>
              ))}
            </div>

            {/* Custom Attribute Rows */}
            <div className="space-y-1.5">
              {getCharacterEffectiveStats(selected).map((st) => {
                const commitStats = (nextList: CustomCharacterStat[]) => {
                  const hpStat = nextList.find((x) => x.id === 'hp');
                  const spdStat = nextList.find((x) => x.id === 'speed');
                  const atkStat = nextList.find((x) => x.id === 'attack');
                  updateSelected({
                    customStats: nextList,
                    stats: {
                      hp: Number(hpStat?.value ?? selected.stats?.hp ?? 100) || 100,
                      speed: Number(spdStat?.value ?? selected.stats?.speed ?? 5) || 5,
                      attack: Number(atkStat?.value ?? selected.stats?.attack ?? 15) || 0,
                      startingItems: selected.stats?.startingItems ?? '',
                      relationshipFlagId: selected.stats?.relationshipFlagId,
                    },
                  });
                };

                const patchStat = (patch: Partial<CustomCharacterStat>) => {
                  const list = getCharacterEffectiveStats(selected).map((item) => {
                    if (item.id !== st.id) return item;
                    const merged = { ...item, ...patch };
                    if (patch.type === 'boolean' && merged.value !== 'true' && merged.value !== 'false') {
                      merged.value = 'false';
                      merged.maxValue = undefined;
                    } else if (patch.type === 'number' && Number.isNaN(Number(merged.value))) {
                      merged.value = '0';
                    }
                    return merged;
                  });
                  commitStats(list);
                };

                return (
                  <div
                    key={st.id}
                    className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2 space-y-1.5 text-[10px]"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={st.name}
                        placeholder={t.statNamePlaceholder}
                        onChange={(e) => patchStat({ name: e.target.value })}
                        className="flex-1 min-w-0 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-xs font-semibold text-white"
                      />
                      <select
                        value={st.type}
                        onChange={(e) => patchStat({ type: e.target.value as VariableValueType })}
                        className="rounded border border-[#242d3d] bg-[#161c2a] px-1.5 py-1 text-[10px] text-slate-200"
                      >
                        <option value="number">{t.varTypeNames.number}</option>
                        <option value="text">{t.varTypeNames.text}</option>
                        <option value="boolean">{t.varTypeNames.boolean}</option>
                      </select>
                      <button
                        onClick={() =>
                          commitStats(
                            getCharacterEffectiveStats(selected).filter((item) => item.id !== st.id),
                          )
                        }
                        className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {st.type === 'boolean' ? (
                        <select
                          value={st.value === 'true' ? 'true' : 'false'}
                          onChange={(e) => patchStat({ value: e.target.value })}
                          className="flex-1 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-xs text-[#2ce8f5]"
                        >
                          <option value="false">{t.boolFalseLabel}</option>
                          <option value="true">{t.boolTrueLabel}</option>
                        </select>
                      ) : (
                        <input
                          type={st.type === 'number' ? 'number' : 'text'}
                          value={st.value}
                          onChange={(e) => patchStat({ value: e.target.value })}
                          className="flex-1 min-w-0 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-xs text-white"
                        />
                      )}

                      {st.type === 'number' && (
                        <input
                          type="text"
                          value={st.maxValue || ''}
                          placeholder={t.statMaxLabel}
                          onChange={(e) => patchStat({ maxValue: e.target.value || undefined })}
                          className="w-16 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-xs text-slate-300"
                        />
                      )}

                      <label className="flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={st.showInHud !== false}
                          onChange={(e) => patchStat({ showInHud: e.target.checked })}
                        />
                        {t.showInHudLabel}
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <label className="space-y-1">
                <span className="text-slate-400">{t.startingItemsLabel}</span>
                <input
                  type="text"
                  value={selected.stats?.startingItems ?? ''}
                  onChange={(e) =>
                    updateSelected({
                      stats: {
                        hp: selected.stats?.hp ?? 100,
                        speed: selected.stats?.speed ?? 5,
                        attack: selected.stats?.attack ?? 15,
                        startingItems: e.target.value,
                        relationshipFlagId: selected.stats?.relationshipFlagId,
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1.5 text-xs text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">{t.relationshipFlagLabel}</span>
                <select
                  value={selected.stats?.relationshipFlagId ?? ''}
                  onChange={(e) =>
                    updateSelected({
                      stats: {
                        hp: selected.stats?.hp ?? 100,
                        speed: selected.stats?.speed ?? 5,
                        attack: selected.stats?.attack ?? 15,
                        startingItems: selected.stats?.startingItems ?? '',
                        relationshipFlagId: e.target.value || undefined,
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1.5 text-xs text-white"
                >
                  <option value="">--</option>
                  {project.variables.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              onClick={randomizeAll}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#feae34]/40 bg-[#feae34]/15 py-2 text-xs font-semibold text-[#fee761] hover:bg-[#feae34]/25 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t.generateRandomVar}
            </button>
          </div>
        </aside>
      </div>
      )}

{!vnLite && (<>
      {/* BOTTOM ANIMATION TIMELINE BAR */}
      <div className="shrink-0 border-t border-[#242d3d] bg-[#101520] px-4 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Localized Animation State Tabs */}
          <div className="flex flex-wrap items-center gap-1">
            {ANIMATION_DEFINITIONS.map((def) => {
              const count = animations[def.key]?.length || def.defaultFrames;
              const active = activeAnim === def.key;
              return (
                <button
                  key={def.key}
                  onClick={() => {
                    setActiveAnim(def.key);
                    setFrameIdx(0);
                    setIsPlayingAnim(false);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#2ce8f5]/20 text-[#2ce8f5] border border-[#2ce8f5]/50 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.animNames[def.key]} ({count})
                </button>
              );
            })}
          </div>

          {/* Playback, Frame Duration, Duplicate, Test in Game Window */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setFrameIdx((i) => (i - 1 + currentFrames.length) % currentFrames.length)}
              className="rounded-lg border border-[#242d3d] bg-[#181f2e] p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setIsPlayingAnim((p) => !p)}
              className="rounded-lg bg-[#3e8948] px-3 py-1.5 text-white hover:brightness-110 cursor-pointer"
            >
              {isPlayingAnim ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={() => setFrameIdx((i) => (i + 1) % currentFrames.length)}
              className="rounded-lg border border-[#242d3d] bg-[#181f2e] p-1.5 text-slate-300 hover:text-white cursor-pointer"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>

            <label className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-[11px] text-slate-300">
              <span>{t.frameDurationMs}:</span>
              <input
                type="number"
                min={40}
                max={5000}
                step={20}
                value={activeFrameDurationMs}
                onChange={(e) => updateFrameDuration(Number(e.target.value) || 120)}
                className="w-14 bg-transparent text-[#2ce8f5] font-mono focus:outline-none"
              />
            </label>

            <select
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-[11px] text-slate-200"
            >
              <option value={4}>{t.speedLabel}: 4 FPS</option>
              <option value={8}>{t.speedLabel}: 8 FPS</option>
              <option value={12}>{t.speedLabel}: 12 FPS</option>
            </select>

            <button
              onClick={duplicateCurrentFrame}
              title={t.duplicateFrame}
              className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2.5 py-1 text-[11px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              {t.duplicateFrame}
            </button>

            {onTestInGame && (
              <button
                onClick={onTestInGame}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2ce8f5] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                {t.testInGameWindow}
              </button>
            )}
          </div>
        </div>

        {/* Frame Thumbnails Strip with Individual ms + Delete */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {currentFrames.map((fr, idx) => {
            const active = idx === safeFrameIdx;
            const ms = currentDurations[idx] || Math.round(1000 / fps);
            return (
              <div
                key={idx}
                onClick={() => setFrameIdx(idx)}
                className={`group shrink-0 rounded-xl border p-1.5 cursor-pointer transition flex flex-col items-center gap-1 min-w-[78px] relative ${
                  active
                    ? 'border-[#2ce8f5] bg-[#182334]'
                    : 'border-[#242d3d] bg-[#141925] hover:border-slate-500'
                }`}
              >
                <div className="w-full flex justify-between text-[9px] text-slate-400">
                  <span>F{idx + 1}</span>
                  <span>{ms}ms</span>
                </div>
                <PixelSpriteCanvas grid={fr} size={36} showChecker />
                {currentFrames.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteCurrentFrame(idx);
                    }}
                    title={t.deleteFrame}
                    className="opacity-0 group-hover:opacity-100 absolute -top-1.5 -right-1.5 rounded-full bg-rose-500 p-0.5 text-white shadow cursor-pointer"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            onClick={() => {
              const duplicated = clonePixelGrid(activeGrid);
              updateSelected({
                pixelAnimations: {
                  ...animations,
                  [activeAnim]: [...currentFrames, duplicated],
                },
              });
              setFrameIdx(currentFrames.length);
            }}
            className="shrink-0 h-[66px] w-[78px] rounded-xl border border-dashed border-[#242d3d] bg-[#141925] hover:border-[#2ce8f5]/60 flex flex-col items-center justify-center gap-1 text-[10px] text-slate-400 hover:text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t.newFrame}
          </button>
        </div>
      </div>
</>)}
    </div>
  );
};
