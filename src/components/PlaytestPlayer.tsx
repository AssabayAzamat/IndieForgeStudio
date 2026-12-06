import { chibiBattler } from '../engine3d/chibi';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogicRuntime, type LogicState } from '../logic/engine';
import { logicItemList, projectRules } from '../logic/project';
import { LOGIC_TRIGGERS, runLogicTrigger } from '../logic/triggers';
import { goalMet, interpolateText } from '../utils/textVars';
import { defaultGoalHint } from './PlotNodeExtras';
import type { GameplayGoal, PlotNode } from '../types/game';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bug,
  CheckCircle2,
  Download,
  Film,
  Globe,
  Maximize2,
  Monitor,
  Store,
  Package,
  Pause,
  Play,
  RotateCcw,
  Smartphone,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CharacterExpression,
  GameProject,
  LanguageCode,
  SfxType,
  SpriteAnimKey,
  StudioTab,
  TileType,
  VariableOp,
} from '../types/game';
import type { SteamStatus } from '../types/electron';
import type { TranslationStrings } from '../i18n/translations';
import {
  resolveEffectiveUI,
  resolveMenuButtons,
} from '../utils/uiTheme';
import { CharacterAvatar } from './CharacterAvatar';
import { VnHtml, vnPortraitHtml } from './VnHtml';
import { vnKit } from '../utils/vnKit';
import { VN_GAME_LABELS } from '../utils/vnPresets';
import { SceneBackdrop } from './SceneBackdrop';
import { PixelTileSvg, isTileWalkable } from './PixelTileIcon';
import { Map3DGL } from './Map3DGL';
import { MAP3D_OBJECT_CATALOG } from '../utils/map3dCatalog';
import { PixelSpriteCanvas } from './PixelSpriteCanvas';
import { ensureCharacterAnimations } from '../utils/pixelSpriteEngine';
import { playVoiceBlip } from './CharacterEditor';
import { getCameraClass } from './CutsceneEditor';
import { buildSteamExportPayload, buildSteamZipPackage, makeIconPng, makeLetterIconPng } from '../utils/steamExport';
import {
  exportPersonalLauncherToDisk,
  exportSteamPackageToDisk,
  exportZipArchive,
  fetchSteamStatus,
} from '../utils/ipcBridge';
import { buildWebGame, webBuildZip } from '../utils/webExport';
import qrcode from 'qrcode-generator';
import { DesktopRelease } from './release/DesktopRelease';
import { IosRelease } from './release/IosRelease';
import { PublishWizard } from './release/PublishWizard';
import { AndroidRelease } from './release/AndroidRelease';
import { audioEngine } from '../utils/audioEngine';
import { validateProject } from '../utils/projectValidation';
import {
  applyVarOperation,
  buildInitialRuntimeVars,
  evaluateCondition,
  findUnifiedVar,
  listUnifiedVariables,
  resolveBranch,
} from '../utils/variableEngine';
import { getUiLang, pickLang, tl } from '../i18n/extra';
import { gameStartNodeId } from '../utils/plotStart';
import { GameSettingsPanel } from './GameSettingsPanel';
import { GS_WORDS, gameLanguagesFor, gameSettingsDefaults, gameSettingsSchemaFor, gsClickValue, type GameSettingsValues } from '../utils/gameSettings';

/** Virtual step shown when a story runs into a missing / unset link (exported game does the same). */
const AUTO_END_ID = '__auto_end';
const AUTO_END_NODE = { id: AUTO_END_ID, type: 'ending', title: '', text: '', choices: [] } as unknown as PlotNode;

interface PlaytestPlayerProps {
  project: GameProject;
  t: TranslationStrings;
  initialSceneId?: string | null;
  initialNodeId?: string | null;
  /** Preset variable values for "play from here with variables". */
  initialVars?: Record<string, string> | null;
  skipTitleScreen?: boolean;
  onNavigate?: (tab: StudioTab) => void;
  /** Opened from «Выпуск»: jump straight to the export block. */
  focusRelease?: boolean;
  /** Persist release settings (Android id, versionCode, key path) in the project. */
  onProjectChange?: (updater: (p: GameProject) => GameProject) => void;
}

interface GameSnapshot {
  sceneId: string;
  nodeId: string | null;
  vars: Record<string, string>;
  playerPos: { x: number; y: number };
  collectedItems: string[];
}

interface SavedPlayState {
  sceneId: string;
  nodeId: string | null;
  vars: Record<string, string>;
  firedTriggers: Record<string, boolean>;
  collectedItems: string[];
  playerPos: { x: number; y: number };
  logic?: LogicState;
  cast?: { id: string; pos: string; expr?: string }[];
  backlog?: unknown[];
  gameplay?: { nodeId: string; kills: number; elapsed: number } | null;
}

function playSfx(sfx?: SfxType, muted?: boolean) {
  if (!sfx || sfx === 'none' || muted) return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = sfx === 'alert' ? 'sawtooth' : 'sine';
    const base =
      sfx === 'chime' ? 660 : sfx === 'sparkle' ? 880 : sfx === 'alert' ? 240 : 180;
    osc.frequency.setValueAtTime(base, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, ctx.currentTime + 0.14);
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {
    // Ignore
  }
}

export const PlaytestPlayer: React.FC<PlaytestPlayerProps> = ({
  project,
  t,
  initialSceneId = null,
  initialNodeId = null,
  initialVars = null,
  skipTitleScreen = false,
  onNavigate,
  focusRelease,
  onProjectChange,
}) => {
  const releaseRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (focusRelease) releaseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusRelease]);
  /** A plot "gameplay" step is running: the map is playable whatever the project genre. */
  const [gameplay, setGameplay] = useState<{ nodeId: string; goal: GameplayGoal; kills: number; startedAt: number; event?: { kind: string; id: string } } | null>(null);
  const gameplayRef = useRef(gameplay);
  gameplayRef.current = gameplay;
  const [gpNow, setGpNow] = useState(0);
  const playMode = gameplay ? 'topdown-rpg' : project.genre;
  const [onTitleScreen, setOnTitleScreen] = useState<boolean>(!skipTitleScreen && !initialNodeId);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [pendingStart, setPendingStart] = useState<{ id: string } | null>(null);
  const [confirmBox, setConfirmBox] = useState<{ text: string; yes: string; onYes: () => void } | null>(null);
  const confirmRef = useRef(confirmBox);
  confirmRef.current = confirmBox;
  const quickRef = useRef<{ save: () => void; load: () => void }>({ save: () => {}, load: () => {} });
  const [sceneId, setSceneId] = useState<string>(
    initialSceneId || project.startingSceneId || project.scenes[0]?.id || '',
  );
  const [activeNodeId, setActiveNodeId] = useState<string | null>(initialNodeId || null);
  const [cutsceneFrameIdx, setCutsceneFrameIdx] = useState<number>(0);
  // word-choice mini-game state (shared logic with the exported game: vnKit.mgStart / mgPick / mgHtml)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [mgState, setMgState] = useState<any>(null);
  const [cwOk, setCwOk] = useState(false);
  const [playerPos, setPlayerPos] = useState<{ x: number; y: number }>({ x: 2, y: 4 });
  const [playerAnim, setPlayerAnim] = useState<SpriteAnimKey>('idle');
  const [animTick, setAnimTick] = useState<number>(0);
  const [vars, setVars] = useState<Record<string, string>>({});
  // the same values without waiting for a re-render: a "branch" step right after a choice must see its effect
  const liveVarsRef = useRef<Record<string, string>>({});
  useEffect(() => {
    liveVarsRef.current = vars;
  }, [vars]);
  const [firedTriggers, setFiredTriggers] = useState<Record<string, boolean>>({});
  const [collectedItems, setCollectedItems] = useState<string[]>([]);
  const [hasSavedRun, setHasSavedRun] = useState<boolean>(false);
  const [stepHistory, setStepHistory] = useState<GameSnapshot[]>([]);
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [gameToast, setGameToast] = useState<string | null>(null);
  const [musicMuted, setMusicMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.35);
  const [showDebugHud, setShowDebugHud] = useState<boolean>(false);
  const [aspectMode, setAspectMode] = useState<'pc' | 'mobile'>('pc');
  const [steamAppId, setSteamAppId] = useState<string>(project.steamAppId || '480');
  const [steamDepotId, setSteamDepotId] = useState<string>(project.steamDepotId || '481');
  const [buildVersion, setBuildVersion] = useState<string>(project.buildVersion || '1.0.0');
  const [steamStatus, setSteamStatus] = useState<SteamStatus | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [webCompress, setWebCompress] = useState<boolean>(true);
  const [phonePreview, setPhonePreview] = useState<{ urls: string[]; svg: string; title?: string; hint?: string } | null>(null);

  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [aboutModalText, setAboutModalText] = useState<string | null>(null);
  // player Settings (shared schema with the exported game: utils/gameSettings)
  const [pgs, setPgs] = useState<GameSettingsValues>(() => gameSettingsDefaults(project));
  const [pgsTab, setPgsTab] = useState<string | null>(null);
  const [runtimeTextSpeed, setRuntimeTextSpeed] = useState<string>(() => String(gameSettingsDefaults(project).textSpeed || 'normal'));
  const [runtimeLang, setRuntimeLang] = useState<LanguageCode>(project.gameLanguage || getUiLang());

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  // ── Visual-novel runtime (shared renderer with the exported game) ──
  const [vnCast, setVnCast] = useState<{ id: string; pos: string; expr?: CharacterExpression | string; fresh?: boolean; anim?: string; hop?: boolean; zoom?: boolean }[]>([]);
  const [backlog, setBacklog] = useState<{ name?: string; color?: string; text: string; choice?: boolean }[]>([]);
  const [vnOverlay, setVnOverlay] = useState<null | 'history' | 'save' | 'load' | 'endings'>(null);
  const [autoMode, setAutoMode] = useState(false);
  const [skipMode, setSkipMode] = useState(false);
  const [, setSlotsVersion] = useState(0);
  const [slotPage, setSlotPage] = useState(0);
  const vnOverlayRef = useRef<string | null>(null);
  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const vnAdvanceRef = useRef<() => void>(() => {});
  const typerRef = useRef<{ done: boolean; finish: () => void; cancel: () => void } | null>(null);
  const typedNodeRef = useRef<string | null>(null);
  const saveStorageKey = `indieforge_play_save_${project.id}`;
  const presetVarsRef = useRef<Record<string, string> | null>(initialVars);
  presetVarsRef.current = initialVars;
  const persistKey = `${saveStorageKey}_persist`;
  const persistIds = useMemo(() => project.variables.filter((v) => v.persistent).map((v) => v.id), [project.variables]);
  /** Persistent variables (kept across playthroughs) override fresh / loaded values. */
  const withPersist = (v: Record<string, string>) => {
    if (!persistIds.length) return v;
    try {
      const p = JSON.parse(localStorage.getItem(persistKey) || '{}');
      persistIds.forEach((id) => {
        if (p[id] !== undefined) v[id] = p[id];
      });
    } catch {
      /* ignore */
    }
    return v;
  };
  const readPersist = (): Record<string, string> => {
    try {
      return JSON.parse(localStorage.getItem(persistKey) || '{}');
    } catch {
      return {};
    }
  };

  const currentScene = project.scenes.find((s) => s.id === sceneId) || project.scenes[0];
  const currentNode = activeNodeId === AUTO_END_ID ? AUTO_END_NODE : activeNodeId ? project.plotNodes.find((n) => n.id === activeNodeId) : null;
  const displayScene =
    currentNode?.sceneId
      ? project.scenes.find((s) => s.id === currentNode.sceneId) || currentScene
      : currentScene;

  const ui = resolveEffectiveUI(project, displayScene);
  const uiRef = useRef(ui);
  uiRef.current = ui;
  // first-person player: never drawn on stage (same rule as the exported game)
  const hiddenCast = useMemo(
    () => (ui.showPlayerSprite ? [] : project.characters.filter((c) => c.isPlayer || c.id === 'char_hero').map((c) => c.id)),
    [ui.showPlayerSprite, project.characters],
  );
  const branchDepthRef = useRef(0);
  const endingsKey = `indieforge_endings_${project.id}`;
  const readEndings = (): string[] => {
    try {
      const a = JSON.parse(localStorage.getItem(endingsKey) || '[]');
      return Array.isArray(a) ? a : [];
    } catch {
      return [];
    }
  };
  const recordEnding = (id: string) => {
    try {
      const l = readEndings();
      if (!l.includes(id)) localStorage.setItem(endingsKey, JSON.stringify([...l, id]));
    } catch {
      /* storage unavailable */
    }
  };
  const visibleMenuButtons = resolveMenuButtons(ui, t).filter((b) => {
    if (!b.showIfVarId) return true;
    const vals: Record<string, string> = { ...readPersist(), __endings: String(readEndings().filter((id) => project.plotNodes.some((n) => n.id === id && n.type === 'ending')).length) };
    if (vals[b.showIfVarId] === undefined) {
      const d = project.variables.find((v) => v.id === b.showIfVarId);
      if (d) vals[b.showIfVarId] = d.initialValue;
    }
    return evaluateCondition(vals, b.showIfVarId, b.showIfOp || 'eq', b.showIfValue ?? 'true');
  });

  const gTrans = project.gameTranslations || {};
  const tr = useCallback(
    (key: string, fallback: string): string => {
      const val = gTrans[key]?.[runtimeLang];
      return val && val.trim() ? val : fallback;
    },
    [gTrans, runtimeLang],
  );
  const varDefsForText = useMemo(
    () => listUnifiedVariables(project).map((v) => ({ id: v.id, name: v.name, displayLabel: v.displayLabel, initialValue: v.initialValue })),
    [project],
  );
  /** Fill {Игрок}, {Character}, {Variable} tokens with live values. */
  const ix = (text: string) => interpolateText(text, { characters: project.characters, vars, varDefs: varDefsForText });
  const charName = (c: { id: string; name: string }) => vars['__name_' + c.id] || tr(`char.${c.id}`, c.name);

  const activeInventory = useMemo(
    () =>
      (project.items || []).filter(
        (it) =>
          collectedItems.includes(it.id) ||
          (it.linkedFlagId ? vars[it.linkedFlagId] === 'true' : false),
      ),
    [project.items, collectedItems, vars],
  );

  const activeCutscene =
    currentNode?.type === 'cutscene'
      ? project.cutscenes.find((c) => c.id === currentNode.cutsceneId)
      : null;
  const activeCutsceneFrame = activeCutscene?.frames[cutsceneFrameIdx];

  const heroChar =
    project.characters.find((c) => c.isPlayer) ||
    project.characters.find((c) => c.id === 'char_hero') ||
    project.characters[project.characters.length - 1] ||
    project.characters[0];

  const validationIssues = useMemo(() => validateProject(project, t), [project, t]);

  useEffect(() => {
    fetchSteamStatus().then(setSteamStatus).catch(() => {});
  }, []);

  const pushLog = useCallback((entry: string) => {
    setEventLog((prev) => [entry, ...prev].slice(0, 20));
  }, []);

  const playMusicById = useCallback(
    (trackId?: string) => {
      if (musicMuted || isPaused) return;
      const track = trackId ? project.musicTracks.find((m) => m.id === trackId) : undefined;
      audioEngine.setVolume(volume);
      audioEngine.playTrack(track || null);
    },
    [musicMuted, isPaused, volume, project.musicTracks],
  );

  useEffect(() => {
    const id = window.setInterval(() => setAnimTick((n) => n + 1), 220);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      audioEngine.stop();
    };
  }, []);

  useEffect(() => {
    if (musicMuted || isPaused) {
      audioEngine.setMuted(true);
      return;
    }
    audioEngine.setMuted(false);

    if (onTitleScreen) {
      playMusicById(project.titleMusicTrackId || displayScene?.musicTrackId);
      return;
    }
    if (activeCutscene?.musicTrackId) {
      playMusicById(activeCutscene.musicTrackId);
      return;
    }
    if (currentNode?.stageEffect === 'silence') {
      playMusicById(undefined);
      return;
    }
    if (currentNode?.musicTrackId) {
      playMusicById(currentNode.musicTrackId);
      return;
    }
    playMusicById(displayScene?.musicTrackId);
  }, [
    onTitleScreen,
    isPaused,
    activeCutscene?.id,
    activeCutscene?.musicTrackId,
    currentNode?.id,
    currentNode?.musicTrackId,
    currentNode?.stageEffect,
    displayScene?.id,
    displayScene?.musicTrackId,
    project.titleMusicTrackId,
    musicMuted,
    playMusicById,
  ]);

  // ── game logic runtime (stats, battles, loot, shops, rules) ──
  const logicRef = useRef<LogicRuntime | null>(null);
  const gpEventRef = useRef<(ev: string, ref: string) => void>(() => {});
  const logicHostRef = useRef<{
    setVar: (id: string, op: 'set' | 'add' | 'sub' | 'toggle', v: string) => void;
    getVar: (id: string) => string | undefined;
    toast: (m: string) => void;
    gotoNode: (id: string) => void;
    teleport: (id: string) => void;
    respawn: () => void;
    gameOver: () => void;
    owned: (id: string, own: boolean) => void;
    sceneId: () => string;
    bg: () => string;
  } | null>(null);
  const makeLogic = useCallback(
    (saved?: LogicState | null) => {
      stageContainerRef.current?.querySelectorAll('.ifl-layer').forEach((n) => n.remove());
      const rules = projectRules(project);
      const h = () => logicHostRef.current!;
      const rt = new LogicRuntime(
        rules,
        {
          container: () => stageContainerRef.current,
          items: () => logicItemList(project),
          characters: () =>
            project.characters.map((c) => ({ id: c.id, name: c.name, color: c.themeColor, image: c.faceImageDataUrl || c.battlerImageDataUrl || (c.avatar ? chibiBattler(c.avatar) : c.customImageDataUrl), isPlayer: c.isPlayer })),
          getVar: (id) => h().getVar(id),
          setVar: (id, op, v) => h().setVar(id, op, v),
          onItemOwned: (id, own) => h().owned(id, own),
          toast: (m) => h().toast(m),
          gotoNode: (id) => h().gotoNode(id),
          teleport: (id) => h().teleport(id),
          respawn: () => h().respawn(),
          gameOver: () => h().gameOver(),
          currentSceneId: () => h().sceneId(),
          battleBackground: () => h().bg(),
          onEvent: (ev, ref) => gpEventRef.current(ev, ref),
          lang: project.gameLanguage || getUiLang(),
        },
        saved,
      );
      logicRef.current = rt;
      return rt;
    },
    [project, t.navPlot],
  );

  const initGame = useCallback(
    (showTitle = true, sceneOverride?: string | null, nodeOverride?: string | null) => {
      const startScene =
        (sceneOverride ? project.scenes.find((s) => s.id === sceneOverride) : undefined) ||
        project.scenes.find((s) => s.id === project.startingSceneId) ||
        project.scenes[0];
      const initialVarsBuilt = { ...withPersist(buildInitialRuntimeVars(project)), ...(nodeOverride && presetVarsRef.current ? presetVarsRef.current : {}) };
      liveVarsRef.current = initialVarsBuilt;
      setVars(initialVarsBuilt);
      setGameplay(null);
      makeLogic(null);
      setFiredTriggers({});
      setCollectedItems([]);
      setStepHistory([]);
      setEventLog([]);
      setGameToast(null);
      setIsPaused(false);
      setVnCast([]);
      setBacklog([]);
      setVnOverlay(null);
      setAutoMode(false);
      setSkipMode(false);
      typedNodeRef.current = null;
      setOnTitleScreen(showTitle && !nodeOverride);
      setCutsceneFrameIdx(0);
      try {
        setHasSavedRun(
          project.autoSaveEnabled !== false && Boolean(localStorage.getItem(saveStorageKey)),
        );
      } catch {
        setHasSavedRun(false);
      }
      if (startScene) {
        setSceneId(startScene.id);
        setPlayerPos({ ...startScene.playerSpawn });
        // Steps are always *entered* (not just shown), so an adventure / battle / cutscene as the first
        // step really starts. Missing steps fall back safely instead of leaving an empty screen.
        setActiveNodeId(null);
        const first = nodeOverride && project.plotNodes.some((n) => n.id === nodeOverride) ? nodeOverride : showTitle ? null : gameStartNodeId(project, startScene.id);
        setPendingStart(first ? { id: first } : null);
      }
    },
    [playMode, project, saveStorageKey, makeLogic],
  );

  useEffect(() => {
    initGame(!skipTitleScreen && !initialNodeId, initialSceneId, initialNodeId);
  }, [project.id, project.genre, initialSceneId, initialNodeId, skipTitleScreen, initialVars]);

  // Logic: HUD visibility, scene-entered / game-start events
  useEffect(() => {
    const rt = logicRef.current;
    if (!rt) return;
    rt.hudVisible = playMode === 'topdown-rpg' && !onTitleScreen && !activeNodeId;
    rt.renderHud();
  });
  const startedRef = useRef(false);
  useEffect(() => {
    const rt = logicRef.current;
    if (!rt || onTitleScreen || !sceneId) return;
    if (!startedRef.current) {
      startedRef.current = true;
      rt.emit('game_start', '');
    }
    rt.emit('scene_entered', sceneId);
  }, [sceneId, onTitleScreen]);
  useEffect(() => () => logicRef.current?.['host'].container()?.querySelectorAll('.ifl-layer').forEach((n) => n.remove()), []);

  // Persist runtime progress when autoSaveEnabled is on
  useEffect(() => {
    if (project.autoSaveEnabled === false || onTitleScreen || !sceneId) return;
    try {
      const payload: SavedPlayState = {
        sceneId,
        nodeId: activeNodeId,
        vars,
        firedTriggers,
        collectedItems,
        playerPos,
        logic: logicRef.current?.serialize(),
        cast: vnCast as SavedPlayState['cast'],
        backlog: backlog.slice(-60),
        gameplay: gameplay ? { nodeId: gameplay.nodeId, kills: gameplay.kills, elapsed: Date.now() - gameplay.startedAt } : null,
      };
      localStorage.setItem(saveStorageKey, JSON.stringify(payload));
      setHasSavedRun(true);
    } catch {
      // Ignore storage failures
    }
  }, [
    project.autoSaveEnabled,
    onTitleScreen,
    sceneId,
    activeNodeId,
    vars,
    firedTriggers,
    collectedItems,
    playerPos,
    saveStorageKey,
    vnCast,
    gameplay?.nodeId,
  ]);

  const startFromTitle = () => {
    setOnTitleScreen(false);
    pushLog(`Started: ${project.title}`);
    const first = gameStartNodeId(project, currentScene?.id);
    if (first) enterNode(first);
  };

  const continueFromSave = () => {
    try {
      const raw = localStorage.getItem(saveStorageKey);
      if (!raw) {
        startFromTitle();
        return;
      }
      const saved = JSON.parse(raw) as SavedPlayState;
      restorePlay(saved);
      pushLog('Loaded saved run');
      return;
    } catch {
      startFromTitle();
    }
  };

  // Typewriter animation
  const fullText = currentNode ? ix(tr(`node.${currentNode.id}`, currentNode.text || '')) : '';
  const typingIntervalMs =
    runtimeTextSpeed === 'fast' ? 8 : runtimeTextSpeed === 'slow' ? 34 : 18;

  const typingCps = runtimeTextSpeed === 'instant' ? 0 : runtimeTextSpeed === 'fast' ? 90 : runtimeTextSpeed === 'slow' ? 28 : 50;
  // window-level options (fullscreen, 3D quality, background mute) only exist in the real game window
  const pgsSchema = gameSettingsSchemaFor(project, gameLanguagesFor(project, project.gameLanguage || getUiLang())).filter(
    (d) => d.key !== 'fullscreen' && d.key !== 'quality' && d.key !== 'muteUnfocused' && d.tab !== 'controls',
  );
  const applyPgsAudio = (v: GameSettingsValues) => {
    const vol = Math.max(0, Math.min(1, (Number(v.master) / 100) * (Number(v.music) / 100) * 0.5));
    setVolume(vol);
    setMusicMuted(vol === 0);
    audioEngine.setVolume(vol);
  };
  const onPgsAction = (act: string, key: string, data: string) => {
    if (act === 'close-settings') return setShowSettingsModal(false);
    if (act === 'gs-tab') return setPgsTab(data);
    if (act === 'gs-reset') {
      const d = gameSettingsDefaults(project);
      setPgs(d);
      setRuntimeTextSpeed(String(d.textSpeed || 'normal'));
      applyPgsAudio(d);
      return;
    }
    const v = gsClickValue(pgsSchema, { ...pgs, lang: runtimeLang }, act, key, data);
    if (v === undefined) return;
    if (key === 'lang') return setRuntimeLang(v as LanguageCode);
    const next = { ...pgs, [key]: v as string | number | boolean };
    setPgs(next);
    if (key === 'textSpeed') setRuntimeTextSpeed(String(v));
    if (key === 'master' || key === 'music') applyPgsAudio(next);
  };
  void typingIntervalMs;

  const allUnifiedVars = useMemo(() => listUnifiedVariables(project), [project]);
  useEffect(() => {
    if (!persistIds.length) return;
    const p = readPersist();
    let ch = false;
    persistIds.forEach((id) => {
      if (vars[id] !== undefined && p[id] !== vars[id]) {
        p[id] = vars[id];
        ch = true;
      }
    });
    if (ch) {
      try {
        localStorage.setItem(persistKey, JSON.stringify(p));
      } catch {
        /* ignore */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vars, persistIds]);
  // stage effect of the step (shake, glitch, noise, fake crash…)
  useEffect(() => {
    const root = stageContainerRef.current;
    if (!root || onTitleScreen) return;
    const eff = currentNode?.stageEffect || 'none';
    vnKit.applyFx(root, skipMode && eff !== 'crash' ? 'none' : eff, { title: project.title, crashText: gw(GS_WORDS.crashText), crashBtn: gw(GS_WORDS.crashBtn) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNode?.id, onTitleScreen]);

  const applyVariableMutation = useCallback(
    (varId?: string, op?: VariableOp, value?: string) => {
      if (!varId) return;
      const vDef = findUnifiedVar(project, varId);
      const current = liveVarsRef.current[varId] ?? vDef?.initialValue ?? '0';
      const next = applyVarOperation(current, op || 'set', value ?? '', vDef);
      pushLog(`${vDef?.displayLabel || varId} -> ${next}`);
      liveVarsRef.current = { ...liveVarsRef.current, [varId]: next };
      setVars((prev) => ({ ...prev, [varId]: next }));
    },
    [project, pushLog],
  );

  const enterNode = useCallback(
    (nodeId?: string) => {
      if (isPaused) return;
      setStepHistory((h) => [
        ...h.slice(-24),
        {
          sceneId,
          nodeId: activeNodeId,
          vars: { ...vars },
          playerPos: { ...playerPos },
          collectedItems: [...collectedItems],
        },
      ]);

      const target = nodeId ? project.plotNodes.find((n) => n.id === nodeId) : undefined;
      if (!target) {
        // map games keep exploring; a story that leads nowhere reaches "The End" (same as the exported game)
        setActiveNodeId(project.genre !== 'topdown-rpg' && !gameplayRef.current && nodeId !== AUTO_END_ID ? AUTO_END_ID : null);
        return;
      }

      if (target.type === 'variable') {
        applyVariableMutation(target.variableId, target.variableOp, target.variableValue);
      } else if (target.variableId) {
        applyVariableMutation(target.variableId, target.variableOp, target.variableValue);
      }
      (target.onEnterEffects || []).forEach((eff) => {
        applyVariableMutation(eff.varId, eff.op, eff.value);
      });
      if (target.type === 'scene_change' && target.targetSceneId) {
        const nextScene = project.scenes.find((s) => s.id === target.targetSceneId);
        if (nextScene) {
          setSceneId(nextScene.id);
          setPlayerPos({ ...nextScene.playerSpawn });
          pushLog(`Scene -> ${nextScene.name}`);
        }
      }
      if (target.sceneId && project.genre !== 'topdown-rpg' && target.type !== 'cutscene' && !gameplayRef.current) setSceneId(target.sceneId);
      if (target.sfxType) {
        playSfx(target.sfxType, musicMuted);
      }
      voiceRef.current?.pause();
      voiceRef.current = null;
      if (target.voiceDataUrl && !musicMuted) {
        try {
          const a = new Audio(target.voiceDataUrl);
          a.volume = Math.min(1, Math.max(0, volume));
          voiceRef.current = a;
          void a.play().catch(() => {});
        } catch {
          /* unsupported audio */
        }
      }
      if (target.type === 'minigame') setMgState(vnKit.mgStart(target));
      if (target.type === 'cutscene') {
        setCutsceneFrameIdx(0);
      } else if (target.characterId && !target.voiceDataUrl) {
        const speaker = project.characters.find((c) => c.id === target.characterId);
        if (speaker && !musicMuted) playVoiceBlip(speaker.voicePitch);
      }

      if (target.type === 'branch') {
        // invisible step: decide with the freshest values and move on (cut off endless branch loops)
        branchDepthRef.current += 1;
        if (branchDepthRef.current > 50) {
          branchDepthRef.current = 0;
          pushLog(`[branch] ${target.title}: loop`);
          setActiveNodeId(null);
          return;
        }
        const to = resolveBranch(target, liveVarsRef.current);
        pushLog(`[branch] ${target.title} -> ${project.plotNodes.find((n) => n.id === to)?.title || '—'}`);
        enterNodeRef.current(to);
        return;
      }
      branchDepthRef.current = 0;
      setVnCast((c) => vnKit.updateCast(c, target, uiRef.current, hiddenCast));
      if (target.type === 'start' && !(target.text || '').trim() && target.nextNodeId) {
        enterNodeRef.current(target.nextNodeId);
        return;
      }
      if (target.type === 'gameplay') {
        const g = target.gameplay;
        const sc = g && project.scenes.find((x) => x.id === g.sceneId);
        if (!g || !sc) {
          pushLog(`[gameplay] ${target.title}: no scene`);
          enterNodeRef.current(target.nextNodeId);
          return;
        }
        setSceneId(sc.id);
        setPlayerPos({ x: g.spawnX ?? sc.playerSpawn.x, y: g.spawnY ?? sc.playerSpawn.y });
        setPlayerAnim('idle');
        setGameplay({ nodeId: target.id, goal: g, kills: 0, startedAt: Date.now() });
        setGpNow(Date.now());
        setVnCast([]);
        pushLog(`[gameplay] ${target.title} @ ${sc.name}`);
        setActiveNodeId(null);
        return;
      }
      if (target.type === 'ending') {
        recordEnding(target.id);
        logicRef.current?.emit('ending_reached', target.id);
      }
      if (target.text && target.type !== 'cutscene') {
        const sp = target.characterId ? project.characters.find((c) => c.id === target.characterId) : undefined;
        setBacklog((b) => [
          ...b.slice(-199),
          { name: target.displayName ? ix(tr(`dname.${target.id}`, target.displayName)) : sp ? charName(sp) : '', color: sp?.themeColor, text: vnKit.stripTags(ix(tr(`node.${target.id}`, target.text))) },
        ]);
      }
      pushLog(`[${target.type}] ${target.title}`);
      setActiveNodeId(target.id);
    },
    [
      isPaused,
      sceneId,
      activeNodeId,
      vars,
      playerPos,
      collectedItems,
      project.plotNodes,
      project.scenes,
      project.characters,
      applyVariableMutation,
      musicMuted,
      volume,
      pushLog,
      tr,
    ],
  );
  const enterNodeRef = useRef(enterNode);
  enterNodeRef.current = enterNode;
  // first step of a fresh run, entered after initGame's state has been applied
  useEffect(() => {
    if (!pendingStart) return;
    setPendingStart(null);
    enterNodeRef.current(pendingStart.id);
  }, [pendingStart]);

  const handleStepBack = () => {
    if (stepHistory.length === 0) return;
    const prevSnap = stepHistory[stepHistory.length - 1];
    setStepHistory((h) => h.slice(0, -1));
    setSceneId(prevSnap.sceneId);
    setActiveNodeId(prevSnap.nodeId);
    setVars(prevSnap.vars);
    setPlayerPos(prevSnap.playerPos);
    setCollectedItems(prevSnap.collectedItems || []);
    setOnTitleScreen(false);
  };

  // Auto-advance cutscene shots
  useEffect(() => {
    if (onTitleScreen || isPaused || !activeCutscene || !activeCutsceneFrame || pgs.cutsceneAuto === false) return;
    const timer = window.setTimeout(() => {
      if (cutsceneFrameIdx + 1 < activeCutscene.frames.length) {
        setCutsceneFrameIdx((i) => i + 1);
      } else {
        enterNode(currentNode?.nextNodeId);
      }
    }, Math.max(1, activeCutsceneFrame.durationSec || 3) * 1000);
    return () => window.clearTimeout(timer);
  }, [
    onTitleScreen,
    isPaused,
    activeCutscene,
    activeCutsceneFrame,
    cutsceneFrameIdx,
    currentNode?.nextNodeId,
    enterNode,
    pgs.cutsceneAuto,
  ]);

  const nearbyNpc = currentScene?.npcs.find(
    (n) => Math.abs(n.x - playerPos.x) + Math.abs(n.y - playerPos.y) <= 1,
  );

  const triggerNpcInteraction = useCallback(
    (npcId: string) => {
      const npc = currentScene?.npcs.find((n) => n.id === npcId);
      if (!npc) return;
      if (npc.conditionVarId) {
        if (!evaluateCondition(vars, npc.conditionVarId, npc.conditionOp || 'eq', npc.conditionValue ?? 'true')) {
          if (npc.fallbackNodeId) enterNode(npc.fallbackNodeId);
          else {
            const flagDef = findUnifiedVar(project, npc.conditionVarId);
            const flagName = flagDef?.displayLabel || npc.conditionVarId;
            setGameToast(`${npc.label}: (${flagName} ${t.condOpNames[npc.conditionOp || 'eq']} ${npc.conditionValue ?? 'true'})`);
            setTimeout(() => setGameToast(null), 2600);
          }
          return;
        }
      }
      logicRef.current?.emit('npc_talked', npc.characterId);
      if (gameplayRef.current) gpEventRef.current('npc_talked', npc.characterId);
      enterNode(npc.startNodeId);
    },
    [currentScene?.npcs, enterNode, project, t.condOpNames, vars],
  );

  const movePlayer = useCallback(
    (dx: number, dy: number) => {
      if (onTitleScreen || isPaused || playMode !== 'topdown-rpg' || activeNodeId || !currentScene) {
        return;
      }
      if (logicRef.current?.busy) return;
      const nx = playerPos.x + dx;
      const ny = playerPos.y + dy;
      if (nx < 0 || ny < 0 || nx >= currentScene.gridWidth || ny >= currentScene.gridHeight) return;

      const idx = ny * currentScene.gridWidth + nx;
      const tile = currentScene.tiles[idx];
      const fgTile = currentScene.foregroundTiles?.[idx];
      const hasSolid3d =
        currentScene.mapDimension === '3d' &&
        (currentScene.objects3d || []).some((o) => {
          if (o.zLevel !== 0) return false;
          const meta = MAP3D_OBJECT_CATALOG.find((c) => c.type === o.objectType);
          // Objects saved without an explicit flag fall back to the catalogue (carpets, bridges… are walkable).
          if (!(o.solid ?? meta?.solid ?? true)) return false;
          const fw = o.footprintW || meta?.footprintW || 1;
          const fh = o.footprintH || meta?.footprintH || 1;
          const swap = o.rotationDeg === 90 || o.rotationDeg === 270;
          const ew = swap ? fh : fw;
          const eh = swap ? fw : fh;
          return nx >= o.x && nx < o.x + ew && ny >= o.y && ny < o.y + eh;
        });
      const isBlockedElev =
        currentScene.mapDimension === '3d' &&
        (currentScene.tileElevations?.[idx] ?? (tile === 'wall' ? 2 : 0)) >= 2;
      const isBlocked =
        hasSolid3d ||
        isBlockedElev ||
        (currentScene.collisions && typeof currentScene.collisions[idx] === 'boolean'
          ? currentScene.collisions[idx]
          : !isTileWalkable(tile) || (fgTile ? !isTileWalkable(fgTile as TileType) : false));
      if (isBlocked) return;

      const npc = currentScene.npcs.find((n) => n.x === nx && n.y === ny);
      if (npc) {
        triggerNpcInteraction(npc.id);
        return;
      }

      setPlayerAnim(dy < 0 ? 'walk_up' : dy > 0 ? 'walk_down' : 'walk_side');
      setPlayerPos({ x: nx, y: ny });
      logicRef.current?.onStep(tile);

      const trig = (currentScene.triggers || []).find((tr) => tr.x === nx && tr.y === ny);
      if (trig && gameplayRef.current?.goal.objective === 'trigger' && gameplayRef.current.goal.triggerId === trig.id) {
        gpEventRef.current('trigger_fired', trig.id);
      }
      if (trig && !(trig.once && firedTriggers[trig.id])) {
        if (
          trig.conditionVarId &&
          !evaluateCondition(vars, trig.conditionVarId, trig.conditionOp || 'eq', trig.conditionValue ?? 'true')
        ) {
          return;
        }
        if (LOGIC_TRIGGERS.includes(trig.type)) {
          const rt = logicRef.current;
          if (rt) {
            void runLogicTrigger(rt, trig, currentScene.id).then((ok) => {
              if (ok && trig.once) setFiredTriggers((prev) => ({ ...prev, [trig.id]: true }));
              if (ok) pushLog(`Logic trigger: ${trig.label}`);
            });
          }
          return;
        }
        if (trig.once) {
          setFiredTriggers((prev) => ({ ...prev, [trig.id]: true }));
        }
        logicRef.current?.emit('trigger_fired', trig.id);
        if (trig.type === 'pickup_chest') logicRef.current?.emit('chest_opened', 'pickup');
        if (trig.type === 'portal' && trig.targetSceneId) {
          const targetScene = project.scenes.find((s) => s.id === trig.targetSceneId);
          if (targetScene) {
            setSceneId(targetScene.id);
            setPlayerPos({ ...targetScene.playerSpawn });
            pushLog(`Portal -> ${targetScene.name}`);
          }
          return;
        }
        if (trig.type === 'proximity_dialogue' && trig.targetNodeId) {
          enterNode(trig.targetNodeId);
          return;
        }
        if (trig.type === 'pickup_chest') {
          if (trig.rewardVarId) {
            const vDef = findUnifiedVar(project, trig.rewardVarId);
            applyVariableMutation(
              trig.rewardVarId,
              trig.rewardOp || (vDef?.type === 'number' ? 'add' : 'set'),
              trig.rewardValue || (vDef?.type === 'number' ? '1' : 'true'),
            );
          }
          const rewardItem = trig.rewardItemId
            ? (project.items || []).find((it) => it.id === trig.rewardItemId)
            : undefined;
          if (rewardItem) {
            setCollectedItems((prev) =>
              prev.includes(rewardItem.id) ? prev : [...prev, rewardItem.id],
            );
            if (rewardItem.linkedFlagId) {
              applyVariableMutation(rewardItem.linkedFlagId, 'set', 'true');
            }
          }
          const rewardName = rewardItem
            ? `${rewardItem.icon} ${tr(`item.${rewardItem.id}`, rewardItem.name)}`
            : findUnifiedVar(project, trig.rewardVarId)?.displayLabel || trig.label;
          setGameToast(`${t.chestFoundMsg} (${rewardName})`);
          setTimeout(() => setGameToast(null), 3200);
          return;
        }
      }

      if (tile === 'portal' && project.scenes.length > 1) {
        const idxS = project.scenes.findIndex((s) => s.id === currentScene.id);
        const nextScene = project.scenes[(idxS + 1) % project.scenes.length];
        setSceneId(nextScene.id);
        setPlayerPos({ ...nextScene.playerSpawn });
      }
    },
    [
      onTitleScreen,
      isPaused,
      activeNodeId,
      currentScene,
      enterNode,
      firedTriggers,
      playMode,
      playerPos.x,
      playerPos.y,
      project.items,
      project.scenes,
      project.variables,
      applyVariableMutation,
      pushLog,
      t.chestFoundMsg,
      tr,
      triggerNpcInteraction,
      vars,
    ],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmRef.current) {
        if (e.key === 'Escape') setConfirmBox(null);
        return;
      }
      if (e.key === 'F5') { e.preventDefault(); quickRef.current.save(); return; }
      if (e.key === 'F9') { e.preventDefault(); quickRef.current.load(); return; }
      if (e.key === 'Escape' && !onTitleScreen && ui.pauseEnabled && !vnOverlayRef.current) {
        e.preventDefault();
        setIsPaused((p) => !p);
        return;
      }
      if (vnOverlayRef.current) {
        if (e.key === 'Escape') setVnOverlay(null);
        return;
      }
      if (onTitleScreen || isPaused) return;
      if (activeNodeId && (e.key === 'Enter' || e.key === ' ')) {
        if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
        e.preventDefault();
        vnAdvanceRef.current();
        return;
      }
      if (activeNodeId && e.key === 'Control' && !e.repeat) {
        setSkipMode((v) => !v);
        setAutoMode(false);
        return;
      }
      if ((e.key === 'i' || e.key === 'I' || e.key === 'ш' || e.key === 'Ш') && !activeNodeId && playMode === 'topdown-rpg' && logicRef.current?.rules.enabled && !logicRef.current.busy) {
        e.preventDefault();
        logicRef.current.openMenu();
        return;
      }
      if (logicRef.current?.busy) return;
      if ((e.key === 'e' || e.key === 'E' || e.key === ' ') && !activeNodeId && nearbyNpc) {
        e.preventDefault();
        triggerNpcInteraction(nearbyNpc.id);
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        movePlayer(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        movePlayer(0, 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        movePlayer(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        movePlayer(1, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTitleScreen, isPaused, ui.pauseEnabled, activeNodeId, nearbyNpc, triggerNpcInteraction, movePlayer]);

  const handleExportSteamZip = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const cleanProject: GameProject = {
        ...project,
        buildVersion,
        steamAppId: steamAppId || '480',
        steamDepotId: steamDepotId || '481',
      };
      const payload = buildSteamExportPayload(cleanProject, t);
      payload.iconPngDataUrl =
        (await makeIconPng(project.uiSettings?.customLogoDataUrl)) || makeLetterIconPng(project.title, project.uiSettings?.dialogueBorderColor);
      const res = await exportSteamPackageToDisk(payload, () => buildSteamZipPackage(cleanProject, t).bytes);
      if (res.ok) {
        const mb = res.bytesWritten ? ` (${(res.bytesWritten / (1024 * 1024)).toFixed(1)} MB)` : '';
        setExportStatus(`${tl('Steam-пакет сохранён', 'Steam package exported')}: ${res.filePath || payload.suggestedFileName}${mb}${res.includesRuntime ? tl(' [+ .exe игры]', ' [+ game .exe]') : ''}`);
        setTimeout(() => setExportStatus(null), 8000);
      } else if (res.error) {
        setExportStatus(res.error);
      }
    } finally {
      setIsExporting(false);
    }
  };

  const releaseProject = (): GameProject => ({
    ...project,
    buildVersion,
    steamAppId: steamAppId || '480',
    steamDepotId: steamDepotId || '481',
  });
  const mb = (n: number) => (n / (1024 * 1024)).toFixed(1);

  /** Web / PWA zip: itch.io ("HTML" project) or any website. */
  const handleExportWeb = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const build = await buildWebGame(releaseProject(), t, { compressImages: webCompress });
      const res = await exportZipArchive(
        webBuildZip(build),
        build.slug,
        `${build.slug}-web.zip`,
        tl('Сохранить игру для сайта (.zip)', 'Save the web game (.zip)'),
      );
      if (res.ok) {
        const img = build.images.converted
          ? ` · ${tl('картинки', 'images')} ${mb(build.images.before)} → ${mb(build.images.after)} MB`
          : '';
        setExportStatus(`${tl('Игра для сайта сохранена', 'Web game saved')}: ${res.filePath} (${mb(build.htmlBytes)} MB${img})`);
        setTimeout(() => setExportStatus(null), 10000);
      } else if (res.error) setExportStatus(res.error);
    } finally {
      setIsExporting(false);
    }
  };

  /** Serves the web build on the local network and shows a QR code for the phone camera. */
  const handlePhonePreview = async () => {
    if (isExporting) return;
    const api = window.indieForgeAPI;
    if (!api?.startPhonePreview) {
      setExportStatus(tl('Проверка на телефоне работает в установленном редакторе.', 'Phone preview works in the installed editor.'));
      return;
    }
    setIsExporting(true);
    try {
      const build = await buildWebGame(releaseProject(), t, { compressImages: webCompress });
      const res = await api.startPhonePreview({ files: build.files });
      if (!res.ok || !res.urls?.length) {
        setExportStatus(res.error || tl('Не удалось запустить проверку на телефоне', 'Could not start the phone preview'));
        return;
      }
      const qr = qrcode(0, 'M');
      qr.addData(res.urls[0]);
      qr.make();
      setPhonePreview({ urls: res.urls, svg: qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }) });
    } finally {
      setIsExporting(false);
    }
  };
  const stopPhonePreview = async () => {
    setPhonePreview(null);
    await window.indieForgeAPI?.stopPhonePreview?.();
  };
  useEffect(() => () => { void window.indieForgeAPI?.stopPhonePreview?.(); }, []);

  const handleExportPersonalPc = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const cleanProject: GameProject = {
        ...project,
        buildVersion,
        steamAppId: steamAppId || '480',
        steamDepotId: steamDepotId || '481',
      };
      const payload = buildSteamExportPayload(cleanProject, t);
      payload.iconPngDataUrl =
        (await makeIconPng(project.uiSettings?.customLogoDataUrl)) || makeLetterIconPng(project.title, project.uiSettings?.dialogueBorderColor);
      const res = await exportPersonalLauncherToDisk(payload);
      if (res.ok) {
        const runtimeTag = res.includesRuntime ? ` — ${tl('запускайте', 'run')} ${payload.slug}.exe` : '';
        setExportStatus(`${tl('Игра сохранена', 'Game saved')}: ${res.filePath}${runtimeTag}`);
        setTimeout(() => setExportStatus(null), 8000);
      } else if (res.error) {
        setExportStatus(res.error);
      }
    } finally {
      setIsExporting(false);
    }
  };

  const toggleFullscreen = () => {
    if (!stageContainerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      stageContainerRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  // Auto / Skip: advance by themselves once the line has finished typing.
  useEffect(() => {
    if (!currentNode || vnOverlay || isPaused || onTitleScreen || !(autoMode || skipMode)) return;
    if (currentNode.type === 'choice' || currentNode.type === 'ending' || currentNode.type === 'cutscene' || currentNode.type === 'input' || currentNode.type === 'minigame') {
      if (skipMode) setSkipMode(false);
      return;
    }
    const target = currentNode.nextNodeId;
    const textLen = fullText.length;
    let timer = 0;
    const tick = () => {
      if (typerRef.current && !typerRef.current.done) {
        timer = window.setTimeout(tick, 120);
        return;
      }
      timer = window.setTimeout(() => enterNodeRef.current(target), skipMode ? 110 : 1100 + textLen * 32);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [currentNode, fullText.length, autoMode, skipMode, vnOverlay, isPaused, onTitleScreen]);

  // ── gameplay step: objective tracking ──
  const gpDoneRef = useRef<string | null>(null);
  // A gameplay step reached without enterNode (e.g. "Play from here") still starts the challenge.
  useEffect(() => {
    if (currentNode?.type === 'gameplay' && !onTitleScreen) enterNodeRef.current(currentNode.id);
  }, [currentNode?.id, currentNode?.type, onTitleScreen]);
  const finishGameplay = (success: boolean) => {
    const gp = gameplayRef.current;
    if (!gp || gpDoneRef.current === gp.nodeId + gp.startedAt) return;
    gpDoneRef.current = gp.nodeId + gp.startedAt;
    const node = project.plotNodes.find((n) => n.id === gp.nodeId);
    if (success) {
      logicRef.current?.emit('trigger_fired', 'gameplay:' + gp.nodeId);
      flashToast('✔ ' + (tl('Задание выполнено', 'Objective complete')));
      setGameplay(null);
      window.setTimeout(() => enterNodeRef.current(node?.nextNodeId), 0);
    } else if (gp.goal.failNodeId) {
      setGameplay(null);
      window.setTimeout(() => enterNodeRef.current(gp.goal.failNodeId), 0);
    } else {
      // retry the challenge
      gpDoneRef.current = null;
      const sc = project.scenes.find((x) => x.id === gp.goal.sceneId);
      if (sc) {
        setSceneId(sc.id);
        setPlayerPos({ x: gp.goal.spawnX ?? sc.playerSpawn.x, y: gp.goal.spawnY ?? sc.playerSpawn.y });
      }
      setGameplay({ ...gp, kills: 0, startedAt: Date.now(), event: undefined });
      flashToast('⏱ ' + (tl('Время вышло — попробуйте снова', 'Time is up — try again')));
    }
  };
  const finishGameplayRef = useRef(finishGameplay);
  finishGameplayRef.current = finishGameplay;
  gpEventRef.current = (ev: string, ref: string) => {
    const gp = gameplayRef.current;
    if (!gp) return;
    if (ev === 'enemy_defeated') setGameplay((g) => (g ? { ...g, kills: g.kills + 1 } : g));
    else if (ev === 'trigger_fired' && !ref.startsWith('gameplay:')) {
      if (goalMet(gp.goal, { event: { kind: 'trigger', id: ref } })) finishGameplayRef.current(true);
    } else if (ev === 'npc_talked') {
      // complete after the conversation ends (see effect below)
      if (goalMet(gp.goal, { event: { kind: 'talk', id: ref } })) setGameplay((g) => (g ? { ...g, event: { kind: 'talk', id: ref } } : g));
    }
  };
  useEffect(() => {
    const gp = gameplay;
    if (!gp || activeNodeId || onTitleScreen) return;
    if (gp.event?.kind === 'talk') {
      finishGameplay(true);
      return;
    }
    const bag = logicRef.current?.state?.bag || {};
    if (
      gp.goal.objective !== 'trigger' &&
      gp.goal.objective !== 'talk' &&
      gp.goal.objective !== 'explore' &&
      goalMet(gp.goal, { x: playerPos.x, y: playerPos.y, sceneId, vars, items: collectedItems, bag, kills: gp.kills })
    ) {
      finishGameplay(true);
    }
  });
  useEffect(() => {
    if (!gameplay?.goal.timeLimitSec) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setGpNow(now);
      const gp = gameplayRef.current;
      if (gp && !isPaused && !activeNodeId && now - gp.startedAt >= (gp.goal.timeLimitSec || 0) * 1000) finishGameplayRef.current(false);
    }, 250);
    return () => window.clearInterval(id);
  }, [gameplay?.startedAt, gameplay?.goal.timeLimitSec, isPaused, activeNodeId]);
  const L2 = (ru: string, en: string) => pickLang(project.gameLanguage || getUiLang(), ru, en);
  const gpHud =
    gameplay && !onTitleScreen
      ? (() => {
          const g = gameplay.goal;
          const hint = ix(g.hint || defaultGoalHint(g, project, L2));
          const left = g.timeLimitSec ? Math.max(0, Math.ceil(g.timeLimitSec - (Math.max(gpNow, gameplay.startedAt) - gameplay.startedAt) / 1000)) : null;
          const progress =
            g.objective === 'defeat' ? ` ${Math.min(gameplay.kills, g.count || 1)}/${g.count || 1}` : '';
          const accent = ui.nameplateColor || '#2ce8f5';
          return (
            <div
              data-testid="gp-hud"
              className="absolute top-3 left-1/2 -translate-x-1/2 z-[35] flex items-center gap-3 rounded-xl px-4 py-2 shadow-2xl"
              style={{
                background: ui.dialogueBoxColor || 'rgba(10,14,24,.88)',
                border: `2px solid ${accent}`,
                color: ui.dialogueTextColor || '#e2e8f0',
                fontFamily: ui.dialogueFont ? `'${ui.dialogueFont}', sans-serif` : undefined,
                borderRadius: ui.textboxDecor === 'pixel' ? 0 : undefined,
              }}
            >
              <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: accent }}>
                {L2('Задание', 'Objective')}
              </span>
              <span className="text-sm font-bold">
                {hint}
                {progress}
              </span>
              {left !== null && <span className={`text-sm font-black tabular-nums ${left <= 10 ? 'text-rose-400 animate-pulse' : ''}`}>⏱ {left}s</span>}
              {g.objective === 'explore' && (
                <button onClick={() => finishGameplay(true)} className="rounded-lg px-3 py-1 text-xs font-black cursor-pointer" style={{ background: accent, color: ui.nameplateTextColor || '#fff' }}>
                  {t.btnContinue || 'OK'} ▸
                </button>
              )}
            </div>
          );
        })()
      : null;

  if (!displayScene) return null;

  const speaker = currentNode?.characterId
    ? project.characters.find((c) => c.id === currentNode.characterId)
    : undefined;

  const cutsceneBackdropScene = activeCutsceneFrame?.sceneId
    ? project.scenes.find((s) => s.id === activeCutsceneFrame.sceneId) || displayScene
    : displayScene;
  const cutsceneChar = activeCutsceneFrame?.characterId
    ? project.characters.find((c) => c.id === activeCutsceneFrame.characterId)
    : undefined;

  const titleCoverScene =
    project.scenes.find((s) => s.id === (project.titleBgSceneId || project.startingSceneId)) ||
    displayScene;

  // ───────────── Visual-novel layer (same renderer as the exported game) ─────────────
  const gl = VN_GAME_LABELS[runtimeLang] || VN_GAME_LABELS.en;
  const endingNodes = project.plotNodes.filter((n) => n.type === 'ending');
  const slotsKey = `${saveStorageKey}_slots`;
  const readSlots = (): Array<Record<string, unknown> | null> => {
    try {
      const a = JSON.parse(localStorage.getItem(slotsKey) || '[]');
      return Array.isArray(a) ? a : [];
    } catch {
      return [];
    }
  };
  const flashToast = (msg: string) => {
    setGameToast(msg);
    window.setTimeout(() => setGameToast((m) => (m === msg ? null : m)), 1800);
  };
  logicHostRef.current = {
    setVar: (id, op, v) => applyVariableMutation(id, op, v),
    getVar: (id) => vars[id] ?? findUnifiedVar(project, id)?.initialValue,
    toast: (m) => {
      setGameToast(m);
      pushLog(m);
      window.setTimeout(() => setGameToast((x) => (x === m ? null : x)), 2600);
    },
    gotoNode: (id) => enterNodeRef.current(id),
    teleport: (id) => {
      const sc = project.scenes.find((s) => s.id === id);
      if (sc) {
        setSceneId(sc.id);
        setPlayerPos({ ...sc.playerSpawn });
      }
    },
    respawn: () => {
      const sc = project.scenes.find((s) => s.id === project.startingSceneId) || project.scenes[0];
      if (sc) {
        setSceneId(sc.id);
        setPlayerPos({ ...sc.playerSpawn });
      }
    },
    gameOver: () => initGame(true),
    owned: (id, own) => setCollectedItems((prev) => (own ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id))),
    sceneId: () => sceneId,
    bg: () => {
      const a = displayScene?.atmosphere;
      return a ? `linear-gradient(180deg,${a.skyTop},${a.skyBottom} 60%,${a.groundColor})` : '';
    },
  };
  const gw = (w: Record<string, string>) => w[runtimeLang] || w.en;
  const askConfirm = (text: string, yes: string, onYes: () => void) => setConfirmBox({ text, yes, onYes });
  const quickKey = `${saveStorageKey}_quick`;
  const snapshotPlay = (): SavedPlayState & Record<string, unknown> => {
    const sky = displayScene.atmosphere;
    return {
      sceneId, nodeId: activeNodeId, vars, firedTriggers, collectedItems, playerPos,
      logic: logicRef.current?.serialize(), cast: vnCast as SavedPlayState['cast'], backlog: backlog.slice(-60),
      gameplay: gameplay ? { nodeId: gameplay.nodeId, kills: gameplay.kills, elapsed: Date.now() - gameplay.startedAt } : null,
      label: speaker ? charName(speaker) : tr(`scene.${displayScene.id}`, displayScene.name),
      info: vnKit.stripTags(currentNode ? ix(tr(`node.${currentNode.id}`, currentNode.text || '')) : '').slice(0, 72),
      date: new Date().toLocaleString(),
      bg: sky ? `background:linear-gradient(180deg,${sky.skyTop},${sky.skyBottom} 70%,${sky.groundColor})` : '',
    };
  };
  /** Same rules as the exported game: removed scenes / steps / variables fall back safely, playable steps resume. */
  const restorePlay = (sv: SavedPlayState) => {
    const sc = project.scenes.find((s) => s.id === sv.sceneId) || project.scenes.find((s) => s.id === project.startingSceneId) || project.scenes[0];
    const initVars: Record<string, string> = {};
    allUnifiedVars.forEach((v) => (initVars[v.id] = v.initialValue));
    setSceneId(sc.id);
    setVars(withPersist({ ...initVars, ...(sv.vars || {}) }));
    setFiredTriggers(sv.firedTriggers || {});
    setCollectedItems(Array.isArray(sv.collectedItems) ? sv.collectedItems : []);
    const p = sv.playerPos;
    const pos = p && p.x >= 0 && p.y >= 0 && p.x < sc.gridWidth && p.y < sc.gridHeight ? p : { ...sc.playerSpawn };
    setPlayerPos(pos);
    makeLogic(sv.logic || undefined);
    setVnCast((sv.cast || []) as typeof vnCast);
    setBacklog((sv.backlog || []) as typeof backlog);
    typedNodeRef.current = null;
    setAutoMode(false);
    setSkipMode(false);
    setIsPaused(false);
    setOnTitleScreen(false);
    setVnOverlay(null);
    setGameplay(null);
    setActiveNodeId(null);
    const gpNode = sv.gameplay && project.plotNodes.find((n) => n.id === sv.gameplay!.nodeId && n.type === 'gameplay' && n.gameplay);
    if (gpNode && sv.gameplay) {
      const g = gpNode.gameplay!;
      setGameplay({ nodeId: gpNode.id, goal: g, kills: sv.gameplay.kills || 0, startedAt: Date.now() - (sv.gameplay.elapsed || 0) });
      if (g.sceneId && g.sceneId !== sc.id) setSceneId(g.sceneId);
      return;
    }
    if (sv.nodeId) {
      if (project.plotNodes.some((n) => n.id === sv.nodeId)) {
        setActiveNodeId(sv.nodeId);
        return;
      }
      flashToast(gw(GS_WORDS.saveMoved));
      const first = playMode !== 'topdown-rpg' ? gameStartNodeId(project, sc.id) : null;
      if (first) setPendingStart({ id: first });
    }
  };
  quickRef.current = {
    save: () => {
      if (onTitleScreen || confirmBox || logicRef.current?.busy) return;
      try {
        localStorage.setItem(quickKey, JSON.stringify(snapshotPlay()));
      } catch {
        /* storage full */
      }
      flashToast(gw(GS_WORDS.quickSaved));
    },
    load: () => {
      if (logicRef.current?.busy) return;
      try {
        const raw = localStorage.getItem(quickKey);
        if (!raw) return flashToast(gw(GS_WORDS.noQuick));
        restorePlay(JSON.parse(raw));
        flashToast(gw(GS_WORDS.quickLoaded));
      } catch {
        /* broken quick save */
      }
    },
  };
  const saveToSlot = (n: number, sure = false) => {
    const all = readSlots();
    if (all[n - 1] && !sure) {
      askConfirm(gw(GS_WORDS.overwriteAsk).replace('{0}', String(n)), gw(GS_WORDS.overwriteYes), () => saveToSlot(n, true));
      return;
    }
    all[n - 1] = snapshotPlay();
    try {
      localStorage.setItem(slotsKey, JSON.stringify(all));
    } catch {
      /* storage full */
    }
    setSlotsVersion((v) => v + 1);
    setVnOverlay(null);
    flashToast(gl.saved);
    return;
  };
  const loadFromSlot = (n: number, sure = false) => {
    const sv = readSlots()[n - 1] as unknown as (SavedPlayState & { cast?: typeof vnCast }) | null | undefined;
    if (!sv) return;
    if (!onTitleScreen && !sure) {
      askConfirm(gw(GS_WORDS.loadAsk), gl.load, () => loadFromSlot(n, true));
      return;
    }
    restorePlay(sv);
    return;
  };
  const submitInput = (raw: string) => {
    const node = currentNode;
    if (!node || node.type !== 'input') return;
    const ch = node.inputCharacterId ? project.characters.find((c) => c.id === node.inputCharacterId) : undefined;
    const value = (raw || '').trim().slice(0, node.inputMaxLength || 200) || node.inputDefault || (ch ? charName(ch) : '');
    const nextVars = { ...liveVarsRef.current };
    if (node.inputVarId) nextVars[node.inputVarId] = value;
    if (ch) nextVars['__name_' + ch.id] = value;
    liveVarsRef.current = nextVars;
    setVars((prev) => {
      const next = { ...prev };
      if (node.inputVarId) next[node.inputVarId] = value;
      if (ch) next['__name_' + ch.id] = value;
      return next;
    });
    setBacklog((b) => [...b, { name: '⌨', color: '#94a3b8', text: value, choice: true }]);
    pushLog(`input -> ${value}`);
    logicRef.current?.emit('dialogue_choice', node.id);
    // let the vars update land before the next node renders its text
    window.setTimeout(() => enterNodeRef.current(node.nextNodeId), 0);
  };
  const submitInputRef = useRef(submitInput);
  submitInputRef.current = submitInput;
  const vnAdvance = () => {
    if (vnOverlay || isPaused || vnKit.fxBlocking()) return;
    const typer = typerRef.current;
    if (typer && !typer.done) {
      typer.finish();
      return;
    }
    if (!currentNode || currentNode.type === 'choice' || currentNode.type === 'ending' || currentNode.type === 'cutscene' || currentNode.type === 'input' || currentNode.type === 'minigame') return;
    enterNode(currentNode.nextNodeId);
  };
  vnOverlayRef.current = vnOverlay;
  vnAdvanceRef.current = vnAdvance;
  const handleVnAct = (act: string, el: HTMLElement) => {
    if (act === 'advance') vnAdvance();
    else if (act === 'next') {
      if (currentNode) enterNode(currentNode.nextNodeId);
    } else if (act === 'choice' && currentNode && el.dataset.idx === '-1') {
      setSkipMode(false);
      enterNode(currentNode.nextNodeId);
    } else if (act === 'choice' && currentNode?.choices) {
      const ch = currentNode.choices[Number(el.dataset.idx)];
      if (!ch) return;
      setBacklog((b) => [...b, { name: '➜', color: '#94a3b8', text: ix(tr(`choice.${ch.id}`, ch.text)), choice: true }]);
      setSkipMode(false);
      applyVariableMutation(ch.effectVarId, ch.effectOp, ch.effectValue);
      if (ch.once) applyVariableMutation('__picked_' + ch.id, 'set', 'true');
      logicRef.current?.emit('dialogue_choice', ch.targetNodeId || '');
      enterNode(ch.targetNodeId);
    } else if (act === 'mg-start' && mgState) {
      setMgState({ ...mgState, started: true });
    } else if (act === 'mg-word' && currentNode?.type === 'minigame' && mgState) {
      const node = currentNode;
      const res = vnKit.mgPick(node, mgState, Number(el.dataset.idx));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      res.effects.forEach((e: any) => applyVariableMutation(e.varId, 'add', String(e.add)));
      setMgState(res.state);
      if (res.done) window.setTimeout(() => enterNodeRef.current(node.nextNodeId), 650);
    } else if (act === 'input-ok' && currentNode?.type === 'input') {
      const box = el.closest('.vnk-box') || el.parentElement;
      const inp = box?.querySelector('input[data-vnk-input]') as HTMLInputElement | null;
      submitInput(inp?.value || '');
    } else if (act === 'restart') initGame(true);
    else if (act === 'qm-history') setVnOverlay('history');
    else if (act === 'qm-auto') {
      setAutoMode((a) => !a);
      setSkipMode(false);
    } else if (act === 'qm-skip') {
      setSkipMode((v) => !v);
      setAutoMode(false);
    } else if (act === 'qm-save') setVnOverlay('save');
    else if (act === 'qm-load') setVnOverlay('load');
    else if (act === 'qm-endings') setVnOverlay('endings');
    else if (act === 'qm-settings') setShowSettingsModal(true);
    else if (act === 'close-ov') setVnOverlay(null);
    else if (act === 'slot-page') setSlotPage(Number(el.dataset.page) || 0);
    else if (act === 'slot-save') saveToSlot(Number(el.dataset.slot));
    else if (act === 'slot-load') loadFromSlot(Number(el.dataset.slot));
  };
  const handleTitleAct = (act: string, el: HTMLElement) => {
    if (act === 'cw-ok') {
      setCwOk(true);
      return;
    }
    if (act === 'new_game') {
      if (hasSavedRun && project.autoSaveEnabled !== false) askConfirm(gw(GS_WORDS.newGameAsk), gw(GS_WORDS.newGameYes), startFromTitle);
      else startFromTitle();
    }
    else if (act === 'continue') continueFromSave();
    else if (act === 'settings') setShowSettingsModal(true);
    else if (act === 'credits') setAboutModalText(el.dataset.text || project.subtitle);
    else if (act === 'load') setVnOverlay('load');
    else if (act === 'endings') setVnOverlay('endings');
  };
  const onDialogueRendered = (root: HTMLDivElement) => {
    const inp = root.querySelector('input[data-vnk-input]') as HTMLInputElement | null;
    if (inp && !inp.dataset.wired) {
      inp.dataset.wired = '1';
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          submitInputRef.current(inp.value);
        }
      });
      inp.addEventListener('click', (e) => e.stopPropagation());
      let tries = 0;
      const focusWhenShown = () => {
        if (!inp.isConnected || tries++ > 80) return;
        if (root.querySelector('.vnk-dlg.done')) inp.focus();
        else window.setTimeout(focusWhenShown, 60);
      };
      focusWhenShown();
    }
    typerRef.current?.cancel();
    const nodeId = currentNode?.id || null;
    const already = typedNodeRef.current === nodeId;
    typedNodeRef.current = nodeId;
    typerRef.current = vnKit.typewrite(root, skipMode || already ? 0 : typingCps);
  };
  const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const reachedEndings = onTitleScreen || vnOverlay === 'endings' ? readEndings() : [];
  const titleHtml = onTitleScreen && ui.contentWarning?.trim() && !cwOk
    ? vnKit.warning(ui, ui.contentWarning, ui.contentWarningAgree || 'OK')
    : onTitleScreen
    ? vnKit.title({
        ui,
        title: tr('game.title', project.title),
        subtitle: tr('game.subtitle', project.subtitle),
        author: project.author,
        logoUrl: ui.customLogoDataUrl,
        bgUrl: ui.customMenuBgDataUrl,
        buttons: visibleMenuButtons
          .filter((b) => b.action !== 'continue' || (hasSavedRun && project.autoSaveEnabled !== false))
          .filter((b) => b.action !== 'load' || readSlots().some(Boolean))
          .map((b) => ({
            ...b,
            label: b.action === 'continue' && (!b.label || b.label === t.btnContinue) ? gw(GS_WORDS.continueGame) : b.label,
            act: b.action,
            attrs: b.action === 'credits' ? `data-text="${escAttr(b.modalText || '')}"` : '',
          })),
        castHtml: (ui.titleCharacters || []).map((id) => vnPortraitHtml(project.characters.find((c) => c.id === id))),
        endings: ui.showEndingsCounter
          ? {
              label: gl.endings,
              reached: reachedEndings.filter((id) => endingNodes.some((n) => n.id === id)).length,
              total: endingNodes.length,
            }
          : null,
        version: project.buildVersion ? `v${project.buildVersion}` : '',
      })
    : '';
  const vnChoices =
    currentNode?.type === 'choice'
      ? (currentNode.choices || [])
          .map((ch, idx) => ({ ch, idx }))
          .filter(({ ch }) => !(ch.once && vars['__picked_' + ch.id] === 'true') && evaluateCondition(vars, ch.conditionVarId, ch.conditionOp || 'eq', ch.conditionValue ?? 'true'))
          .map(({ ch, idx }) => ({ label: ix(tr(`choice.${ch.id}`, ch.text)), idx }))
      : [];
  // every option hidden by its condition → never soft-lock, offer "Next"
  if (currentNode?.type === 'choice' && !vnChoices.length) vnChoices.push({ label: gl.next, idx: -1 });
  const dialogueHtml =
    currentNode && currentNode.splash && !['choice', 'input', 'ending', 'minigame', 'cutscene'].includes(currentNode.type)
      ? vnKit.splash(ui, fullText)
      : currentNode && currentNode.type === 'minigame'
      ? vnKit.mgHtml(
          currentNode.wordGame
            ? { ...currentNode, wordGame: { ...currentNode.wordGame, words: currentNode.wordGame.words.map((w) => ({ ...w, text: tr(`mgword.${w.id}`, w.text) })) } }
            : currentNode,
          mgState || vnKit.mgStart(currentNode),
          Object.fromEntries(
            (currentNode.wordGame?.reactors || [])
              .map((r) => [r.varId, vnPortraitHtml(project.characters.find((c) => c.id === r.characterId))])
              .filter((x) => x[1]),
          ),
          { ok: gl.next || 'OK' },
        )
      : currentNode && currentNode.type !== 'cutscene'
      ? vnKit.dialogue({
          ui: {
            ...ui,
            dialogueTextSize: (Number(ui.dialogueTextSize) || 3.1) * (Number(pgs.fontScale) || 1),
            dialogueOpacity: ((ui.dialogueOpacity ?? 0.92) * (Number(pgs.boxOpacity) || 100)) / 100,
          },
          speakerName: currentNode.displayName
            ? ix(tr(`dname.${currentNode.id}`, currentNode.displayName))
            : currentNode.type === 'choice' && speaker && hiddenCast.includes(speaker.id)
              ? ''
              : speaker
                ? charName(speaker)
                : '',
          speakerColor: speaker?.themeColor,
          text: fullText,
          typing: true,
          choices: vnChoices,
          input:
            currentNode.type === 'input'
              ? {
                  placeholder: ix(currentNode.inputPlaceholder || ''),
                  maxLength: currentNode.inputMaxLength || 16,
                  value: (currentNode.inputVarId && vars[currentNode.inputVarId]) || '',
                  ok: t.btnContinue || 'OK',
                }
              : undefined,
          next: { show: playMode === 'topdown-rpg', label: currentNode.nextNodeId ? t.btnContinue : 'OK', target: '' },
          ending:
            currentNode.type === 'ending'
              ? {
                  label: gl.ending,
                  title: currentNode.id === AUTO_END_ID ? gl.theEnd : tr(`ending.${currentNode.id}`, currentNode.endingTitle || currentNode.title),
                  text: fullText,
                  again: t.playAgain,
                  endingsLabel: endingNodes.length > 1 ? gl.endings : '',
                }
              : undefined,
          quick:
            playMode === 'visual-novel'
              ? {
                  history: gl.history,
                  auto: gl.auto,
                  skip: gl.skip,
                  save: gl.save,
                  load: gl.load,
                  settings: ui.settingsEnabled !== false ? gl.settings : '',
                }
              : { history: gl.history },
          modes: { auto: autoMode, skip: skipMode },
          sideHtml:
            playMode === 'topdown-rpg' && speaker && ui.portraitPlacement !== 'hidden'
              ? vnPortraitHtml(speaker, vnKit.layerKey(currentNode) || currentNode.expression)
              : undefined,
        })
      : '';
  const stageHtml =
    ui.portraitPlacement === 'hidden'
      ? ''
      : vnKit.stage({
          ui,
          cast: vnCast
            .filter((c) => !(displayScene.placedCharacters || []).some((p) => p.characterId === c.id))
            .map((c) => ({
              html: vnPortraitHtml(project.characters.find((ch) => ch.id === c.id), c.expr),
              pos: c.pos,
              speaking: c.id === currentNode?.characterId,
              fresh: c.fresh,
              anim: c.anim,
              hop: c.hop,
              zoom: c.zoom,
            }))
            .filter((c) => c.html),
        });
  const vnOverlayHtml =
    vnOverlay === 'history'
      ? vnKit.backlog({ title: gl.history, entries: backlog })
      : vnOverlay === 'save' || vnOverlay === 'load'
        ? vnKit.slots({
            mode: vnOverlay,
            title: vnOverlay === 'save' ? gl.save : gl.load,
            slotLabel: gl.slot,
            emptyLabel: gl.empty,
            page: slotPage,
            pages: 5,
            slots: [1, 2, 3, 4, 5, 6].map((i) => slotPage * 6 + i).map((n) => {
              const sv = readSlots()[n - 1] as (Record<string, unknown> & { sceneId?: string; cast?: { id: string; expr?: string }[] }) | null | undefined;
              if (!sv) return { n };
              const sc = project.scenes.find((x) => x.id === sv.sceneId);
              const img = sc && sc.visualMode === 'painted' && sc.paintedDataUrl ? sc.paintedDataUrl : sc && sc.visualMode === 'custom' && sc.customImageDataUrl ? sc.customImageDataUrl : '';
              return {
                n,
                ...sv,
                bg: img ? `background-image:url(${img});background-size:cover;background-position:center;` : (sv.bg as string) || '',
                castHtml: (sv.cast || []).filter((c) => !hiddenCast.includes(c.id)).slice(0, 3).map((c) => vnPortraitHtml(project.characters.find((ch) => ch.id === c.id), c.expr)),
              };
            }),
          })
        : vnOverlay === 'endings'
          ? vnKit.endings({
              title: gl.endings,
              endings: endingNodes.map((n) => ({
                title: tr(`ending.${n.id}`, n.endingTitle || n.title),
                reached: reachedEndings.includes(n.id),
              })),
            })
          : '';

  const fontClass =
    project.fontStyle === 'serif'
      ? 'font-serif'
      : project.fontStyle === 'mono'
      ? 'font-mono'
      : 'font-sans';

  return (
    <div className="h-full grid grid-cols-12 overflow-hidden bg-[#0d1117]">
      {/* Left 8 Columns: Test Controls + Strict 16:9 / 9:16 Game Viewport */}
      <div className="col-span-12 xl:col-span-8 flex flex-col p-4 gap-3 overflow-y-auto border-r border-[#242d3d]">
        {/* Tester Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#242d3d] bg-[#121722] px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => initGame(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2.5 py-1.5 text-xs text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.btnRestart}
            </button>

            <button
              onClick={handleStepBack}
              disabled={stepHistory.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2.5 py-1.5 text-xs text-slate-200 hover:border-[#2ce8f5] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              {t.stepBackBtn}
            </button>

            <button
              onClick={() => setIsPaused((p) => !p)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                isPaused
                  ? 'border-[#feae34] bg-[#feae34]/20 text-[#fee761]'
                  : 'border-[#242d3d] bg-[#181f2e] text-slate-200'
              }`}
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>

            <div className="flex items-center gap-1.5 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1">
              <button
                onClick={() => setMusicMuted((m) => !m)}
                className="text-slate-200 hover:text-[#2ce8f5] cursor-pointer"
              >
                {musicMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#63c74d]" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  audioEngine.setVolume(v);
                }}
                className="w-16 accent-[#2ce8f5]"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShowDebugHud((d) => !d)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                showDebugHud
                  ? 'border-[#2ce8f5]/50 bg-[#2ce8f5]/15 text-[#2ce8f5]'
                  : 'border-[#242d3d] bg-[#181f2e] text-slate-400'
              }`}
            >
              <Bug className="h-3.5 w-3.5" />
              {t.debugModeLabel}
            </button>

            <div className="flex rounded-lg border border-[#242d3d] bg-[#0b0f17] p-0.5 text-xs">
              <button
                onClick={() => setAspectMode('pc')}
                title="16:9 PC"
                className={`rounded px-2 py-1 cursor-pointer ${
                  aspectMode === 'pc' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setAspectMode('mobile')}
                title={tl('9:16 Телефон', '9:16 Mobile')}
                className={`rounded px-2 py-1 cursor-pointer ${
                  aspectMode === 'mobile' ? 'bg-[#0099db] text-white' : 'text-slate-400'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              onClick={toggleFullscreen}
              title={t.fullscreenBtn}
              className="rounded-lg border border-[#242d3d] bg-[#181f2e] p-1.5 text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* STRICT 16:9 (OR 9:16) GAME STAGE */}
        <div className="flex-1 flex items-center justify-center">
          <div
            ref={stageContainerRef}
            style={Number(pgs.brightness) && Number(pgs.brightness) !== 100 ? { filter: `brightness(${Number(pgs.brightness) / 100})` } : undefined}
            className={`relative rounded-2xl border border-[#242d3d] bg-black overflow-hidden shadow-2xl ${fontClass} ${
              aspectMode === 'pc' ? 'w-full aspect-video max-w-[960px]' : 'h-[560px] aspect-[9/16]'
            }`}
          >
            {vnOverlayHtml && <VnHtml className="z-[45]" html={vnOverlayHtml} onAct={handleVnAct} />}

            {/* Backdrop Layer */}
            {onTitleScreen && ui.customMenuBgDataUrl ? (
              <img
                src={ui.customMenuBgDataUrl}
                alt="Title Backdrop"
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <SceneBackdrop
                scene={onTitleScreen ? titleCoverScene : displayScene}
                characters={project.characters}
                speaker={
                  !onTitleScreen && currentNode && currentNode.type !== 'cutscene' && currentNode.type !== 'ending'
                    ? { characterId: currentNode.characterId, expression: currentNode.expression, dim: ui.dimNonSpeakers !== false }
                    : undefined
                }
                className="absolute inset-0 h-full w-full"
              />
            )}

            {displayScene.lightingTint && (displayScene.lightingOpacity || 0) > 0 && (
              <div
                className="pointer-events-none absolute inset-0 z-[5]"
                style={{
                  backgroundColor: displayScene.lightingTint,
                  opacity: displayScene.lightingOpacity || 0,
                }}
              />
            )}

            {/* HUD Overlay (respects uiSettings.hudVisible or debug HUD, shows Inventory & Pause) */}
            {(ui.hudVisible || showDebugHud) && !onTitleScreen && (
              <div className="absolute top-2.5 left-3 right-3 z-30 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 pointer-events-none">
                  <span className="rounded-full bg-black/70 border border-white/15 px-3 py-0.5 font-semibold text-white">
                    {tr(`scene.${displayScene.id}`, displayScene.name)}
                  </span>
                  {activeInventory.map((item) => (
                    <span
                      key={item.id}
                      title={item.description}
                      className="rounded-full bg-black/75 border border-[#2ce8f5]/40 px-2 py-0.5 text-slate-100"
                    >
                      {item.icon} {tr(`item.${item.id}`, item.name)}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {allUnifiedVars
                    .filter((v) => v.source === 'character' && v.showInHud !== false && (showDebugHud || (playMode === 'topdown-rpg' && !logicRef.current?.rules.enabled && (!heroChar || v.charId === heroChar.id))))
                    .map((st) => {
                      const val = vars[st.id] ?? st.initialValue;
                      return (
                        <span
                          key={st.id}
                          className="pointer-events-none rounded-full bg-black/70 border border-emerald-400/35 px-2.5 py-0.5 text-emerald-300 font-medium"
                        >
                          {st.name}: {val}
                          {st.maxValue ? `/${st.maxValue}` : ''}
                        </span>
                      );
                    })}
                  {project.variables
                    .filter((v) => showDebugHud || (v.showInHud && playMode === 'topdown-rpg'))
                    .map((v) => (
                      <span
                        key={v.id}
                        className="pointer-events-none rounded-full bg-black/70 border border-amber-400/30 px-2.5 py-0.5 text-[#fee761]"
                      >
                        {v.name}: {vars[v.id] ?? v.initialValue}
                      </span>
                    ))}
                  {ui.pauseEnabled && (
                    <button
                      onClick={() => setIsPaused((p) => !p)}
                      className="inline-flex items-center gap-1 rounded-full bg-black/75 border border-white/20 px-2.5 py-0.5 text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
                    >
                      <Pause className="h-3 w-3" /> Esc
                    </button>
                  )}
                </div>
              </div>
            )}

            {!activeNodeId && gpHud}
            {gameToast && (
              <div className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 z-40 rounded-xl border border-[#feae34]/60 bg-slate-950/95 px-4 py-2 text-xs font-bold text-[#fee761] shadow-xl">
                {gameToast}
              </div>
            )}

            {/* PAUSE MENU — same as the exported game */}
            {isPaused && !onTitleScreen && ui.pauseEnabled && (
              <div data-pt-pause="" className="absolute inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center">
                <div className="w-64 rounded-2xl border border-[#242d3d] bg-[#121722] p-5 text-center space-y-2.5 shadow-2xl">
                  <div className="text-sm font-bold text-white uppercase tracking-wider">{t.pauseMenuTitle}</div>
                  <button onClick={() => setIsPaused(false)} className="w-full rounded-xl bg-[#0099db] py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer">
                    {gw(GS_WORDS.continueGame)}
                  </button>
                  {!logicRef.current?.busy && (
                    <>
                      <button data-pt-save="" onClick={() => { setIsPaused(false); setVnOverlay('save'); }} className="w-full rounded-xl border border-white/15 py-2 text-xs text-slate-200 hover:bg-white/10 cursor-pointer">{gl.save}</button>
                      <button data-pt-load="" onClick={() => { setIsPaused(false); setVnOverlay('load'); }} className="w-full rounded-xl border border-white/15 py-2 text-xs text-slate-200 hover:bg-white/10 cursor-pointer">{gl.load}</button>
                    </>
                  )}
                  {ui.settingsEnabled && (
                    <button onClick={() => setShowSettingsModal(true)} className="w-full rounded-xl border border-[#2ce8f5]/40 bg-[#2ce8f5]/10 py-2 text-xs font-semibold text-[#2ce8f5] hover:bg-[#2ce8f5]/20 cursor-pointer">
                      {t.gameSettingsBtn}
                    </button>
                  )}
                  <button
                    data-pt-menu=""
                    onClick={() => askConfirm(project.autoSaveEnabled === false ? tl('Выйти в главное меню? Несохранённый прогресс будет потерян.', 'Return to the main menu? Unsaved progress will be lost.') : gw(GS_WORDS.menuAsk), tl('Главное меню', 'Main menu'), () => initGame(true))}
                    className="w-full rounded-xl border border-white/15 py-2 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    {tl('Главное меню', 'Main menu')}
                  </button>
                </div>
              </div>
            )}

            {/* CONFIRM BOX (in-game, works with a gamepad too) */}
            {confirmBox && (
              <div data-pt-confirm="" className="absolute inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center">
                <div className="w-80 rounded-2xl border border-[#242d3d] bg-[#121722] p-5 text-center space-y-2.5 shadow-2xl">
                  <div className="text-xs leading-relaxed text-slate-200">{confirmBox.text}</div>
                  <button data-pt-yes="" onClick={() => { const f = confirmBox.onYes; setConfirmBox(null); f(); }} className="w-full rounded-xl bg-[#0099db] py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer">{confirmBox.yes}</button>
                  <button data-pt-no="" onClick={() => setConfirmBox(null)} className="w-full rounded-xl border border-white/15 py-2 text-xs text-slate-200 hover:bg-white/10 cursor-pointer">{gw(GS_WORDS.cancel)}</button>
                </div>
              </div>
            )}

            {/* IN-GAME SETTINGS — same screen as the exported game */}
            {showSettingsModal && (
              <div data-pgs="" className="absolute inset-0 z-50">
                <GameSettingsPanel schema={pgsSchema} values={{ ...pgs, lang: runtimeLang }} lang={runtimeLang} tab={pgsTab} onAction={onPgsAction} />
              </div>
            )}

            {/* CUSTOM MENU ABOUT / CREDITS MODAL */}
            {aboutModalText !== null && (
              <div className="absolute inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="w-80 rounded-2xl border border-[#242d3d] bg-[#121722] p-5 space-y-3 shadow-2xl text-xs">
                  <div className="text-sm font-bold text-[#2ce8f5]">{t.gameAboutBtn}</div>
                  <p className="whitespace-pre-line text-slate-200 leading-relaxed">
                    {aboutModalText}
                  </p>
                  <button
                    onClick={() => setAboutModalText(null)}
                    className="w-full rounded-xl bg-[#0099db] py-2 font-semibold text-white cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              </div>
            )}

            {/* CUSTOM MAIN MENU SCREEN OVERLAY */}
            {onTitleScreen ? (
              <VnHtml className="z-20" html={titleHtml} onAct={handleTitleAct} />
            ) : activeCutscene && activeCutsceneFrame ? (
              /* CUTSCENE OVERLAY */
              <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-8 bg-black z-30 flex items-center justify-between px-5 text-[11px] tracking-widest text-amber-300 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <Film className="h-3.5 w-3.5" />
                    {t.cutsceneBadge}{/#[0-9]+$/.test(activeCutscene.title || '') ? '' : `: ${tr(`cutscene.${activeCutscene.id}`, activeCutscene.title)}`}
                  </span>
                  <span>
                    {cutsceneFrameIdx + 1} / {activeCutscene.frames.length}
                    {ui.cutsceneSkip !== false && (
                      <button
                        data-pt-cut-skip=""
                        onClick={() => enterNode(currentNode?.nextNodeId)}
                        className="ml-3 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] text-amber-200 hover:bg-white/25 cursor-pointer"
                      >
                        {(GS_WORDS.skipCutscene as Record<string, string>)[runtimeLang] || GS_WORDS.skipCutscene.en} ⏭
                      </button>
                    )}
                  </span>
                </div>

                <div className={`absolute inset-0 ${getCameraClass(activeCutsceneFrame.cameraEffect)}`}>
                  {activeCutsceneFrame.customImageDataUrl ? (
                    <img
                      src={activeCutsceneFrame.customImageDataUrl}
                      alt={activeCutscene.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <SceneBackdrop scene={cutsceneBackdropScene} className="h-full w-full" />
                  )}
                </div>

                <div className="relative z-20 m-5 mb-8 flex items-end gap-4">
                  {cutsceneChar && (
                    <CharacterAvatar
                      character={cutsceneChar}
                      expression={activeCutsceneFrame.expression}
                      size={110}
                      className="shrink-0 drop-shadow-2xl"
                    />
                  )}
                  <div className="flex-1 rounded-2xl border border-white/15 bg-slate-950/90 backdrop-blur-md p-4 flex items-center justify-between gap-4">
                    <div>
                      {cutsceneChar && (
                        <div className="text-xs font-bold mb-1" style={{ color: cutsceneChar.themeColor }}>
                          {charName(cutsceneChar)}
                        </div>
                      )}
                      <p className="text-sm text-white leading-relaxed">
                        {tr(`cutframe.${activeCutsceneFrame.id}`, activeCutsceneFrame.caption)}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        if (cutsceneFrameIdx + 1 < activeCutscene.frames.length) {
                          setCutsceneFrameIdx((i) => i + 1);
                        } else {
                          enterNode(currentNode?.nextNodeId);
                        }
                      }}
                      className="shrink-0 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
                    >
                      {t.btnContinue}
                    </button>
                  </div>
                </div>
                <div className="absolute bottom-0 left-0 right-0 h-5 bg-black z-30" />
              </div>
            ) : (
              /* ACTIVE GAMEPLAY STAGE (RPG MAP + VN CHARACTER + DIALOGUE) */
              <div className="absolute inset-0 z-10 flex flex-col justify-end">
                {playMode === 'topdown-rpg' && (
                  <div className="flex-1 flex flex-col items-center justify-center p-4 pt-10 gap-2 overflow-auto">
                    {displayScene.mapDimension === '3d' ? (
                      <div className="w-full h-full min-h-[340px] rounded-xl border border-white/15 overflow-hidden shadow-2xl">
                        <Map3DGL
                          scene={displayScene}
                          characters={project.characters}
                          topDownEdit={false}
                          cameraYaw={0}
                          cameraTiltDeg={40}
                          cellPx={38}
                          playerPos={playerPos}
                        />
                      </div>
                    ) : (
                      <div
                        className="grid gap-0.5 rounded-xl border border-white/15 bg-slate-950/70 backdrop-blur-xs p-2 w-full max-w-[640px] shadow-2xl"
                        style={{
                          minWidth: Math.min(820, displayScene.gridWidth * 24),
                          gridTemplateColumns: `repeat(${displayScene.gridWidth}, minmax(0, 1fr))`,
                        }}
                      >
                      {displayScene.tiles.map((tile, idx) => {
                        const x = idx % displayScene.gridWidth;
                        const y = Math.floor(idx / displayScene.gridWidth);
                        const fgValue = displayScene.foregroundTiles?.[idx] || null;
                        const customFg = fgValue
                          ? (project.customTiles || []).find((c) => c.id === fgValue)
                          : undefined;
                        const isPlayer = playerPos.x === x && playerPos.y === y;
                        const npc = displayScene.npcs.find((n) => n.x === x && n.y === y);
                        const npcChar = npc
                          ? project.characters.find((c) => c.id === npc.characterId)
                          : null;
                        const heroFrames = heroChar
                          ? ensureCharacterAnimations(heroChar)[playerAnim]
                          : null;
                        const npcFrames = npcChar
                          ? ensureCharacterAnimations(npcChar).idle
                          : null;

                        return (
                          <div
                            key={`${x}-${y}`}
                            onClick={() => {
                              if (npc) triggerNpcInteraction(npc.id);
                            }}
                            className="aspect-square relative flex items-center justify-center overflow-visible"
                          >
                            <PixelTileSvg type={tile} className="absolute inset-0 h-full w-full" />
                            {fgValue && (
                              <div className="pointer-events-none absolute inset-0 z-[2]">
                                {customFg ? (
                                  <img
                                    src={customFg.imageDataUrl}
                                    alt={customFg.name}
                                    className="h-full w-full object-contain"
                                    style={{ imageRendering: 'pixelated' }}
                                  />
                                ) : (
                                  <PixelTileSvg type={fgValue as TileType} className="h-full w-full" />
                                )}
                              </div>
                            )}
                            {gameplay?.goal.objective === 'reach' &&
                              gameplay.goal.sceneId === displayScene.id &&
                              Math.abs(x - (gameplay.goal.x ?? -99)) <= (gameplay.goal.radius || 0) &&
                              Math.abs(y - (gameplay.goal.y ?? -99)) <= (gameplay.goal.radius || 0) && (
                                <div data-testid="gp-target" className="pointer-events-none absolute inset-[8%] z-[3] rounded-md border-2 border-dashed animate-pulse flex items-center justify-center text-lg" style={{ borderColor: ui.nameplateColor || '#fde047', background: 'rgba(253,224,71,.18)' }}>
                                  {x === gameplay.goal.x && y === gameplay.goal.y ? '⚑' : ''}
                                </div>
                              )}
                            {isPlayer && heroFrames && (
                              <div className="relative z-10">
                                <PixelSpriteCanvas
                                  grid={heroFrames[animTick % heroFrames.length]}
                                  size={30}
                                />
                              </div>
                            )}
                            {npc && npcFrames && (
                              <div
                                title={npc.label}
                                className="relative z-10 cursor-pointer hover:scale-110 transition"
                              >
                                <PixelSpriteCanvas
                                  grid={npcFrames[animTick % npcFrames.length]}
                                  size={28}
                                />
                                <span className="absolute -top-1.5 -right-1 rounded-full bg-amber-400 px-1 text-[8px] font-black text-slate-950">
                                  !
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    )}

                    {!currentNode && (
                      <div className="self-end mr-1 flex items-center gap-3 rounded-xl bg-slate-950/85 border border-white/10 px-3 py-1.5 text-xs text-slate-200">
                        {nearbyNpc ? (
                          <button
                            onClick={() => triggerNpcInteraction(nearbyNpc.id)}
                            className="rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-slate-950 cursor-pointer"
                          >
                            {nearbyNpc.label}: {t.talkPrompt}
                          </button>
                        ) : (
                          <span>WASD / Arrows</span>
                        )}
                        <div className="flex items-center gap-1">
                          <button onClick={() => movePlayer(-1, 0)} className="rounded bg-white/10 p-1 cursor-pointer"><ArrowLeft className="h-3 w-3" /></button>
                          <button onClick={() => movePlayer(0, -1)} className="rounded bg-white/10 p-1 cursor-pointer"><ArrowUp className="h-3 w-3" /></button>
                          <button onClick={() => movePlayer(0, 1)} className="rounded bg-white/10 p-1 cursor-pointer"><ArrowDown className="h-3 w-3" /></button>
                          <button onClick={() => movePlayer(1, 0)} className="rounded bg-white/10 p-1 cursor-pointer"><ArrowRight className="h-3 w-3" /></button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {playMode === 'visual-novel' && currentNode && currentNode.type !== 'ending' && stageHtml && (
                  <VnHtml className="z-[6]" html={stageHtml} />
                )}
                {currentNode && dialogueHtml && (
                  <VnHtml className="z-20" html={dialogueHtml} onAct={handleVnAct} onRendered={onDialogueRendered} />
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right 4 Columns: Debug Inspector + Steam / Web Export Studio */}
      <aside className="col-span-12 xl:col-span-4 bg-[#121722] p-4 overflow-y-auto space-y-4">
        {/* Live Debug Inspector */}
        <section className="rounded-2xl border border-[#242d3d] bg-[#0b0f17] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2ce8f5]">
              <Bug className="h-3.5 w-3.5" />
              {t.debugInspectorTitle}
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              {currentNode ? currentNode.title : t.freeRoamLabel}
            </span>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">{t.jumpToSceneLabel}</span>
            <select
              value={sceneId}
              onChange={(e) => {
                const sc = project.scenes.find((s) => s.id === e.target.value);
                if (sc) {
                  setOnTitleScreen(false);
                  setSceneId(sc.id);
                  setPlayerPos({ ...sc.playerSpawn });
                  if (playMode === 'visual-novel') {
                    enterNode(sc.entryNodeId && project.plotNodes.some((n) => n.id === sc.entryNodeId) ? sc.entryNodeId : gameStartNodeId(project, sc.id) || undefined);
                  }
                }
              }}
              className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-white"
            >
              {project.scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          {/* Live Flag & Custom Character Stat Mutator */}
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            <div className="text-[11px] font-semibold text-slate-300">{t.flagsTitle}</div>
            {allUnifiedVars.filter((v) => v.source !== 'character').length === 0 && (
              <div className="text-[10px] text-slate-500">{tl('Флагов пока нет', 'No flags yet')}</div>
            )}
            {allUnifiedVars.filter((v) => v.source !== 'character').map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={`truncate ${
                    v.source === 'character' ? 'text-emerald-300' : 'text-slate-300'
                  }`}
                >
                  {v.displayLabel}
                </span>
                {v.type === 'boolean' ? (
                  <select
                    value={vars[v.id] === 'true' ? 'true' : 'false'}
                    onChange={(e) => setVars((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    className="rounded border border-[#242d3d] bg-[#161c2a] px-2 py-0.5 text-xs text-[#fee761]"
                  >
                    <option value="false">{t.boolFalseLabel}</option>
                    <option value="true">{t.boolTrueLabel}</option>
                  </select>
                ) : (
                  <input
                    type={v.type === 'number' ? 'number' : 'text'}
                    value={vars[v.id] ?? v.initialValue}
                    onChange={(e) => setVars((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    className="w-24 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-0.5 text-xs text-[#fee761]"
                  />
                )}
              </div>
            ))}
            <details data-tester-stats="" className="pt-1">
              <summary className="cursor-pointer text-[11px] font-semibold text-emerald-300/80">{tl('Характеристики персонажей', 'Character stats')} ({allUnifiedVars.filter((v) => v.source === 'character').length})</summary>
              <div className="space-y-1.5 pt-1.5">
            {allUnifiedVars.filter((v) => v.source === 'character').map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={`truncate ${
                    v.source === 'character' ? 'text-emerald-300' : 'text-slate-300'
                  }`}
                >
                  {v.displayLabel}
                </span>
                {v.type === 'boolean' ? (
                  <select
                    value={vars[v.id] === 'true' ? 'true' : 'false'}
                    onChange={(e) => setVars((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    className="rounded border border-[#242d3d] bg-[#161c2a] px-2 py-0.5 text-xs text-[#fee761]"
                  >
                    <option value="false">{t.boolFalseLabel}</option>
                    <option value="true">{t.boolTrueLabel}</option>
                  </select>
                ) : (
                  <input
                    type={v.type === 'number' ? 'number' : 'text'}
                    value={vars[v.id] ?? v.initialValue}
                    onChange={(e) => setVars((prev) => ({ ...prev, [v.id]: e.target.value }))}
                    className="w-24 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-0.5 text-xs text-[#fee761]"
                  />
                )}
              </div>
            ))}
              </div>
            </details>
          </div>

          {/* Live Inventory Inspector */}
          {(project.items || []).length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">{t.inventoryLabel}</div>
              <div className="flex flex-wrap gap-1.5">
                {activeInventory.length === 0 ? (
                  <span className="text-[11px] text-slate-500">--</span>
                ) : (
                  activeInventory.map((item) => (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#2ce8f5]/35 bg-[#161c2a] px-2 py-0.5 text-[11px] text-slate-100"
                    >
                      {item.icon} {tr(`item.${item.id}`, item.name)}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-400">{t.eventLogTitle}</div>
            <div className="h-24 overflow-y-auto rounded-lg border border-[#242d3d] bg-[#111622] p-2 font-mono text-[10px] text-slate-400 space-y-0.5">
              {eventLog.length === 0 ? (
                <span>{t.logReadyLabel}</span>
              ) : (
                eventLog.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>
        </section>

        {/* Steam-Ready Release Export (.zip only) */}
        <section
          ref={releaseRef}
          data-release=""
          className={`rounded-2xl border bg-[#0b0f17] p-4 space-y-3 scroll-mt-4 transition-colors ${focusRelease ? 'border-[#63c74d]/60 ring-1 ring-[#63c74d]/40' : 'border-[#242d3d]'}`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#63c74d]">
              <Package className="h-4 w-4" />
              {t.steamStatusTitle}
            </span>
            <span className="rounded-full border border-[#63c74d]/40 bg-[#63c74d]/10 px-2 py-0.5 text-[10px] font-mono text-[#63c74d]">
              {steamStatus?.mode === 'on-premise-offline' ? 'On-Premise' : 'Steam .zip'}
            </span>
          </div>

          <div className="rounded-lg border border-[#242d3d] bg-[#131823] px-3 py-2 text-[11px] text-slate-300">
            {t.steamSysReqText}
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">{t.steamAppIdLabel}</span>
              <input
                type="text"
                value={steamAppId}
                onChange={(e) => setSteamAppId(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="480"
                className={`w-full rounded-lg border bg-[#161c2a] px-2.5 py-1.5 font-mono text-[#2ce8f5] ${!steamAppId || steamAppId === '480' ? 'border-amber-400/70' : 'border-[#242d3d]'}`}
              />
              {(!steamAppId || steamAppId === '480') && (
                <span className="block text-[10px] leading-tight text-amber-300">
                  {tl('480 — тестовый ID Valve. Для релиза укажите свой App ID из Steamworks.', '480 is Valve’s test ID. Use your own App ID for release.')}
                </span>
              )}
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">{t.steamDepotIdLabel}</span>
              <input
                type="text"
                value={steamDepotId}
                onChange={(e) => setSteamDepotId(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="481"
                className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 font-mono text-[#63c74d]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">{t.buildVersionLabel}</span>
              <input
                type="text"
                value={buildVersion}
                onChange={(e) => setBuildVersion(e.target.value)}
                className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-white"
              />
            </label>
          </div>

          {/* Pre-export Validation Gate */}
          {validationIssues.length === 0 ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 flex items-center gap-2 text-[11px] text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {t.valAllGood}
            </div>
          ) : (
            <div className="rounded-lg border border-[#feae34]/35 bg-[#feae34]/10 p-2.5 space-y-1 text-[11px] text-[#fee761]">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                {t.valTitle} ({validationIssues.length})
              </div>
              {validationIssues.slice(0, 4).map((iss) => (
                <button
                  key={iss.id}
                  onClick={() => onNavigate?.(iss.targetTab)}
                  className={`block underline text-left cursor-pointer ${iss.severity === 'error' ? 'text-rose-300' : ''}`}
                >
                  {iss.severity === 'error' ? '⛔ ' : '⚠ '}
                  {iss.message}
                </button>
              ))}
              {validationIssues.length > 4 && <div className="text-slate-400">+{validationIssues.length - 4}…</div>}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-slate-400">{t.steamExportOnlyHint}</p>

          <button
            onClick={handleExportSteamZip}
            disabled={isExporting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#63c74d] px-4 py-2.5 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-60 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            {isExporting ? '...' : t.steamExportZipBtn}
          </button>

          <div className="border-t border-[#242d3d] pt-3 space-y-2">
            <div className="text-[11px] font-bold text-[#2ce8f5] flex items-center gap-1.5">
              <Monitor className="h-3.5 w-3.5" />
              {t.personalExportTitle}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">{t.personalExportHint}</p>
            <button
              data-export-personal
              onClick={handleExportPersonalPc}
              disabled={isExporting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#2ce8f5]/50 bg-[#0099db]/25 px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0099db]/40 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#2ce8f5]" />
              {isExporting ? '...' : t.personalExportBtn}
            </button>
          </div>

          <div className="border-t border-[#242d3d] pt-3 space-y-2" data-web-release>
            <div className="text-[11px] font-bold text-[#fee761] flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5" />
              {tl('Сайт, itch.io и телефоны', 'Website, itch.io and phones')}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              {tl(
                'Игра для любого браузера: загрузите zip на itch.io (проект типа HTML) или на свой сайт. На телефоне её можно добавить на главный экран, после первого запуска она работает без интернета.',
                'A game for any browser: upload the zip to itch.io (an HTML project) or to your website. On a phone it can be added to the home screen and works offline after the first start.',
              )}
            </p>
            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input type="checkbox" data-web-compress checked={webCompress} onChange={(e) => setWebCompress(e.target.checked)} />
              {tl('Сжать картинки (WebP) — игра грузится быстрее', 'Compress images (WebP) — the game loads faster')}
            </label>
            <button
              data-export-web
              onClick={handleExportWeb}
              disabled={isExporting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#fee761]/50 bg-[#feae34]/15 px-4 py-2.5 text-xs font-bold text-white hover:bg-[#feae34]/30 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#fee761]" />
              {isExporting ? '...' : tl('Скачать zip для сайта / itch.io', 'Download zip for a website / itch.io')}
            </button>
            <button
              data-phone-preview
              onClick={handlePhonePreview}
              disabled={isExporting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#242d3d] bg-[#161c2a] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1f2738] disabled:opacity-60 cursor-pointer"
            >
              <Smartphone className="h-4 w-4 text-[#2ce8f5]" />
              {tl('Проверить на своём телефоне', 'Test on my phone')}
            </button>
          </div>

          <div className="border-t border-[#242d3d] pt-3 space-y-2">
            <div className="text-[11px] font-bold text-[#63c74d] flex items-center gap-1.5">
              <Monitor className="h-3.5 w-3.5" />
              {tl('ПК: Windows, macOS, Linux', 'PC: Windows, macOS, Linux')}
            </div>
            <DesktopRelease project={project} t={t} buildVersion={buildVersion} steamAppId={steamAppId} steamDepotId={steamDepotId} onStatus={setExportStatus} />
          </div>

          <div className="border-t border-[#242d3d] pt-3 space-y-2">
            <div className="text-[11px] font-bold text-[#63c74d] flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5" />
              {tl('Android и Google Play', 'Android and Google Play')}
            </div>
            <AndroidRelease
              project={project}
              t={t}
              buildVersion={buildVersion}
              compressImages={webCompress}
              onProjectChange={onProjectChange}
              onStatus={setExportStatus}
              onQr={setPhonePreview}
            />
          </div>

          <div className="border-t border-[#242d3d] pt-3 space-y-2">
            <div className="text-[11px] font-bold text-[#63c74d] flex items-center gap-1.5">
              <Smartphone className="h-3.5 w-3.5" />
              {tl('iPhone и iPad (App Store)', 'iPhone and iPad (App Store)')}
            </div>
            <IosRelease project={project} t={t} buildVersion={buildVersion} compressImages={webCompress} onProjectChange={onProjectChange} onStatus={setExportStatus} />
          </div>

          <div className="border-t border-[#242d3d] pt-3 space-y-2">
            <div className="text-[11px] font-bold text-[#63c74d] flex items-center gap-1.5">
              <Store className="h-3.5 w-3.5" />
              {tl('Перед публикацией в магазинах', 'Before publishing in stores')}
            </div>
            <PublishWizard project={project} onProjectChange={onProjectChange} onStatus={setExportStatus} />
          </div>

          {exportStatus && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-200">
              {exportStatus}
            </div>
          )}
        </section>
      </aside>
      {phonePreview && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70" data-phone-preview-modal onClick={stopPhonePreview}>
          <div className="w-[360px] rounded-2xl border border-[#242d3d] bg-[#0f141f] p-5 space-y-3 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="text-sm font-bold text-white flex items-center justify-center gap-2">
              <Smartphone className="h-4 w-4 text-[#2ce8f5]" />
              {phonePreview.title || tl('Наведите камеру телефона', 'Point your phone camera here')}
            </div>
            <div className="mx-auto w-[220px] rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: phonePreview.svg }} />
            <div className="font-mono text-[13px] text-[#2ce8f5] select-all" data-phone-preview-url>{phonePreview.urls[0]}</div>
            {phonePreview.urls.length > 1 && (
              <div className="text-[10px] text-slate-500">
                {tl('Не открывается? Попробуйте', 'Not opening? Try')}: {phonePreview.urls.slice(1).join(', ')}
              </div>
            )}
            <p className="text-[11px] leading-relaxed text-slate-400 text-left">
              {phonePreview.hint || tl(
                'Телефон и компьютер должны быть в одной сети Wi-Fi. Если Windows спросит про брандмауэр, разрешите доступ в частных сетях. После изменений в игре нажмите «Обновить» и перезагрузите страницу на телефоне.',
                'The phone and this computer must be on the same Wi-Fi. If Windows asks about the firewall, allow access on private networks. After changing the game press "Refresh" and reload the page on the phone.',
              )}
            </p>
            <div className="flex gap-2">
              {!phonePreview.hint && <button onClick={handlePhonePreview} className="flex-1 rounded-xl border border-[#242d3d] bg-[#161c2a] px-3 py-2 text-xs font-bold text-white hover:bg-[#1f2738] cursor-pointer">
                {tl('Обновить', 'Refresh')}
              </button>}
              <button data-phone-preview-stop onClick={stopPhonePreview} className="flex-1 rounded-xl bg-[#e43b44] px-3 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer">
                {tl('Остановить', 'Stop')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
