import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { kbd } from './utils/platform';
import { UpdateSettingsRow, UpdateToast } from './components/app/Updates';
import { LicenseRow, useLicenseBootstrap } from './components/app/LicenseRow';
import {
  FilePlus2,
  FolderOpen,
  Gamepad2,
  GitBranch,
  Swords,
  Globe,
  Home,
  Image as ImageIcon,
  Info,
  Layers,
  Layout,
  Music,
  Package,
  Redo2,
  Save,
  Undo2,
  Bug,
  Users,
  Variable,
  X,
} from 'lucide-react';
import studioLogo from './assets/logo.png';
import type { GameGenre, GameProject, LanguageCode, StudioTab } from './types/game';
import type { SystemSpecs } from './types/electron';
import { BUILTIN_MUSIC_TRACKS, createBlankProject, createStarterProject } from './data/starterProject';
import { createQuestTemplate, createStoryTemplate } from './data/templates';
import { relocalizeStarterTexts } from './utils/starterRelocalize';
import { getProjectFileName } from './utils/steamExport';
import { LANGUAGE_OPTIONS, TRANSLATIONS } from './i18n/translations';
import { DashboardPanel } from './components/DashboardPanel';

const UIEditorPanel = lazy(() =>
  import('./components/UIEditorPanel').then((m) => ({ default: m.UIEditorPanel })),
);
const ItemsFlagsPanel = lazy(() =>
  import('./components/ItemsFlagsPanel').then((m) => ({ default: m.ItemsFlagsPanel })),
);
const CharacterEditor = lazy(() =>
  import('./components/CharacterEditor').then((m) => ({ default: m.CharacterEditor })),
);
const SceneEditor = lazy(() =>
  import('./components/SceneEditor').then((m) => ({ default: m.SceneEditor })),
);
const PlotEditor = lazy(() =>
  import('./components/PlotEditor').then((m) => ({ default: m.PlotEditor })),
);
const MusicEditor = lazy(() =>
  import('./components/MusicEditor').then((m) => ({ default: m.MusicEditor })),
);
const AssetsPanel = lazy(() =>
  import('./components/AssetsPanel').then((m) => ({ default: m.AssetsPanel })),
);
const LocalizationPanel = lazy(() =>
  import('./components/LocalizationPanel').then((m) => ({ default: m.LocalizationPanel })),
);
const GameLogicPanel = lazy(() =>
  import('./components/GameLogicPanel').then((m) => ({ default: m.GameLogicPanel })),
);
const PlaytestPlayer = lazy(() =>
  import('./components/PlaytestPlayer').then((m) => ({ default: m.PlaytestPlayer })),
);
import {
  fetchSystemSpecs,
  loadDiskAutosave,
  openProjectFromDisk,
  saveDiskAutosave,
  saveProjectToDisk,
} from './utils/ipcBridge';
import { formatBytes, resolveHardwareProfile } from './utils/hardwareProfile';
import { validateProject } from './utils/projectValidation';
import { BugReportModal, SectionErrorBoundary, installGlobalErrorLogging } from './components/BetaTools';
import { setUiLang, tl } from './i18n/extra';
import { setVoxelLibrary } from './engine3d/voxel';

installGlobalErrorLogging();

const STORAGE_KEY = 'indieforge_autosave_v1';
const LANG_STORAGE_KEY = 'indieforge_ui_lang_v1';

function migrateProject(rawProject: GameProject): GameProject {
  const scenes = Array.isArray(rawProject.scenes)
    ? rawProject.scenes.map((scene) => {
        const w = scene.gridWidth || 14;
        const h = scene.gridHeight || 9;
        return {
          ...scene,
          gridWidth: w,
          gridHeight: h,
          tiles:
            Array.isArray(scene.tiles) && scene.tiles.length > 0
              ? scene.tiles
              : new Array(w * h).fill('grass'),
          foregroundTiles:
            Array.isArray(scene.foregroundTiles) && scene.foregroundTiles.length > 0
              ? scene.foregroundTiles
              : new Array(w * h).fill(null),
          playerSpawn: scene.playerSpawn || { x: 2, y: 4 },
          npcs: Array.isArray(scene.npcs) ? scene.npcs : [],
          triggers: Array.isArray(scene.triggers) ? scene.triggers : [],
          placedProps: Array.isArray(scene.placedProps) ? scene.placedProps : [],
          placedCharacters: Array.isArray(scene.placedCharacters) ? scene.placedCharacters : [],
          objects3d: Array.isArray(scene.objects3d) ? scene.objects3d : [],
          tileElevations: Array.isArray(scene.tileElevations) ? scene.tileElevations : undefined,
        };
      })
    : [];

  const characters = Array.isArray(rawProject.characters)
    ? rawProject.characters.map((ch) => ({
        ...ch,
        initialLevel: ch.initialLevel ?? 1,
        maxLevel: ch.maxLevel ?? 99,
        initialEquipment: Array.isArray(ch.initialEquipment) ? ch.initialEquipment : [],
        traits: Array.isArray(ch.traits) ? ch.traits : [],
        customStats:
          Array.isArray(ch.customStats) && ch.customStats.length > 0
            ? ch.customStats
            : [
                {
                  id: 'hp',
                  name: 'HP',
                  type: 'number' as const,
                  value: String(ch.stats?.hp ?? 100),
                  maxValue: String(Math.max(100, ch.stats?.hp ?? 100)),
                  showInHud: true,
                },
              ],
      }))
    : [];

  return {
    ...rawProject,
    version: rawProject.version || 2,
    resolution: rawProject.resolution || '1920x1080',
    performanceMode: rawProject.performanceMode || 'auto',
    buildVersion: rawProject.buildVersion || '1.0.0',
    steamAppId: rawProject.steamAppId || '480',
    steamDepotId: rawProject.steamDepotId || '481',
    uiSettings: {
      menuLayout: 'centered',
      dialogueOpacity: 0.92,
      dialogueRadius: 16,
      hudVisible: true,
      pauseEnabled: true,
      showSpeakerTag: true,
      settingsEnabled: true,
      ...(rawProject.uiSettings || {}),
    },
    musicTracks:
      Array.isArray(rawProject.musicTracks) && rawProject.musicTracks.length > 0
        ? rawProject.musicTracks
        : [...BUILTIN_MUSIC_TRACKS],
    cutscenes: Array.isArray(rawProject.cutscenes) ? rawProject.cutscenes : [],
    assets: Array.isArray(rawProject.assets) ? rawProject.assets : [],
    items: Array.isArray(rawProject.items) ? rawProject.items : [],
    customTiles: Array.isArray(rawProject.customTiles) ? rawProject.customTiles : [],
    customProps: Array.isArray(rawProject.customProps) ? rawProject.customProps : [],
    variables: Array.isArray(rawProject.variables) ? rawProject.variables : [],
    plotNodes: Array.isArray(rawProject.plotNodes) ? rawProject.plotNodes : [],
    gameTranslations: rawProject.gameTranslations || {},
    gameLanguage: guessGameLanguage(rawProject),
    characters,
    scenes,
  };
}

/**
 * Older builds stamped every new project as Russian. If the project text has no Cyrillic at all while the
 * editor runs in another language, the game is really written in that language.
 */
function guessGameLanguage(p: GameProject): GameProject['gameLanguage'] {
  if (p.gameLanguage !== 'ru') return p.gameLanguage;
  const ui = loadInitialLanguage();
  if (ui === 'ru') return 'ru';
  const text = [p.title, p.subtitle, ...(p.plotNodes || []).flatMap((n) => [n.title, n.text, ...(n.choices || []).map((c) => c.text)]), ...(p.characters || []).map((c) => c.name)].join(' ');
  return /[А-Яа-яЁё]/.test(text) ? 'ru' : ui;
}

function loadInitialProject(): GameProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GameProject;
      if (parsed && Array.isArray(parsed.characters) && Array.isArray(parsed.scenes)) {
        return migrateProject(parsed);
      }
    }
  } catch {
    // Fallback
  }
  return createBlankProject('visual-novel');
}

function loadInitialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY) as LanguageCode | null;
    if (saved && saved in TRANSLATIONS) return saved;
  } catch {
    // Ignore
  }
  const sys = (typeof navigator !== 'undefined' ? navigator.languages?.[0] || navigator.language || '' : '').slice(0, 2).toLowerCase();
  return sys in TRANSLATIONS ? (sys as LanguageCode) : 'en';
}

interface NavItemDef {
  id: StudioTab;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export function App() {
  const [project, setProject] = useState<GameProject>(loadInitialProject);
  const [undoHistory, setUndoHistory] = useState<GameProject[]>([]);
  const [redoHistory, setRedoHistory] = useState<GameProject[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [showNewMenu, setShowNewMenu] = useState<boolean>(false);
  const [showBugReport, setShowBugReport] = useState<boolean>(false);
  const [showAboutModal, setShowAboutModal] = useState<boolean>(false);
  useLicenseBootstrap();

  const [language, setLanguage] = useState<LanguageCode>(loadInitialLanguage);
  const [langHintOff, setLangHintOff] = useState<string>(() => {
    try { return localStorage.getItem('indieforge_lang_hint_off') || ''; } catch { return ''; }
  });
  const [activeTab, setActiveTab] = useState<StudioTab>('dashboard');
  const [playStartSceneId, setPlayStartSceneId] = useState<string | null>(null);
  const [playStartNodeId, setPlayStartNodeId] = useState<string | null>(null);
  const [playStartVars, setPlayStartVars] = useState<Record<string, string> | null>(null);
  const [playSkipTitle, setPlaySkipTitle] = useState<boolean>(false);
  const [focusPlotNodeId, setFocusPlotNodeId] = useState<string | null>(null);
  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [systemSpecs, setSystemSpecs] = useState<SystemSpecs | null>(null);
  const [projectBytes, setProjectBytes] = useState<number>(0);
  const projectRef = useRef(project);
  projectRef.current = project;
  const lastUndoPushRef = useRef(0);

  const t = TRANSLATIONS[language] || TRANSLATIONS.en;
  setUiLang(language);
  setVoxelLibrary(project.customModels);
  const hardwareProfile = resolveHardwareProfile(systemSpecs, project.performanceMode || 'auto');

  // Load real local PC hardware specs & unlimited disk workspace autosave on mount
  useEffect(() => {
    let cancelled = false;
    fetchSystemSpecs()
      .then((specs) => {
        if (!cancelled) setSystemSpecs(specs);
      })
      .catch(() => {});

    {
      // desktop: autosave file on disk; browser: IndexedDB (both are larger than localStorage allows)
      loadDiskAutosave()
        .then((res) => {
          if (cancelled || !res.ok || !res.json) return;
          const parsed = JSON.parse(res.json) as GameProject;
          if (parsed && Array.isArray(parsed.characters) && Array.isArray(parsed.scenes)) {
            setProject(migrateProject(parsed));
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced autosave to local PC SSD (unlimited capacity) + localStorage fallback
  useEffect(() => {
    // Serialising a large project (tiles, data-URL images) is expensive: do it once, only after
    // the user pauses editing, instead of synchronously on every brush stroke.
    const timer = window.setTimeout(() => {
      const serialized = JSON.stringify(project);
      setProjectBytes(serialized.length);
      saveDiskAutosave(serialized).catch(() => {});
      try {
        localStorage.setItem(STORAGE_KEY, serialized);
      } catch {
        // localStorage has a ~5MB browser quota; local disk workspace handles large assets
      }
    }, hardwareProfile.autosaveDebounceMs);
    return () => window.clearTimeout(timer);
  }, [project, hardwareProfile.autosaveDebounceMs]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {
      // Ignore
    }
  }, [language]);

  const notify = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 3500);
  };

  const maxUndoSteps = hardwareProfile.maxUndoSteps;
  const updateProject = useCallback(
    (updater: (prev: GameProject) => GameProject) => {
      // Computed outside the setState updater: updaters must be pure (StrictMode runs them twice,
      // which previously pushed duplicate undo snapshots).
      const prev = projectRef.current;
      const next: GameProject = { ...updater(prev), updatedAt: new Date().toISOString() };
      projectRef.current = next;
      setProject(next);
      // Rapid successive edits (dragging a brush across tiles) collapse into a single undo step.
      const now = performance.now();
      if (now - lastUndoPushRef.current > 400) {
        setUndoHistory((h) => [...h.slice(-(maxUndoSteps - 1)), prev]);
      }
      lastUndoPushRef.current = now;
      setRedoHistory([]);
      setIsDirty(true);
    },
    [maxUndoSteps],
  );

  const handleGlobalUndo = () => {
    if (undoHistory.length === 0) return;
    const prevProj = undoHistory[undoHistory.length - 1];
    setUndoHistory((h) => h.slice(0, -1));
    setRedoHistory((r) => [...r, project]);
    lastUndoPushRef.current = 0;
    setProject(prevProj);
    setIsDirty(true);
  };

  const handleGlobalRedo = () => {
    if (redoHistory.length === 0) return;
    const nextProj = redoHistory[redoHistory.length - 1];
    setRedoHistory((r) => r.slice(0, -1));
    setUndoHistory((h) => [...h, project]);
    setProject(nextProj);
    setIsDirty(true);
  };

  // Keyboard shortcuts: Ctrl+S save, Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) undo / redo outside text fields.
  const hotkeysRef = useRef<{ save: () => void; undo: () => void; redo: () => void }>({ save: () => {}, undo: () => {}, redo: () => {} });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (k === 's' || k === 'ы') {
        e.preventDefault();
        hotkeysRef.current.save();
      } else if ((k === 'z' || k === 'я') && !typing) {
        e.preventDefault();
        if (e.shiftKey) hotkeysRef.current.redo();
        else hotkeysRef.current.undo();
      } else if ((k === 'y' || k === 'н') && !typing) {
        e.preventDefault();
        hotkeysRef.current.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Final synchronous autosave when the window closes, so the last seconds of work are never lost.
  useEffect(() => {
    const onUnload = () => {
      try {
        window.indieForgeAPI?.saveAutosaveSync?.(JSON.stringify(projectRef.current));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const handleSave = async () => {
    const slug = getProjectFileName(project.title);
    const json = JSON.stringify(project, null, 2);
    const res = await saveProjectToDisk(json, slug, currentFilePath);
    if (res.ok && res.filePath) {
      setCurrentFilePath(res.filePath);
      setIsDirty(false);
      notify(`${t.savedLabel}: ${res.filePath}`);
    } else if (res.error) {
      notify(res.error);
    }
  };

  const confirmDiscard = () =>
    !isDirty ||
    window.confirm(
      tl('В текущем проекте есть несохранённые изменения. Продолжить без сохранения?', 'The current project has unsaved changes. Continue without saving?'),
    );

  const handleOpen = async () => {
    if (!confirmDiscard()) return;
    const res = await openProjectFromDisk();
    if (res.ok && res.json) {
      try {
        const parsed = JSON.parse(res.json) as GameProject;
        if (!parsed.characters || !parsed.scenes || !parsed.plotNodes) {
          notify('Invalid project JSON');
          return;
        }
        setProject(migrateProject(parsed));
        setUndoHistory([]);
        setRedoHistory([]);
        setIsDirty(false);
        setCurrentFilePath(res.filePath || null);
        notify(parsed.title);
      } catch {
        notify('Invalid JSON');
      }
    }
  };

  hotkeysRef.current = { save: () => void handleSave(), undo: handleGlobalUndo, redo: handleGlobalRedo };

  const handleCreateTemplate = (genre: GameGenre, useDemo: boolean | 'story' | 'quest' = false) => {
    if (!confirmDiscard()) {
      setShowNewMenu(false);
      return;
    }
    setProject(
      useDemo === 'story'
        ? createStoryTemplate()
        : useDemo === 'quest'
          ? createQuestTemplate()
          : useDemo
            ? createStarterProject(genre)
            : createBlankProject(genre),
    );
    setUndoHistory([]);
    setRedoHistory([]);
    setIsDirty(false);
    setCurrentFilePath(null);
    setShowNewMenu(false);
    setActiveTab('dashboard');
  };

  const issues = validateProject(project, t);
  const issuesForTab = (tab: StudioTab) => issues.filter((i) => i.targetTab === tab).length;

  const navGroups: { title: string; items: NavItemDef[] }[] = [
    {
      title: t.groupProject,
      items: [
        { id: 'dashboard', label: t.navHome, icon: <Home className="h-4 w-4" /> },
        { id: 'ui', label: t.navUI, icon: <Layout className="h-4 w-4" /> },
        {
          id: 'items',
          label: t.navItems,
          icon: <Variable className="h-4 w-4" />,
          badge: project.variables.length + (project.items?.length || 0),
        },
      ],
    },
    {
      title: t.groupContent,
      items: [
        {
          id: 'characters',
          label: t.navCharacters,
          icon: <Users className="h-4 w-4" />,
          badge: project.characters.length,
        },
        {
          id: 'scenes',
          label: t.navScenes,
          icon: <ImageIcon className="h-4 w-4" />,
          badge: project.scenes.length,
        },
        {
          id: 'plot',
          label: t.navPlot,
          icon: <GitBranch className="h-4 w-4" />,
          badge: project.plotNodes.length,
        },
        {
          id: 'logic',
          label: tl('Логика игры', 'Game Logic'),
          icon: <Swords className="h-4 w-4" />,
          badge: project.gameRules ? project.gameRules.enemies.length + project.gameRules.skills.length : undefined,
        },
        {
          id: 'music',
          label: t.navMusic,
          icon: <Music className="h-4 w-4" />,
          badge: project.musicTracks.length,
        },
        {
          id: 'assets',
          label: t.navAssets,
          icon: <Layers className="h-4 w-4" />,
          badge: (project.assets || []).length,
        },
      ],
    },
    {
      title: t.groupRelease,
      items: [
        { id: 'localization', label: t.navLocalization, icon: <Globe className="h-4 w-4" /> },
        { id: 'playtest', label: tl('Тест игры', 'Playtest'), icon: <Gamepad2 className="h-4 w-4" /> },
        { id: 'release', label: tl('Выпуск: ПК, телефоны, Steam', 'Release: PC, phones, Steam'), icon: <Package className="h-4 w-4" /> },
      ],
    },
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0b0e14] text-slate-100 overflow-hidden">
      {/* Top Studio Bar */}
      <header className="h-14 shrink-0 border-b border-[#242d3d] bg-[#101520] px-4 flex items-center justify-between gap-3 relative z-40">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={studioLogo}
            alt="IndieForge Studio"
            className="h-9 w-9 rounded-xl object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(44,232,245,0.28)]"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-white truncate">
                {t.appTitle}
              </span>
              <span
                title={`v${__APP_VERSION__}`}
                className="rounded bg-amber-400/90 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950 shrink-0"
              >
                Beta
              </span>
              <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300 shrink-0">
                {project.genre === 'topdown-rpg' ? t.modeTopDownRpg : t.modeVisualNovel}
              </span>
              {systemSpecs && (
                <span
                  title={systemSpecs.cpuModel}
                  className="hidden md:inline-block rounded bg-[#63c74d]/15 border border-[#63c74d]/30 px-2 py-0.5 text-[10px] font-semibold text-[#63c74d] shrink-0"
                >
                  On-Premise • {systemSpecs.cpuCores}C / {(systemSpecs.totalRamMb / 1024).toFixed(0)}GB • {formatBytes(projectBytes)}
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {project.title} {currentFilePath ? `• ${currentFilePath}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusToast && (
            <span className="hidden xl:inline-block rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs text-emerald-200">
              {statusToast}
            </span>
          )}

          <div className="hidden sm:flex items-center gap-1 mr-1">
            <button
              onClick={() => setShowBugReport(true)}
              title={tl('Сообщить об ошибке', 'Report a bug')}
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-1.5 text-rose-200 hover:border-rose-400 cursor-pointer"
            >
              <Bug className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleGlobalUndo}
              disabled={undoHistory.length === 0}
              title={t.toolUndo}
              className="rounded-lg border border-[#242d3d] bg-[#181f2e] p-1.5 text-slate-200 hover:border-[#2ce8f5] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleGlobalRedo}
              disabled={redoHistory.length === 0}
              title={t.toolRedo}
              className="rounded-lg border border-[#242d3d] bg-[#181f2e] p-1.5 text-slate-200 hover:border-[#2ce8f5] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative">
            <button
              onClick={() => setShowNewMenu((s) => !s)}
              title={t.newProjectBtn}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-[#feae34]" />
              <span className="hidden min-[1700px]:inline">{t.newProjectBtn}</span>
            </button>
            {showNewMenu && (
              <div data-new-menu="" className="absolute right-0 mt-2 w-80 rounded-xl border border-[#242d3d] bg-[#131823] p-2 shadow-2xl space-y-1.5 z-50">
                <div className="px-3 pt-1 text-[10px] font-bold uppercase tracking-wider text-[#63c74d]">{tl('Готовый пример — легко начать', 'Ready example — easy start')}</div>
                <button
                  data-template="story"
                  onClick={() => handleCreateTemplate('visual-novel', 'story')}
                  className="w-full text-left rounded-lg px-3 py-2 text-xs text-slate-200 hover:bg-[#0099db]/25 cursor-pointer"
                >
                  <div className="font-semibold">📖 {tl('История с выбором', 'Story with choices')}</div>
                  <div className="text-[10px] text-slate-400">{tl('3 фона, 2 героя, выбор влияет на концовку, 2 концовки', '3 backgrounds, 2 characters, a choice that changes the ending, 2 endings')}</div>
                </button>
                <button
                  data-template="quest"
                  onClick={() => handleCreateTemplate('topdown-rpg', 'quest')}
                  className="w-full text-left rounded-lg px-3 py-2 text-xs text-slate-200 hover:bg-[#63c74d]/25 cursor-pointer"
                >
                  <div className="font-semibold">🗺️ {tl('RPG-квест «найди и принеси»', 'RPG quest “find and bring”')}</div>
                  <div className="text-[10px] text-slate-400">{tl('Карта, NPC, сундук с предметом, условие и награда', 'Map, NPC, chest with an item, a condition and a reward')}</div>
                </button>
                <div className="px-3 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-t border-[#242d3d]">{tl('С чистого листа', 'From scratch')}</div>
                <button
                  onClick={() => handleCreateTemplate('visual-novel')}
                  className="w-full text-left rounded-lg px-3 py-2 text-xs text-slate-200 hover:bg-[#0099db]/25 cursor-pointer"
                >
                  {t.modeVisualNovel}
                </button>
                <button
                  onClick={() => handleCreateTemplate('topdown-rpg')}
                  className="w-full text-left rounded-lg px-3 py-2 text-xs text-slate-200 hover:bg-[#63c74d]/25 cursor-pointer"
                >
                  {t.modeTopDownRpg}
                </button>
                <div className="border-t border-[#242d3d] pt-1.5">
                  <button
                    onClick={() => handleCreateTemplate('topdown-rpg', true)}
                    className="w-full text-left rounded-lg px-3 py-1.5 text-[11px] text-slate-400 hover:bg-[#181f2e] hover:text-slate-200 cursor-pointer"
                  >
                    {t.loadDemoProjectBtn}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div title={tl('Язык интерфейса редактора. Язык самой игры задаётся на главной странице проекта и в «Локализации».', 'Editor interface language. The game’s own language is set on the project home page and in Localization.')} className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-1 text-xs">
            <Globe className="h-3.5 w-3.5 text-[#2ce8f5]" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                  {lang.native}
                </option>
              ))}
            </select>
          </div>

          <button
            data-about
            onClick={() => setShowAboutModal(true)}
            title={t.aboutPrivacyBtn}
            className="rounded-xl border border-[#242d3d] bg-[#181f2e] p-1.5 text-slate-300 hover:border-[#2ce8f5] hover:text-white cursor-pointer"
          >
            <Info className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={handleOpen}
            title={t.btnOpen}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden min-[1700px]:inline">{t.btnOpen}</span>
          </button>

          <button
            onClick={handleSave}
            title={`${t.btnSave} (${kbd('Ctrl+S')})`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden min-[1700px]:inline">{t.btnSave}</span>
            {isDirty && <span title={t.unsavedLabel} className="h-2 w-2 rounded-full bg-[#feae34]" />}
          </button>

          {activeTab !== 'playtest' && (
            <button
              onClick={() => {
                setPlayStartSceneId(null);
                setPlayStartNodeId(null);
                setPlayStartVars(null);
                setPlaySkipTitle(false);
                setActiveTab('playtest');
              }}
              title={t.btnPlaytest}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#63c74d] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 transition cursor-pointer"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              {t.btnPlaytest}
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Grouped Left Navigation Rail (Project / Content / Release + Warning Dots) */}
        <nav className="w-60 shrink-0 border-r border-[#242d3d] bg-[#101520] p-3 flex flex-col justify-between overflow-y-auto">
          <div className="space-y-4">
            {navGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const active = activeTab === item.id;
                  const tabIssues = issuesForTab(item.id);
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[#0099db]/20 text-white border border-[#2ce8f5]/45'
                          : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className={active ? 'text-[#2ce8f5]' : 'text-slate-400'}>
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {tabIssues > 0 && (
                          <span
                            title={`${tabIssues} ${t.valTitle}`}
                            className="h-2 w-2 rounded-full bg-[#feae34]"
                          />
                        )}
                        {item.badge !== undefined && (
                          <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {item.badge}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#242d3d] bg-[#141925] p-3 text-[11px] text-slate-400">
            <div className="flex items-center justify-between">
              <span>{t.valTitle}</span>
              <span className={issues.filter((i) => !i.release).length === 0 ? 'text-[#63c74d] font-bold' : 'text-[#feae34] font-bold'}>
                {issues.filter((i) => !i.release).length}
              </span>
            </div>
          </div>
        </nav>

        {/* Active Studio Section */}
        <main className="flex-1 overflow-hidden flex flex-col">
          {project.gameLanguage && project.gameLanguage !== language && langHintOff !== `${project.id}:${project.gameLanguage}:${language}` && (
            <div data-lang-hint="" className="flex flex-wrap items-center gap-2 border-b border-[#feae34]/30 bg-[#feae34]/10 px-4 py-1.5 text-[11px] text-[#ffd79a]">
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 min-w-[240px]">
                {tl('Язык самой игры в этом проекте', 'This project’s game language is')} <b>{LANGUAGE_OPTIONS.find((o) => o.code === project.gameLanguage)?.native}</b>
                {tl(', поэтому стандартные тексты игры (имена, первые реплики, навыки в игре) на нём. Интерфейс редактора от этого не зависит.', ', so the game’s starter texts (names, first lines, in-game skills) use it. The editor interface does not depend on it.')}
              </span>
              <button
                data-lang-hint-fix=""
                onClick={() => updateProject((p) => relocalizeStarterTexts({ ...p, gameLanguage: language }, language))}
                className="rounded-lg border border-[#feae34]/60 bg-[#feae34]/15 px-2.5 py-0.5 font-semibold text-[#feae34] hover:bg-[#feae34]/25 cursor-pointer"
              >
                {tl('Сделать язык игры:', 'Set game language to:')} {LANGUAGE_OPTIONS.find((o) => o.code === language)?.native}
              </button>
              <button
                onClick={() => {
                  const k = `${project.id}:${project.gameLanguage}:${language}`;
                  setLangHintOff(k);
                  try { localStorage.setItem('indieforge_lang_hint_off', k); } catch { /* ignore */ }
                }}
                title={tl('Оставить как есть', 'Keep as is')}
                className="rounded px-1.5 text-[#ffd79a]/70 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-hidden">
          <SectionErrorBoundary name={activeTab} ru={language === 'ru'} onReport={() => setShowBugReport(true)}>
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                {t.appTitle}...
              </div>
            }
          >
            {activeTab === 'dashboard' && (
              <DashboardPanel
                project={project}
                t={t}
                systemSpecs={systemSpecs}
                hardwareProfile={hardwareProfile}
                onUpdateProject={updateProject}
                onNavigate={(tab, nodeId) => {
                  if (nodeId) setFocusPlotNodeId(nodeId);
                  setActiveTab(tab);
                }}
              />
            )}
            {activeTab === 'ui' && (
              <UIEditorPanel project={project} t={t} onUpdateProject={updateProject} />
            )}
            {activeTab === 'items' && (
              <ItemsFlagsPanel project={project} t={t} onUpdateProject={updateProject} onOpenLogic={() => setActiveTab('logic')} />
            )}
            {activeTab === 'characters' && (
              <CharacterEditor
                project={project}
                t={t}
                onUpdateProject={updateProject}
                onTestInGame={() => {
                  setPlayStartSceneId(null);
                  setPlayStartNodeId(null);
                setPlayStartVars(null);
                  setPlaySkipTitle(false);
                  setActiveTab('playtest');
                }}
              />
            )}
            {activeTab === 'scenes' && (
              <SceneEditor
                project={project}
                t={t}
                onUpdateProject={updateProject}
                onPlayFromScene={(sceneId) => {
                  setPlayStartSceneId(sceneId);
                  setPlayStartNodeId(null);
                setPlayStartVars(null);
                  setPlaySkipTitle(true);
                  setActiveTab('playtest');
                }}
              />
            )}
            {activeTab === 'plot' && (
              <PlotEditor
                project={project}
                t={t}
                initialSelectedNodeId={focusPlotNodeId}
                onUpdateProject={updateProject}
                onNavigate={setActiveTab}
                onPlayFromNode={(nodeId, vars) => {
                  setPlayStartSceneId(null);
                  setPlayStartVars(vars && Object.keys(vars).length ? vars : null);
                  setPlayStartNodeId(nodeId);
                  setPlaySkipTitle(true);
                  setActiveTab('playtest');
                }}
              />
            )}
            {activeTab === 'logic' && (
              <GameLogicPanel project={project} t={t} onUpdateProject={updateProject} />
            )}
            {activeTab === 'music' && (
              <MusicEditor project={project} t={t} onUpdateProject={updateProject} />
            )}
            {activeTab === 'assets' && (
              <AssetsPanel project={project} t={t} onUpdateProject={updateProject} />
            )}
            {activeTab === 'localization' && (
              <LocalizationPanel project={project} t={t} onUpdateProject={updateProject} />
            )}
            {(activeTab === 'playtest' || activeTab === 'release') && (
              <PlaytestPlayer
                focusRelease={activeTab === 'release'}
                project={project}
                t={t}
                initialSceneId={playStartSceneId}
                initialNodeId={playStartNodeId}
                initialVars={playStartVars}
                skipTitleScreen={playSkipTitle}
                onNavigate={setActiveTab}
                onProjectChange={updateProject}
              />
            )}
          </Suspense>
          </SectionErrorBoundary>
          </div>
        </main>
        {showBugReport && (
          <BugReportModal project={project} ru={language === 'ru'} activeTab={activeTab} onClose={() => setShowBugReport(false)} />
        )}
      </div>

      <UpdateToast />
      {showAboutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowAboutModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#242d3d] bg-[#131823] p-6 shadow-2xl space-y-4 text-xs text-slate-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2.5">
                <img src={studioLogo} alt="IndieForge" className="h-7 w-7 rounded-lg object-contain shrink-0" />
                {t.aboutModalTitle}
              </h2>
              <button
                onClick={() => setShowAboutModal(false)}
                className="rounded-lg border border-[#242d3d] bg-[#181f2e] p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="leading-relaxed">{t.aboutPrivacyDesc}</p>
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-1 text-[11px] text-slate-400">
              <div>{t.steamSysReqText}</div>
              <div>
                Version: {project.buildVersion || '1.0.0'} • Engine: Electron + React + Chromium Local Runtime
              </div>
              <div>Licenses: MIT / Electron & Chromium Open-Source Notices (bundled offline)</div>
            </div>
            <LicenseRow />
            <UpdateSettingsRow />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
