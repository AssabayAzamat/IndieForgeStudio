import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Film,
  Flag,
  Gamepad2,
  GitFork,
  NotebookPen,
  Keyboard,
  GitBranch,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Copy,
  Replace,
  ZoomIn,
  ZoomOut,
  ListOrdered,
  MessageSquare,
  Navigation,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Variable,
} from 'lucide-react';
import type {
  CharacterExpression,
  GameProject,
  PlotChoiceOption,
  PlotNode,
  PlotNodeType,
  SfxType,
  EnterAnim,
  SpeakerPosition,
  StageEffect,
  StudioTab,
  VariableEffect,
  VariableOp,
  Cutscene,
} from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { CharacterAvatar } from './CharacterAvatar';
import { SceneBackdrop } from './SceneBackdrop';
import { VnHtml, vnPortraitHtml } from './VnHtml';
import { vnKit } from '../utils/vnKit';
import { resolveEffectiveUI } from '../utils/uiTheme';
import { pickAudioAsset } from '../utils/ipcBridge';
import { CutsceneEditor } from './CutsceneEditor';
import { ConditionOpSelect, UnifiedVarSelect, VariableOpSelect } from './UnifiedVarSelect';
import { findUnifiedVar } from '../utils/variableEngine';
import { validateProject } from '../utils/projectValidation';
import { BranchNodeEditor, GameplayNodeEditor, InputNodeEditor, WordGameNodeEditor, branchSummary, wordGameSummary, TextTokenBar, defaultReachTarget, gameplaySummary, insertAtCaret } from './PlotNodeExtras';
import { interpolateText } from '../utils/textVars';
import { listUnifiedVariables } from '../utils/variableEngine';
import { BIOMES } from '../utils/biomes';
import { PixelTileSvg } from './PixelTileIcon';
import { getUiLang, tl } from '../i18n/extra';
import { VN_GAME_LABELS } from '../utils/vnPresets';
import { gameStartNodeId, scrubNodeRefs } from '../utils/plotStart';
import { SpriteLayerPicker } from './SpriteLayersEditor';

interface PlotEditorProps {
  project: GameProject;
  t: TranslationStrings;
  initialSelectedNodeId?: string | null;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
  onPlayFromNode?: (nodeId: string, vars?: Record<string, string>) => void;
  onNavigate?: (tab: StudioTab) => void;
}

const NODE_STYLE: Record<
  PlotNodeType,
  { border: string; badge: string; icon: React.ReactNode }
> = {
  start: {
    border: 'border-emerald-500/60',
    badge: 'bg-emerald-500/20 text-emerald-300',
    icon: <Play className="h-3 w-3" />,
  },
  dialogue: {
    border: 'border-violet-500/60',
    badge: 'bg-violet-500/20 text-violet-300',
    icon: <MessageSquare className="h-3 w-3" />,
  },
  narration: {
    border: 'border-sky-500/60',
    badge: 'bg-sky-500/20 text-sky-300',
    icon: <Sparkles className="h-3 w-3" />,
  },
  choice: {
    border: 'border-amber-500/60',
    badge: 'bg-amber-500/20 text-amber-300',
    icon: <GitBranch className="h-3 w-3" />,
  },
  cutscene: {
    border: 'border-pink-500/60',
    badge: 'bg-pink-500/20 text-pink-300',
    icon: <Film className="h-3 w-3" />,
  },
  variable: {
    border: 'border-cyan-500/60',
    badge: 'bg-cyan-500/20 text-cyan-300',
    icon: <Variable className="h-3 w-3" />,
  },
  scene_change: {
    border: 'border-indigo-500/60',
    badge: 'bg-indigo-500/20 text-indigo-300',
    icon: <Navigation className="h-3 w-3" />,
  },
  input: {
    border: 'border-teal-500/60',
    badge: 'bg-teal-500/20 text-teal-300',
    icon: <Keyboard className="h-3 w-3" />,
  },
  minigame: {
    border: 'border-fuchsia-500/60',
    badge: 'bg-fuchsia-500/20 text-fuchsia-300',
    icon: <NotebookPen className="h-3 w-3" />,
  },
  branch: {
    border: 'border-violet-500/60',
    badge: 'bg-violet-500/20 text-violet-300',
    icon: <GitFork className="h-3 w-3" />,
  },
  gameplay: {
    border: 'border-lime-500/60',
    badge: 'bg-lime-500/20 text-lime-300',
    icon: <Gamepad2 className="h-3 w-3" />,
  },
  ending: {
    border: 'border-rose-500/60',
    badge: 'bg-rose-500/20 text-rose-300',
    icon: <Flag className="h-3 w-3" />,
  },
};

const NODE_WIDTH = 225;
const NODE_HEIGHT = 108;

export const PlotEditor: React.FC<PlotEditorProps> = ({
  project,
  t,
  initialSelectedNodeId,
  onUpdateProject,
  onPlayFromNode,
  onNavigate,
}) => {
  const [viewMode, setViewMode] = useState<'storyboard' | 'graph' | 'cutscenes'>('storyboard');
  const selKey = `indieforge_plot_sel_${project.id}`;
  const [selectedId, setSelectedIdRaw] = useState<string>(() => {
    if (initialSelectedNodeId) return initialSelectedNodeId;
    try {
      const saved = localStorage.getItem(selKey);
      if (saved && project.plotNodes.some((n) => n.id === saved)) return saved;
    } catch {
      /* storage blocked */
    }
    return project.plotNodes[0]?.id || '';
  });
  const setSelectedId = (id: string) => {
    setSelectedIdRaw(id);
    try {
      localStorage.setItem(selKey, id);
    } catch {
      /* storage blocked */
    }
  };
  const [replaceText, setReplaceText] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [zoom, setZoom] = useState(1);
  const graphRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showSceneAudio, setShowSceneAudio] = useState<boolean>(false);
  const voicePreviewRef = useRef<HTMLAudioElement | null>(null);
  const [expandedChoiceIds, setExpandedChoiceIds] = useState<Record<string, boolean>>({});
  const [dragOrderId, setDragOrderId] = useState<string | null>(null);
  const [pan, setPan] = useState({ x: 20, y: 20 });

  const dragStateRef = useRef<
    | { kind: 'node'; id: string; startMouseX: number; startMouseY: number; origX: number; origY: number }
    | { kind: 'pan'; startMouseX: number; startMouseY: number; origPanX: number; origPanY: number }
    | null
  >(null);

  useEffect(() => {
    if (initialSelectedNodeId) setSelectedId(initialSelectedNodeId);
  }, [initialSelectedNodeId]);

  const selected = project.plotNodes.find((n) => n.id === selectedId) || project.plotNodes[0];
  const startId = gameStartNodeId(project);
  const issues = useMemo(() => validateProject(project, t), [project, t]);

  const updateNode = (id: string, patch: Partial<PlotNode>) => {
    onUpdateProject((prev) => ({
      ...prev,
      plotNodes: prev.plotNodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
  };

  const addNode = (type: PlotNodeType, insertAfterIdArg?: string) => {
    let insertAfterId = insertAfterIdArg;
    const anchor = project.plotNodes.find((n) => n.id === (insertAfterId || selected?.id));
    // an ending is the last screen: a step added after it is not chained to it
    if (anchor?.type === 'ending' && insertAfterId === anchor.id) insertAfterId = undefined;
    const oldNextId = insertAfterId && anchor?.type !== 'choice' ? anchor?.nextNodeId : undefined;
    // "+ Cutscene" with no cutscenes yet creates one right away instead of an empty step
    const autoCut: Cutscene | null =
      type === 'cutscene' && project.cutscenes.length === 0
        ? {
            id: `cut_${Date.now()}`,
            title: `${t.locCatCutscene} #1`,
            description: '',
            musicTrackId: undefined,
            frames: [{ id: `frame_${Date.now()}`, sceneId: anchor?.sceneId || project.startingSceneId || project.scenes[0]?.id, expression: 'neutral', caption: '', cameraEffect: 'zoom-in', durationSec: 4 }],
          }
        : null;
    const cutForStep = autoCut || project.cutscenes[0];

    const newNode: PlotNode = {
      id: `node_${Date.now()}`,
      type,
      title:
        type === 'cutscene'
          ? cutForStep?.title || t.nodeTypeNames.cutscene
          : t.nodeTypeNames[type],
      x: anchor ? anchor.x + 280 : 120,
      y: anchor ? anchor.y : 140,
      chapter: anchor?.chapter || (chapterFilter || undefined),
      characterId: project.characters[0]?.id,
      expression: 'neutral',
      speakerPosition: 'center',
      stageEffect: 'none',
      sfxType: 'none',
      // new steps start empty (the editor shows a hint) so placeholder words never reach the player
      text: '',
      nextNodeId: oldNextId,
      endingTitle: type === 'ending' ? t.nodeTypeNames.ending : undefined,
      ...(type === 'input'
        ? {
            text: tl('Как тебя зовут?', 'What is your name?'),
            characterId: undefined,
            inputCharacterId: (project.characters.find((c) => c.isPlayer) || project.characters.find((c) => c.id === 'char_hero'))?.id,
            inputPlaceholder: tl('Введите имя…', 'Enter a name…'),
            inputMaxLength: 16,
          }
        : {}),
      ...(type === 'branch'
        ? { text: '', characterId: undefined, branchMode: 'rules' as const, branches: [] }
        : {}),
      ...(type === 'minigame'
        ? {
            text: L('Время писать стихотворение! Выбирайте слова, которые понравятся вашему любимому участнику клуба.', 'Time to write a poem! Pick words your favourite club member will like.'),
            characterId: undefined,
            wordGame: { rounds: 10, perRound: 10, words: [], reactors: [] },
          }
        : {}),
      ...(type === 'gameplay'
        ? {
            text: '',
            characterId: undefined,
            gameplay: (() => {
              const sc = project.scenes.find((s) => s.id === (anchor?.sceneId || project.startingSceneId)) || project.scenes[0];
              const tgt = sc ? defaultReachTarget(sc) : { x: 0, y: 0 };
              return { sceneId: sc?.id || '', objective: 'reach' as const, x: tgt.x, y: tgt.y };
            })(),
          }
        : {}),
      cutsceneId: type === 'cutscene' ? cutForStep?.id : undefined,
      targetSceneId: type === 'scene_change' ? project.scenes[0]?.id : undefined,
      variableId: type === 'variable' ? project.variables[0]?.id : undefined,
      variableOp: type === 'variable' ? 'set' : undefined,
      variableValue:
        type === 'variable'
          ? project.variables[0]?.type === 'number'
            ? '1'
            : 'true'
          : undefined,
      choices:
        type === 'choice'
          ? [
              { id: `ch_${Date.now()}_1`, text: '', targetNodeId: '' },
              { id: `ch_${Date.now()}_2`, text: '', targetNodeId: '' },
            ]
          : undefined,
    };

    onUpdateProject((prev) => ({
      ...prev,
      cutscenes: autoCut ? [...prev.cutscenes, autoCut] : prev.cutscenes,
      plotNodes: prev.plotNodes
        .map((n) => {
          if (!insertAfterId || n.id !== insertAfterId) return n;
          if (n.type !== 'choice') return { ...n, nextNodeId: newNode.id };
          // only the first unlinked option leads to the new step — the next "+" fills the next option
          let used = false;
          return {
            ...n,
            choices: (n.choices || []).map((c) => {
              if (c.targetNodeId || used) return c;
              used = true;
              return { ...c, targetNodeId: newNode.id };
            }),
          };
        })
        .concat(newNode),
    }));
    setSelectedId(newNode.id);
  };

  const deleteNode = (id: string) => {
    if (project.plotNodes.length <= 1) return;
    onUpdateProject((prev) => {
      // every link to the deleted step disappears: next / choices, scene entries, NPCs, triggers, battles, goals…
      const rest = scrubNodeRefs({ ...prev, plotNodes: prev.plotNodes.filter((n) => n.id !== id) }, new Set([id]));
      return {
        ...rest,
        startNodeId: prev.startNodeId === id ? undefined : prev.startNodeId,
        plotNodes: rest.plotNodes.map((n) => ({ ...n, nextNodeId: n.nextNodeId || undefined })),
      };
    });
    const fallback = project.plotNodes.find((n) => n.id !== id);
    if (fallback) setSelectedId(fallback.id);
  };

  const reorderStoryNodes = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    onUpdateProject((prev) => {
      const list = [...prev.plotNodes];
      const fromIdx = list.findIndex((n) => n.id === fromId);
      const toIdx = list.findIndex((n) => n.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      // dropping a card on #1 makes it the first step of the game
      return { ...prev, plotNodes: list, ...(toIdx === 0 ? { startNodeId: moved.id } : {}) };
    });
  };

  /**
   * Lays the story out by branches: every step goes one column right of the step that leads to it, choices fan out
   * downwards. With chapters, each chapter gets its own horizontal band (top to bottom in story order).
   */
  const autoLayout = () => {
    onUpdateProject((prev) => {
      const nodes = prev.plotNodes;
      const byId = new Map(nodes.map((n) => [n.id, n]));
      const outs = (n: PlotNode): string[] =>
        [n.nextNodeId, ...(n.choices || []).map((c) => c.targetNodeId), ...(n.type === 'branch' ? (n.branches || []).map((b) => b.targetNodeId) : [])].filter(
          (id): id is string => !!id && byId.has(id),
        );
      const incoming = new Set(nodes.flatMap(outs));
      const roots = [...nodes.filter((n) => n.type === 'start'), ...nodes.filter((n) => n.type !== 'start' && !incoming.has(n.id))];
      // story order (BFS from the starts) decides chapter order and row order
      const order: string[] = [];
      const depth = new Map<string, number>();
      const queue: string[] = [];
      const visit = (id: string, d: number) => {
        if (depth.has(id)) return;
        depth.set(id, d);
        order.push(id);
        queue.push(id);
      };
      for (const r of roots.length ? roots : nodes.slice(0, 1)) {
        visit(r.id, 0);
        while (queue.length) {
          const id = queue.shift()!;
          for (const o of outs(byId.get(id)!)) visit(o, depth.get(id)! + 1);
        }
      }
      for (const n of nodes) if (!depth.has(n.id)) visit(n.id, 0);
      const chapters: string[] = [];
      for (const id of order) {
        const c = byId.get(id)!.chapter || '';
        if (!chapters.includes(c)) chapters.push(c);
      }
      const pos = new Map<string, { x: number; y: number }>();
      let bandTop = 80;
      for (const ch of chapters) {
        const ids = order.filter((id) => (byId.get(id)!.chapter || '') === ch);
        const minD = Math.min(...ids.map((id) => depth.get(id)!));
        const rows = new Map<number, number>();
        let maxRow = 0;
        for (const id of ids) {
          const col = depth.get(id)! - minD;
          const row = rows.get(col) || 0;
          rows.set(col, row + 1);
          maxRow = Math.max(maxRow, row);
          pos.set(id, { x: 60 + col * 270, y: bandTop + (ch ? 40 : 0) + row * 150 });
        }
        bandTop += (ch ? 40 : 0) + (maxRow + 1) * 150 + 70;
      }
      return { ...prev, plotNodes: nodes.map((n) => ({ ...n, ...(pos.get(n.id) || {}) })) };
    });
    setPan({ x: 20, y: 20 });
  };
  const chapterList = useMemo(() => {
    const out: string[] = [];
    for (const n of project.plotNodes) if (n.chapter && !out.includes(n.chapter)) out.push(n.chapter);
    return out;
  }, [project.plotNodes]);
  const CH_COLORS = ['#2ce8f5', '#feae34', '#b55088', '#63c74d', '#a78bfa', '#f472b6', '#0099db', '#e43b44'];
  const chapterBoxes = useMemo(
    () =>
      chapterList.map((ch, i) => {
        const ns = project.plotNodes.filter((n) => n.chapter === ch);
        const x = Math.min(...ns.map((n) => n.x)) - 18;
        const y = Math.min(...ns.map((n) => n.y)) - 40;
        return { ch, color: CH_COLORS[i % CH_COLORS.length], x, y, w: Math.max(...ns.map((n) => n.x + NODE_WIDTH)) + 18 - x, h: Math.max(...ns.map((n) => n.y + NODE_HEIGHT)) + 18 - y };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chapterList, project.plotNodes],
  );
  const [chapterFilter, setChapterFilter] = useState<string>('');
  const [varTestOpen, setVarTestOpen] = useState(false);
  const [varTestValues, setVarTestValues] = useState<Record<string, string>>({});

  const edges = useMemo(() => {
    const list: { id: string; from: PlotNode; to: PlotNode; label?: string; color: string }[] = [];
    for (const node of project.plotNodes) {
      if (node.nextNodeId) {
        const target = project.plotNodes.find((t) => t.id === node.nextNodeId);
        if (target) {
          list.push({ id: `${node.id}->${target.id}`, from: node, to: target, color: '#2ce8f5' });
        }
      }
      (node.type === 'branch' ? node.branches || [] : []).forEach((r, idx) => {
        const target = project.plotNodes.find((t) => t.id === r.targetNodeId);
        if (target) list.push({ id: `${node.id}->${r.id}->${target.id}`, from: node, to: target, label: `?${idx + 1}`, color: '#a78bfa' });
      });
      if (node.choices) {
        node.choices.forEach((choice, idx) => {
          const target = project.plotNodes.find((t) => t.id === choice.targetNodeId);
          if (target) {
            list.push({
              id: `${node.id}->${choice.id}->${target.id}`,
              from: node,
              to: target,
              label: `#${idx + 1}`,
              color: '#feae34',
            });
          }
        });
      }
    }
    return list;
  }, [project.plotNodes]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startMouseX;
    const dy = e.clientY - drag.startMouseY;
    if (drag.kind === 'node') {
      updateNode(drag.id, { x: Math.max(0, drag.origX + dx / zoom), y: Math.max(0, drag.origY + dy / zoom) });
    } else {
      setPan({ x: drag.origPanX + dx, y: drag.origPanY + dy });
    }
  };

  const handleMouseUp = () => {
    dragStateRef.current = null;
  };

  /** Fit every step into the visible graph area. */
  const fitGraph = () => {
    const el = graphRef.current;
    const nodes = project.plotNodes;
    if (!el || !nodes.length) return;
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + NODE_WIDTH));
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_HEIGHT));
    const w = el.clientWidth - 48;
    const h = el.clientHeight - 48;
    const z = Math.max(0.3, Math.min(1, w / Math.max(1, maxX - minX), h / Math.max(1, maxY - minY)));
    setZoom(z);
    setPan({ x: 24 - minX * z + Math.max(0, (w - (maxX - minX) * z) / 2), y: 24 - minY * z + Math.max(0, (h - (maxY - minY) * z) / 2) });
  };
  useEffect(() => {
    if (viewMode !== 'graph') return;
    const id = window.setTimeout(fitGraph, 30);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);
  const zoomBy = (f: number) => setZoom((z) => Math.max(0.3, Math.min(2, +(z * f).toFixed(3))));

  /** Copy of a step (text, speaker, options) placed right after it in the list; links are kept on the copy's options only. */
  const duplicateNode = (id: string) => {
    const src = project.plotNodes.find((n) => n.id === id);
    if (!src) return;
    const stamp = Date.now();
    const copy: PlotNode = {
      ...JSON.parse(JSON.stringify(src)),
      id: `node_${stamp}`,
      title: `${src.title} (${L('копия', 'copy')})`,
      x: src.x + 30,
      y: src.y + NODE_HEIGHT + 30,
      nextNodeId: src.nextNodeId,
      choices: src.choices?.map((c, i) => ({ ...c, id: `ch_${stamp}_${i}` })),
    };
    onUpdateProject((prev) => {
      const list = [...prev.plotNodes];
      list.splice(list.findIndex((n) => n.id === id) + 1, 0, copy);
      return { ...prev, plotNodes: list };
    });
    setSelectedId(copy.id);
  };

  /** Find & replace across step titles, texts, choice options, ending titles and cutscene captions. */
  const countMatches = (q: string) => {
    if (!q) return 0;
    let c = 0;
    const cnt = (s?: string) => {
      if (s) c += s.split(q).length - 1;
    };
    project.plotNodes.forEach((n) => {
      cnt(n.title);
      cnt(n.text);
      cnt(n.endingTitle);
      n.choices?.forEach((o) => cnt(o.text));
    });
    project.cutscenes.forEach((cs) => cs.frames.forEach((f) => cnt(f.caption)));
    return c;
  };
  const replaceAll = () => {
    const q = searchQuery;
    if (!q) return;
    const r = (s?: string) => (s ? s.split(q).join(replaceText) : s);
    onUpdateProject((prev) => ({
      ...prev,
      plotNodes: prev.plotNodes.map((n) => ({
        ...n,
        title: r(n.title) || n.title,
        text: r(n.text) ?? n.text,
        endingTitle: r(n.endingTitle),
        choices: n.choices?.map((o) => ({ ...o, text: r(o.text) ?? o.text })),
      })),
      cutscenes: prev.cutscenes.map((cs) => ({ ...cs, frames: cs.frames.map((f) => ({ ...f, caption: r(f.caption) ?? f.caption })) })),
    }));
  };

  const addChoiceOption = () => {
    if (!selected) return;
    const nextChoice: PlotChoiceOption = {
      id: `ch_${Date.now()}`,
      text: t.choiceDefaultText,
      targetNodeId: '',
    };
    updateNode(selected.id, { choices: [...(selected.choices || []), nextChoice] });
  };

  const filteredNodes = project.plotNodes.filter((n) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      n.title.toLowerCase().includes(q) ||
      (n.text || '').toLowerCase().includes(q) ||
      (n.endingTitle || '').toLowerCase().includes(q) ||
      (n.choices || []).some((o) => (o.text || '').toLowerCase().includes(q))
    );
  });

  const L = tl;
  // "4. [Ending] Ending — You found the tree…": number + a text snippet so same-named steps can be told apart
  const stepLabel = (n: PlotNode) => {
    const snip = n.title === t.nodeTypeNames[n.type] && n.text ? ` — ${n.text.slice(0, 28)}${n.text.length > 28 ? '…' : ''}` : '';
    return `${project.plotNodes.indexOf(n) + 1}. [${t.nodeTypeNames[n.type]}] ${n.title}${snip}`;
  };
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  /** Preview text with {variables} filled from their initial values. */
  const previewInterp = (s: string) =>
    interpolateText(s, {
      characters: project.characters,
      vars: {},
      varDefs: listUnifiedVariables(project).map((v) => ({ id: v.id, name: v.name, displayLabel: v.displayLabel, initialValue: v.initialValue })),
    });
  /** Scene the story is in when it reaches `nodeId` (last explicit scene / scene change before it). */
  const inheritedSceneIdOf = (nodeId: string): string | undefined => {
    const idx = project.plotNodes.findIndex((n) => n.id === nodeId);
    for (let i = idx - 1; i >= 0; i--) {
      const n = project.plotNodes[i];
      if (n.type === 'scene_change' && n.targetSceneId) return n.targetSceneId;
      if (n.sceneId) return n.sceneId;
    }
    return project.startingSceneId;
  };
  const inheritedScene = selected
    ? project.scenes.find((s) => s.id === inheritedSceneIdOf(selected.id)) || project.scenes[0]
    : undefined;
  const previewScene =
    (selected &&
      project.scenes.find(
        (s) => s.id === (selected.type === 'scene_change' ? selected.targetSceneId : selected.sceneId),
      )) ||
    inheritedScene ||
    project.scenes[0];
  const placedIds = new Set((previewScene?.placedCharacters || []).map((p) => p.characterId));
  const previewChar =
    selected && (selected.type === 'dialogue' || selected.type === 'choice')
      ? project.characters.find((c) => c.id === selected.characterId)
      : undefined;
  const previewUi = resolveEffectiveUI(project, previewScene);
  const speaksLine = selected && ['dialogue', 'choice', 'narration', 'start', 'ending', 'input'].includes(selected.type);
  const previewSpeaker = previewChar
    ? { characterId: previewChar.id, expression: selected?.expression, dim: previewUi.dimNonSpeakers !== false }
    : undefined;
  const previewStageHtml =
    previewChar && !placedIds.has(previewChar.id) && previewUi.portraitPlacement !== 'hidden' && selected?.type !== 'ending'
      ? vnKit.stage({
          ui: previewUi,
          cast: [
            {
              html: vnPortraitHtml(previewChar, vnKit.layerKey(selected) || selected?.expression),
              pos: selected?.speakerPosition || 'center',
              speaking: true,
            },
          ],
        })
      : '';
  const previewDialogueHtml =
    selected && speaksLine
      ? vnKit.dialogue({
          ui: previewUi,
          speakerName: previewChar ? previewChar.name : '',
          speakerColor: previewChar?.themeColor,
          text: previewInterp(selected.text || '') || '…',
          typing: false,
          choices:
            selected.type === 'choice' ? (selected.choices || []).map((ch, idx) => ({ label: previewInterp(ch.text || '') || '…', idx })) : [],
          input:
            selected.type === 'input'
              ? { placeholder: previewInterp(selected.inputPlaceholder || ''), maxLength: selected.inputMaxLength || 16, value: '', ok: t.btnContinue || 'OK' }
              : undefined,
          ending:
            selected.type === 'ending'
              ? { label: L('Концовка', 'Ending'), title: previewInterp(selected.endingTitle || selected.title), text: previewInterp(selected.text), again: t.playAgain, endingsLabel: '' }
              : undefined,
          quick: previewUi.showQuickMenu === false ? undefined : (() => { const g = VN_GAME_LABELS[getUiLang()] || VN_GAME_LABELS.en; return { history: g.history, auto: g.auto, skip: g.skip, save: g.save, load: g.load }; })(),
          modes: {},
        })
      : '';

  if (viewMode === 'cutscenes') {
    return (
      <div className="h-full flex flex-col bg-[#0d1117] overflow-hidden">
        <div className="border-b border-[#242d3d] bg-[#121722] px-4 py-2.5 flex items-center justify-between">
          <div className="flex rounded-xl border border-[#242d3d] bg-[#0b0f17] p-1 text-xs">
            <button
              data-subtab="" onClick={() => setViewMode('storyboard')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <ListOrdered className="h-3.5 w-3.5" />
              {t.storyboardMode}
            </button>
            <button
              data-subtab="" onClick={() => setViewMode('graph')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <GitBranch className="h-3.5 w-3.5" />
              {t.graphMode}
            </button>
            <button
              data-subtab="" onClick={() => setViewMode('cutscenes')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium bg-pink-500 text-white cursor-pointer"
            >
              <Film className="h-3.5 w-3.5" />
              {t.cutscenesTitle} ({project.cutscenes.length})
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-hidden">
          <CutsceneEditor project={project} t={t} onUpdateProject={onUpdateProject} />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full grid grid-cols-12 overflow-hidden bg-[#0d1117]">
      {/* Left / Main Story Area */}
      <div className="col-span-12 lg:col-span-8 flex flex-col border-r border-[#242d3d] overflow-hidden">
        {/* Top Toolbar */}
        <div className="border-b border-[#242d3d] bg-[#121722] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-xl border border-[#242d3d] bg-[#0b0f17] p-1 text-xs">
            <button
              data-subtab="" onClick={() => setViewMode('storyboard')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                viewMode === 'storyboard' ? 'bg-[#0099db] text-white' : 'text-slate-300'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              {t.storyboardMode}
            </button>
            <button
              data-subtab="" onClick={() => setViewMode('graph')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium cursor-pointer ${
                viewMode === 'graph' ? 'bg-[#0099db] text-white' : 'text-slate-300'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              {t.graphMode}
            </button>
            <button
              data-subtab="" onClick={() => setViewMode('cutscenes')}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium text-pink-300 hover:text-white cursor-pointer"
            >
              <Film className="h-3.5 w-3.5" />
              {t.cutscenesTitle} ({project.cutscenes.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => addNode('dialogue', selected?.id)}
              className="rounded-lg bg-violet-500/20 border border-violet-500/35 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/30 cursor-pointer"
            >
              {t.addDialogue}
            </button>
            <button
              onClick={() => addNode('narration', selected?.id)}
              className="rounded-lg bg-sky-500/20 border border-sky-500/35 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/30 cursor-pointer"
            >
              {t.addNarration}
            </button>
            <button
              onClick={() => addNode('cutscene', selected?.id)}
              className="rounded-lg bg-pink-500/20 border border-pink-500/35 px-2.5 py-1.5 text-xs font-medium text-pink-200 hover:bg-pink-500/30 cursor-pointer"
            >
              {t.addCutsceneStep}
            </button>
            <button
              onClick={() => addNode('choice', selected?.id)}
              className="rounded-lg bg-amber-500/20 border border-amber-500/35 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/30 cursor-pointer"
            >
              {t.addChoice}
            </button>
            <button
              data-add-minigame=""
              onClick={() => addNode('minigame', selected?.id)}
              title={L('Мини-игра: игрок выбирает слова, каждое даёт очки персонажам', 'Mini-game: the player picks words, each gives points to characters')}
              className="rounded-lg bg-fuchsia-500/20 border border-fuchsia-500/35 px-2.5 py-1.5 text-xs font-medium text-fuchsia-200 hover:bg-fuchsia-500/30 cursor-pointer"
            >
              + {L('Мини-игра слов', 'Word game')}
            </button>
            <button
              data-add-branch=""
              onClick={() => addNode('branch', selected?.id)}
              title={L('Игра сама выбирает следующий шаг по переменным — игрок ничего не видит', 'The game picks the next step from variables — the player sees nothing')}
              className="rounded-lg bg-violet-500/20 border border-violet-500/35 px-2.5 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/30 cursor-pointer"
            >
              + {L('Условие', 'Condition')}
            </button>
            <button
              onClick={() => addNode('gameplay', selected?.id)}
              title={L('Игровая сцена 2D / 2.5D / 3D с заданием', 'Playable 2D / 2.5D / 3D scene with an objective')}
              className="rounded-lg bg-lime-500/20 border border-lime-500/35 px-2.5 py-1.5 text-xs font-medium text-lime-200 hover:bg-lime-500/30 cursor-pointer"
            >
              + {L('Игровая сцена', 'Gameplay')}
            </button>
            <button
              onClick={() => addNode('input', selected?.id)}
              title={L('Игрок вводит текст (например, своё имя)', 'Player types text (e.g. their name)')}
              className="rounded-lg bg-teal-500/20 border border-teal-500/35 px-2.5 py-1.5 text-xs font-medium text-teal-200 hover:bg-teal-500/30 cursor-pointer"
            >
              + {L('Ввод текста', 'Text input')}
            </button>
            <button
              onClick={() => addNode('ending', selected?.id)}
              className="rounded-lg bg-rose-500/20 border border-rose-500/35 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer"
            >
              {t.addEnding}
            </button>
            {viewMode === 'graph' && (
              <div className="ml-auto inline-flex items-center gap-1">
                {chapterList.length > 0 && (
                  <select
                    data-chapter-filter=""
                    value={chapterFilter}
                    onChange={(e) => setChapterFilter(e.target.value)}
                    title={L('Показать одну главу (остальные бледнеют)', 'Show one chapter (others fade)')}
                    className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-xs text-white"
                  >
                    <option value="">{L('Все главы', 'All chapters')}</option>
                    {chapterList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
                <button data-graph-fit="" onClick={fitGraph} title={L('Вписать всё в экран', 'Fit everything')} className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/15 cursor-pointer">
                  <Maximize2 className="h-3.5 w-3.5" /> {L('Вписать', 'Fit')}
                </button>
                <button onClick={() => zoomBy(1 / 1.2)} title={L('Отдалить', 'Zoom out')} className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/15 cursor-pointer"><ZoomOut className="h-3.5 w-3.5" /></button>
                <span className="w-10 text-center text-[10px] text-slate-400">{Math.round(zoom * 100)}%</span>
                <button onClick={() => zoomBy(1.2)} title={L('Приблизить', 'Zoom in')} className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/15 cursor-pointer"><ZoomIn className="h-3.5 w-3.5" /></button>
                <button
                  onClick={() => { autoLayout(); window.setTimeout(fitGraph, 40); }}
                  data-auto-layout=""
                  title={L('Расставить по веткам: каждый следующий шаг правее, выборы веером вниз, главы — отдельными полосами', 'Lay out by branches: each next step to the right, choices fan out downwards, chapters in separate bands')}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/15 cursor-pointer"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Search & Quick Variables Strip */}
        <div className="border-b border-[#242d3d] bg-[#101520] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchStoryPlaceholder}
              className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] pl-8 pr-3 py-1 text-xs text-white focus:border-[#2ce8f5] focus:outline-none"
            />
          </div>
          <button
            data-replace-toggle=""
            onClick={() => setShowReplace((v) => !v)}
            title={L('Найти и заменить во всём сюжете', 'Find & replace in the whole story')}
            className={`rounded-lg border px-2 py-1 text-[11px] cursor-pointer ${showReplace ? 'border-[#2ce8f5] text-[#2ce8f5]' : 'border-[#242d3d] text-slate-400 hover:text-white'}`}
          >
            <Replace className="h-3.5 w-3.5" />
          </button>
          {showReplace && (
            <div className="flex items-center gap-1.5">
              <input
                data-replace-input=""
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder={L('Заменить на…', 'Replace with…')}
                className="w-40 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-xs text-white focus:border-[#2ce8f5] focus:outline-none"
              />
              <button
                data-replace-all=""
                disabled={!searchQuery || countMatches(searchQuery) === 0}
                onClick={replaceAll}
                className="rounded-lg bg-[#0099db] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                {L('Заменить всё', 'Replace all')} ({countMatches(searchQuery)})
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {project.variables.map((v) => (
              <span
                key={v.id}
                className="rounded-full border border-[#242d3d] bg-[#161c2a] px-2.5 py-0.5 text-[10px] text-[#feae34]"
              >
                {v.name}: {v.initialValue}
              </span>
            ))}
          </div>
        </div>

        {/* STORYBOARD TIMELINE VIEW */}
        {viewMode === 'storyboard' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#090c12]">
            <div data-start-info="" className="flex flex-wrap items-center gap-2 rounded-xl border border-[#63c74d]/30 bg-[#63c74d]/5 px-3 py-2 text-[11px] text-slate-300">
              <span className="font-bold text-[#63c74d]">▶ {tl('Начало игры', 'Game start')}:</span>
              {startId ? (
                <span className="text-white">{project.plotNodes.find((n) => n.id === startId)?.title}</span>
              ) : (
                <span>{tl('игра начинается сразу на карте, сюжет запускают NPC и триггеры', 'the game starts on the map; NPCs and triggers start the story')}</span>
              )}
              <span className="text-slate-500">
                {tl('— перетащите любой шаг на 1-е место или нажмите «▶ Сделать началом игры» на выбранном шаге.', '— drag any step to #1 or press “▶ Make game start” on the selected step.')}
              </span>
              {project.startNodeId && project.genre === 'topdown-rpg' && (
                <button className="ml-auto rounded-lg border border-[#242d3d] px-2 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 cursor-pointer" onClick={() => onUpdateProject((prev) => ({ ...prev, startNodeId: undefined }))}>
                  {tl('Начинать на карте', 'Start on the map')}
                </button>
              )}
            </div>
            {filteredNodes.map((node, index) => {
              const style = NODE_STYLE[node.type];
              const isSelected = selected?.id === node.id;
              const speaker = project.characters.find((c) => c.id === node.characterId);
              const linkedCutscene = project.cutscenes.find((c) => c.id === node.cutsceneId);
              const nextNode = project.plotNodes.find((n) => n.id === node.nextNodeId);
              const nodeIssues = issues.filter((i) => i.nodeId === node.id);

              return (
                <div
                  key={node.id}
                  draggable
                  onDragStart={() => setDragOrderId(node.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragOrderId) reorderStoryNodes(dragOrderId, node.id);
                    setDragOrderId(null);
                  }}
                  onClick={() => setSelectedId(node.id)}
                  className={`group rounded-2xl border p-3.5 transition cursor-pointer flex items-start gap-3 ${
                    style.border
                  } ${
                    isSelected
                      ? 'bg-[#151c2b] ring-2 ring-[#2ce8f5]/70 shadow-xl'
                      : 'bg-[#111622] hover:bg-[#151c2b]/80'
                  }`}
                >
                  <div className="flex flex-col items-center gap-1.5 shrink-0 pt-0.5">
                    <GripVertical className="h-4 w-4 text-slate-500 cursor-grab" />
                    <span className="h-5 w-5 rounded-full bg-white/10 text-[10px] font-bold flex items-center justify-center text-slate-300">
                      {index + 1}
                    </span>
                    {speaker && (node.type === 'dialogue' || node.type === 'choice') && (
                      <CharacterAvatar
                        character={speaker}
                        expression={node.expression}
                        size={42}
                        className="rounded-lg"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${style.badge}`}>
                          {style.icon}
                          {t.nodeTypeNames[node.type]}
                        </span>
                        <span className="text-sm font-semibold text-white">{node.title}</span>
                        {speaker && (node.type === 'dialogue' || node.type === 'choice') && (
                          <span className="text-xs font-medium" style={{ color: speaker.themeColor }}>
                            • {speaker.name}
                          </span>
                        )}
                        {nodeIssues.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
                            {nodeIssues.length}
                          </span>
                        )}
                        {node.id === startId && (
                          <span data-start-badge="" className="inline-flex items-center gap-1 rounded-full border border-[#63c74d]/60 bg-[#63c74d]/15 px-2 py-0.5 text-[10px] font-bold text-[#63c74d]">
                            ▶ {tl('Начало игры', 'Game start')}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {nextNode && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <ArrowRight className="h-3 w-3 text-[#2ce8f5]" />
                            {nextNode.title}
                          </span>
                        )}
                        {node.id !== startId && isSelected && (
                          <button
                            data-make-start=""
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateProject((prev) => ({ ...prev, startNodeId: node.id }));
                            }}
                            title={tl('Игра будет начинаться с этого шага', 'The game will begin with this step')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#63c74d]/40 px-2 py-0.5 text-[10px] font-bold text-[#63c74d] hover:bg-[#63c74d]/15 cursor-pointer"
                          >
                            ▶ {tl('Сделать началом игры', 'Make game start')}
                          </button>
                        )}
                        {onPlayFromNode && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onPlayFromNode(node.id);
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg bg-[#63c74d]/20 border border-[#63c74d]/40 px-2 py-0.5 text-[10px] font-bold text-[#63c74d] hover:bg-[#63c74d]/30 cursor-pointer transition-opacity ${isSelected ? '' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'}`}
                          >
                            <Play className="h-2.5 w-2.5 fill-current" />
                            {t.playFromHere}
                          </button>
                        )}
                      </div>
                    </div>

                    {node.type === 'cutscene' ? (
                      <div className="rounded-xl border border-pink-500/25 bg-pink-950/20 px-3 py-1.5 text-xs text-pink-200 flex items-center gap-2">
                        <Film className="h-4 w-4 text-pink-400 shrink-0" />
                        <span>
                          {t.cutscenesTitle}: <strong>{linkedCutscene?.title || '...'}</strong>
                        </span>
                      </div>
                    ) : node.type === 'minigame' ? (
                      <div className="rounded-xl border border-fuchsia-500/25 bg-fuchsia-950/20 px-3 py-1.5 text-xs text-fuchsia-200 flex items-center gap-2">
                        <NotebookPen className="h-4 w-4 text-fuchsia-400 shrink-0" />
                        <span>{wordGameSummary(node, project, L)}</span>
                      </div>
                    ) : node.type === 'branch' ? (
                      <div className="rounded-xl border border-violet-500/25 bg-violet-950/20 px-3 py-1.5 text-xs text-violet-200 flex items-center gap-2">
                        <GitFork className="h-4 w-4 text-violet-400 shrink-0" />
                        <span>{branchSummary(node, project, L)}</span>
                      </div>
                    ) : node.type === 'gameplay' ? (
                      <div className="rounded-xl border border-lime-500/25 bg-lime-950/20 px-3 py-1.5 text-xs text-lime-200 flex items-center gap-2">
                        <Gamepad2 className="h-4 w-4 text-lime-400 shrink-0" />
                        <span>{gameplaySummary(node, project, L)}</span>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {node.text}
                        {node.type === 'input' && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded-md border border-teal-500/30 bg-teal-500/10 px-1.5 py-0.5 text-[10px] text-teal-200">
                            <Keyboard className="h-3 w-3" /> {node.inputPlaceholder || '…'}
                            {node.inputCharacterId && ` → ${project.characters.find((c) => c.id === node.inputCharacterId)?.name || ''}`}
                          </span>
                        )}
                      </p>
                    )}

                    {/* Choices with explicit target node arrows */}
                    {node.type === 'choice' && node.choices && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {node.choices.map((ch) => {
                          const targetNode = project.plotNodes.find(
                            (n) => n.id === ch.targetNodeId,
                          );
                          return (
                            <span
                              key={ch.id}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                                targetNode
                                  ? 'border-amber-400/25 bg-amber-500/10 text-amber-200'
                                  : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                              }`}
                            >
                              <span>{ch.text}</span>
                              <ArrowRight className="h-3 w-3 opacity-75" />
                              <strong className="text-[10px]">
                                {targetNode ? targetNode.title : '⚠ ?'}
                              </strong>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {isSelected && (
                      <div className="pt-1 flex flex-wrap gap-2">
                        <button
                          data-dup-step=""
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateNode(node.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          {L('Дублировать шаг', 'Duplicate step')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* NODE GRAPH VIEW */
          <div
            className="relative flex-1 overflow-hidden bg-[#090c12] select-none cursor-grab active:cursor-grabbing"
            style={{
              backgroundImage: 'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                dragStateRef.current = {
                  kind: 'pan',
                  startMouseX: e.clientX,
                  startMouseY: e.clientY,
                  origPanX: pan.x,
                  origPanY: pan.y,
                };
              }
            }}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            ref={graphRef}
            data-graph=""
            onWheel={(e) => {
              if (!e.ctrlKey && Math.abs(e.deltaY) < 1) return;
              zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
            }}
          >
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0' }}
            >
              <svg className="overflow-visible w-full h-full">
                {edges.map((edge) => {
                  const x1 = edge.from.x + NODE_WIDTH;
                  const y1 = edge.from.y + NODE_HEIGHT / 2;
                  const x2 = edge.to.x;
                  const y2 = edge.to.y + NODE_HEIGHT / 2;
                  const cx = Math.max(40, Math.abs(x2 - x1) * 0.45);
                  const d = `M ${x1} ${y1} C ${x1 + cx} ${y1}, ${x2 - cx} ${y2}, ${x2} ${y2}`;
                  return (
                    <g key={edge.id}>
                      <path d={d} fill="none" stroke={edge.color} strokeWidth="2.4" opacity="0.8" />
                      <circle cx={x2} cy={y2} r="4" fill={edge.color} />
                      {edge.label && (
                        <text
                          x={(x1 + x2) / 2}
                          y={(y1 + y2) / 2 - 6}
                          fill="#fcd34d"
                          fontSize="10"
                          textAnchor="middle"
                        >
                          {edge.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {chapterBoxes.map((b) => (
                <div
                  key={b.ch}
                  data-chapter-box={b.ch}
                  className="absolute rounded-3xl border-2 border-dashed pointer-events-none"
                  style={{ left: b.x, top: b.y, width: b.w, height: b.h, borderColor: b.color + '66', background: b.color + '0d', opacity: chapterFilter && chapterFilter !== b.ch ? 0.25 : 1 }}
                >
                  <span className="absolute left-3 top-1.5 text-[13px] font-bold" style={{ color: b.color }}>
                    {b.ch}
                  </span>
                </div>
              ))}
              {project.plotNodes.map((node) => {
                const style = NODE_STYLE[node.type];
                const isSelected = selected?.id === node.id;
                const speaker = project.characters.find((c) => c.id === node.characterId);

                return (
                  <div
                    key={node.id}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(node.id);
                      dragStateRef.current = {
                        kind: 'node',
                        id: node.id,
                        startMouseX: e.clientX,
                        startMouseY: e.clientY,
                        origX: node.x,
                        origY: node.y,
                      };
                    }}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: NODE_WIDTH,
                      minHeight: NODE_HEIGHT,
                      opacity: chapterFilter && (node.chapter || '') !== chapterFilter ? 0.25 : 1,
                    }}
                    className={`pointer-events-auto absolute rounded-2xl border bg-[#121722]/95 p-3 shadow-xl transition-shadow cursor-pointer ${
                      style.border
                    } ${isSelected ? 'ring-2 ring-white/80' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.badge}`}>
                        {style.icon}
                        {t.nodeTypeNames[node.type]}
                      </span>
                      {speaker && node.type !== 'start' && node.type !== 'narration' && (
                        <CharacterAvatar character={speaker} expression={node.expression} size={24} className="rounded-md" />
                      )}
                    </div>
                    <div className="truncate text-xs font-semibold text-white">{node.title}</div>
                    <div className="mt-1 line-clamp-2 text-[11px] text-slate-400 leading-snug">
                      {node.text}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right Step Inspector + Live Mini Frame Preview */}
      <aside className="col-span-12 lg:col-span-4 p-4 overflow-y-auto space-y-4 bg-[#121722]">
        {selected && (
          <>
            {/* Live frame: exactly what the player will see (scene + characters + styled textbox) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#2ce8f5]">
                <span>{t.liveFramePreview}</span>
                {onPlayFromNode && (
                  <span className="inline-flex items-center gap-2">
                    <button
                      onClick={() => onPlayFromNode(selected.id)}
                      className="inline-flex items-center gap-1 text-[#63c74d] hover:underline cursor-pointer"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      {t.playFromHere}
                    </button>
                    {project.variables.length > 0 && (
                      <button
                        data-var-test=""
                        onClick={() => setVarTestOpen((v) => !v)}
                        title={L('Запустить с этого шага, заранее задав значения переменных (очки, флаги)', 'Play from this step with preset variable values (points, flags)')}
                        className="text-[#feae34] hover:underline cursor-pointer normal-case"
                      >
                        {L('…с переменными', '…with variables')}
                      </button>
                    )}
                  </span>
                )}
              </div>
              {varTestOpen && onPlayFromNode && (
                <div data-var-test-panel="" className="rounded-xl border border-[#feae34]/35 bg-[#feae34]/5 p-2.5 space-y-1.5 text-xs normal-case">
                  <div className="text-[11px] text-slate-300">{L('Значения на старте теста (пусто = как в начале игры):', 'Values at the start of the test (empty = as at game start):')}</div>
                  <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                    {project.variables.map((v) => (
                      <label key={v.id} className="flex items-center gap-2">
                        <span className="flex-1 truncate text-slate-300" title={v.name}>
                          {v.persistent ? '∞ ' : ''}
                          {v.name}
                        </span>
                        {v.type === 'boolean' ? (
                          <select
                            data-var-test-input={v.id}
                            value={varTestValues[v.id] ?? ''}
                            onChange={(e) => setVarTestValues((m) => ({ ...m, [v.id]: e.target.value }))}
                            className="w-24 rounded border border-[#242d3d] bg-[#0b0f17] px-1 py-0.5 text-white"
                          >
                            <option value="">{v.initialValue}</option>
                            <option value="true">true</option>
                            <option value="false">false</option>
                          </select>
                        ) : (
                          <input
                            data-var-test-input={v.id}
                            value={varTestValues[v.id] ?? ''}
                            placeholder={v.initialValue}
                            onChange={(e) => setVarTestValues((m) => ({ ...m, [v.id]: e.target.value }))}
                            className="w-24 rounded border border-[#242d3d] bg-[#0b0f17] px-1.5 py-0.5 text-white"
                          />
                        )}
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      data-var-test-run=""
                      onClick={() => {
                        const vals = Object.fromEntries(Object.entries(varTestValues).filter(([, v]) => v !== ''));
                        setVarTestOpen(false);
                        onPlayFromNode(selected.id, vals);
                      }}
                      className="flex-1 rounded-lg bg-[#63c74d]/20 border border-[#63c74d]/40 px-2 py-1 text-[#9be38a] font-semibold cursor-pointer"
                    >
                      ▶ {L('Запустить с этими значениями', 'Play with these values')}
                    </button>
                    <button onClick={() => setVarTestValues({})} className="rounded-lg border border-[#242d3d] px-2 py-1 text-slate-400 cursor-pointer">
                      {L('Сбросить', 'Reset')}
                    </button>
                  </div>
                </div>
              )}
              <div
                className="relative aspect-video w-full rounded-xl overflow-hidden border border-[#242d3d] bg-slate-950"
                style={{ containerType: 'size' }}
              >
                {previewScene && project.genre === 'topdown-rpg' && (previewScene.tiles || []).length > 0 ? (
                  // RPG: the step plays over the map, so show the map (not the novel backdrop)
                  <div data-preview-map="" className="absolute inset-0 flex items-center justify-center bg-[#0b0f17]">
                    <div
                      className="grid h-full"
                      style={{
                        gridTemplateColumns: `repeat(${previewScene.gridWidth || 14}, 1fr)`,
                        aspectRatio: `${previewScene.gridWidth || 14} / ${previewScene.gridHeight || 9}`,
                      }}
                    >
                      {previewScene.tiles.map((tile, i) => {
                        const x = i % (previewScene.gridWidth || 14);
                        const y = Math.floor(i / (previewScene.gridWidth || 14));
                        const npc = previewScene.npcs.find((n) => n.x === x && n.y === y);
                        const spawn = previewScene.playerSpawn?.x === x && previewScene.playerSpawn?.y === y;
                        return (
                          <div key={i} className="relative">
                            <PixelTileSvg type={tile} />
                            {(npc || spawn) && (
                              <span
                                className={`absolute inset-[18%] rounded-full border-2 ${spawn ? 'border-[#2ce8f5] bg-[#2ce8f5]/40' : 'border-[#feae34] bg-[#feae34]/40'}`}
                                title={npc ? npc.label : L('Старт героя', 'Hero start')}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : previewScene ? (
                  <SceneBackdrop
                    scene={previewScene}
                    characters={project.characters}
                    speaker={previewSpeaker}
                    className="absolute inset-0 h-full w-full"
                  />
                ) : null}
                {previewStageHtml && <VnHtml className="z-[5]" html={previewStageHtml} />}
                {previewDialogueHtml && <VnHtml className="z-10" html={previewDialogueHtml} />}
                {selected.type === 'cutscene' && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 text-sm font-semibold text-pink-200">
                    <Film className="mr-2 h-4 w-4" />
                    {project.cutscenes.find((c) => c.id === selected.cutsceneId)?.title || t.cutscenesTitle}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${NODE_STYLE[selected.type].badge}`}>
                {NODE_STYLE[selected.type].icon}
                {t.nodeTypeNames[selected.type]}
              </span>
              {project.plotNodes.length > 1 && (
                <button
                  onClick={() => deleteNode(selected.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.btnDelete}
                </button>
              )}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">{t.stepTitleLabel}</span>
              <input
                type="text"
                value={selected.title}
                onChange={(e) => updateNode(selected.id, { title: e.target.value })}
                className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-1.5 text-sm text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">
                {L('Глава / группа', 'Chapter / group')} <span className="text-slate-500">{L('(например «День 1» — рамка на графе и фильтр)', '(e.g. "Day 1" — a frame on the graph and a filter)')}</span>
              </span>
              <input
                data-chapter-input=""
                list="plot-chapters"
                value={selected.chapter || ''}
                onChange={(e) => updateNode(selected.id, { chapter: e.target.value || undefined })}
                placeholder={L('без главы', 'no chapter')}
                className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-1.5 text-xs text-white"
              />
              <datalist id="plot-chapters">
                {chapterList.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            {selected.type === 'cutscene' && (
              <label className="block space-y-1 text-xs">
                <span className="flex items-center gap-1.5 text-pink-300 font-medium">
                  <Film className="h-3.5 w-3.5" />
                  {t.cutscenesTitle}
                </span>
                <select
                  value={selected.cutsceneId || ''}
                  onChange={(e) => {
                    const cut = project.cutscenes.find((c) => c.id === e.target.value);
                    const oldCut = project.cutscenes.find((c) => c.id === selected.cutsceneId);
                    // the step keeps following the cutscene name until the author renames it
                    const auto = !selected.title || selected.title === oldCut?.title || selected.title.startsWith(`${t.nodeTypeNames.cutscene}:`) || selected.title === t.nodeTypeNames.cutscene;
                    updateNode(selected.id, { cutsceneId: e.target.value, ...(auto && cut ? { title: cut.title } : {}) });
                  }}
                  className="w-full rounded-xl border border-pink-500/30 bg-[#0b0f17] px-3 py-2 text-xs text-white"
                >
                  <option value="">--</option>
                  {project.cutscenes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.frames.length})
                    </option>
                  ))}
                </select>
                {project.cutscenes.length === 0 && (
                  <button
                    data-subtab="" onClick={() => setViewMode('cutscenes')}
                    className="text-[11px] text-pink-300 underline cursor-pointer"
                  >
                    {L('Катсцен пока нет — создать во вкладке «Катсцены»', 'No cutscenes yet — create one in the Cutscenes tab')}
                  </button>
                )}
              </label>
            )}

            {/* ── 1. FRAME: which scene (from Scenes & maps) this step is shown in ── */}
            {selected.type === 'gameplay' && (
              <GameplayNodeEditor project={project} t={t} node={selected} update={(p) => updateNode(selected.id, p)} onNavigate={onNavigate ? (tab) => onNavigate(tab) : undefined} L={L} />
            )}
            {selected.type === 'minigame' && (
              <WordGameNodeEditor project={project} t={t} node={selected} update={(p) => updateNode(selected.id, p)} onUpdateProject={onUpdateProject} L={L} />
            )}
            {selected.type === 'branch' && (
              <BranchNodeEditor project={project} t={t} node={selected} update={(p) => updateNode(selected.id, p)} stepOptions={project.plotNodes.map((n) => ({ id: n.id, label: stepLabel(n) }))} L={L} />
            )}
            {selected.type === 'input' && (
              <InputNodeEditor project={project} t={t} node={selected} update={(p) => updateNode(selected.id, p)} onUpdateProject={onUpdateProject} L={L} />
            )}
            {selected.type !== 'cutscene' && selected.type !== 'variable' && selected.type !== 'gameplay' && selected.type !== 'branch' && selected.type !== 'minigame' && (
              <div className="rounded-xl border border-[#2ce8f5]/25 bg-[#2ce8f5]/5 p-2.5 space-y-2 text-xs">
                <div className="font-semibold text-[#7ff3fb]">
                  {selected.type === 'scene_change' ? t.moveToSceneLabel : L('Сцена кадра', 'Frame scene')}
                </div>
                {selected.type === 'scene_change' ? (
                  <select
                    value={selected.targetSceneId || ''}
                    onChange={(e) => updateNode(selected.id, { targetSceneId: e.target.value })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                  >
                    {project.scenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={selected.sceneId || ''}
                    onChange={(e) => updateNode(selected.id, { sceneId: e.target.value || undefined })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                  >
                    <option value="">
                      ↳ {L('Как в прошлом шаге', 'Same as previous step')}
                      {inheritedScene ? ` (${inheritedScene.name})` : ''}
                    </option>
                    {project.scenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
                {selected.type !== 'scene_change' && project.genre === 'visual-novel' && (
                  <div data-quick-bg="" className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-slate-400">{L('Быстрый фон:', 'Quick background:')}</span>
                    {BIOMES.map((b) => (
                      <button
                        key={b.key}
                        title={t.biomeNames[b.key]}
                        onClick={() => {
                          const name = t.biomeNames[b.key];
                          const existing = project.scenes.find((sc) => sc.visualMode === 'atmosphere' && sc.atmosphere?.skyTop === b.skyTop && sc.atmosphere?.accentProp === b.accentProp);
                          if (existing) {
                            updateNode(selected.id, { sceneId: existing.id });
                            return;
                          }
                          const base = project.scenes[0];
                          const id = `scene_${Date.now()}`;
                          onUpdateProject((prev) => ({
                            ...prev,
                            scenes: [
                              ...prev.scenes,
                              {
                                ...base,
                                id,
                                name,
                                visualMode: 'atmosphere',
                                paintedDataUrl: undefined,
                                customImageDataUrl: undefined,
                                atmosphere: { ...base.atmosphere, timeOfDay: b.timeOfDay, skyTop: b.skyTop, skyBottom: b.skyBottom, groundColor: b.groundColor, weather: b.weather, accentProp: b.accentProp },
                                npcs: [],
                                triggers: [],
                                placedCharacters: [],
                                placedProps: [],
                                entryNodeId: '',
                              },
                            ],
                            plotNodes: prev.plotNodes.map((n) => (n.id === selected.id ? { ...n, sceneId: id } : n)),
                          }));
                        }}
                        className={`h-5 w-7 rounded-md border cursor-pointer ${previewScene?.atmosphere?.skyTop === b.skyTop && previewScene?.visualMode === 'atmosphere' ? 'border-[#2ce8f5] ring-1 ring-[#2ce8f5]' : 'border-white/20 hover:border-white/60'}`}
                        style={{ background: `linear-gradient(180deg, ${b.skyTop}, ${b.skyBottom} 65%, ${b.groundColor})` }}
                      />
                    ))}
                  </div>
                )}
                <div className="text-[11px] text-slate-400">
                  {(previewScene?.placedCharacters || []).length > 0
                    ? `${L('В кадре', 'In frame')}: ${(previewScene?.placedCharacters || [])
                        .map((pc) => project.characters.find((c) => c.id === pc.characterId)?.name)
                        .filter(Boolean)
                        .join(', ')}`
                    : L(
                        'В этой сцене персонажей нет — говорящий появится поверх фона.',
                        'No characters placed in this scene — the speaker appears over the background.',
                      )}
                  {onNavigate && (
                    <button
                      onClick={() => onNavigate('scenes')}
                      className="ml-1.5 text-[#2ce8f5] underline cursor-pointer"
                    >
                      {L('Изменить сцену', 'Edit scene')}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ── 2. WHO SPEAKS + EMOTION ── */}
            {(selected.type === 'dialogue' || selected.type === 'choice' || selected.type === 'input') && (
              <div className="space-y-2 text-xs">
                <span className="text-slate-300">{t.speakingHeroLabel}</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => updateNode(selected.id, { characterId: undefined })}
                    className={`rounded-lg border px-2.5 py-1.5 cursor-pointer ${
                      !selected.characterId
                        ? 'border-[#2ce8f5] bg-[#2ce8f5]/15 text-white'
                        : 'border-[#242d3d] bg-[#0b0f17] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    🗨 {t.narratorName}
                  </button>
                  {project.characters.map((c) => {
                    const inFrame = placedIds.has(c.id);
                    const on = selected.characterId === c.id;
                    return (
                      <button
                        key={c.id}
                        onClick={() => updateNode(selected.id, { characterId: c.id })}
                        className={`inline-flex items-center gap-1.5 rounded-lg border pl-1 pr-2.5 py-1 cursor-pointer ${
                          on
                            ? 'border-[#2ce8f5] bg-[#2ce8f5]/15 text-white'
                            : 'border-[#242d3d] bg-[#0b0f17] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <CharacterAvatar character={c} size={24} />
                        <span style={{ color: on ? c.themeColor : undefined }}>{c.name}</span>
                        {inFrame && (
                          <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-bold uppercase text-emerald-300">
                            {L('в кадре', 'in frame')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {selected.characterId && project.characters.find((c) => c.id === selected.characterId)?.spritePoses?.length ? (
                  <SpriteLayerPicker
                    character={project.characters.find((c) => c.id === selected.characterId)!}
                    pose={selected.pose}
                    face={selected.face}
                    onChange={(p) => updateNode(selected.id, p)}
                  />
                ) : selected.characterId && (
                  <div className="flex flex-wrap gap-1">
                    {(['neutral', 'happy', 'sad', 'angry', 'surprised'] as CharacterExpression[]).map((exp) => (
                      <button
                        key={exp}
                        onClick={() => updateNode(selected.id, { expression: exp })}
                        className={`rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
                          (selected.expression || 'neutral') === exp
                            ? 'border-[#feae34] bg-[#feae34]/15 text-[#fee761]'
                            : 'border-[#242d3d] bg-[#0b0f17] text-slate-400 hover:text-white'
                        }`}
                      >
                        {t.expressionNames[exp]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(selected.type === 'dialogue' || selected.type === 'choice') && selected.characterId && (
              <label className="block space-y-1 text-xs">
                <span className="text-[11px] text-slate-400">
                  {L('Имя в табличке на этой реплике', 'Name shown on this line')}{' '}
                  <span className="text-slate-500">{L('(необязательно: например «???», пока герой не представился)', '(optional: e.g. "???" before the character is introduced)')}</span>
                </span>
                <input
                  data-display-name=""
                  value={selected.displayName || ''}
                  placeholder={project.characters.find((c) => c.id === selected.characterId)?.name || ''}
                  onChange={(e) => updateNode(selected.id, { displayName: e.target.value || undefined })}
                  className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-white"
                />
              </label>
            )}

            {selected.type === 'ending' && (
              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">{t.endingTitleLabel}</span>
                <input
                  type="text"
                  value={selected.endingTitle || ''}
                  onChange={(e) => updateNode(selected.id, { endingTitle: e.target.value })}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-sm text-white"
                />
              </label>
            )}

            {selected.type !== 'cutscene' && selected.type !== 'variable' && selected.type !== 'scene_change' && selected.type !== 'gameplay' && selected.type !== 'branch' && (
              <div className="space-y-1 text-xs">
                <span className="text-slate-300">
                  {selected.type === 'choice' ? t.choicePromptLabel : selected.type === 'input' ? L('Вопрос игроку', 'Prompt') : t.dialogueTextLabel}
                </span>
                <textarea
                  ref={textRef}
                  rows={3}
                  placeholder={selected.type === 'choice' ? L('Например: «Что ответишь?»', 'e.g. "What will you say?"') : L('Напишите, что происходит или что говорит персонаж…', 'Write what happens or what the character says…')}
                  value={selected.text}
                  onChange={(e) => updateNode(selected.id, { text: e.target.value })}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white leading-relaxed"
                />
                <TextTokenBar project={project} L={L} onInsert={(tok) => updateNode(selected.id, { text: insertAtCaret(textRef.current, selected.text || '', tok) })} />
                {selected.type !== 'choice' && selected.type !== 'input' && (
                  <div data-text-tags="" className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-slate-500" title={L('Теги управляют печатью текста. Выделите слова и нажмите тег — он обернёт выделенное.', 'Tags control how the text is typed. Select words and press a tag to wrap them.')}>
                      {L('Теги текста:', 'Text tags:')}
                    </span>
                    {(
                      [
                        ['{w}', '', L('пауза 0,5 с (можно {w=2})', 'pause 0.5 s (or {w=2})'), L('пауза', 'pause')],
                        ['{speed=0.3}', '{/speed}', L('медленнее (0.3) или быстрее (3)', 'slower (0.3) or faster (3)'), L('скорость', 'speed')],
                        ['{color=#e11d48}', '{/color}', L('цвет слова', 'word colour'), L('цвет', 'colour')],
                        ['{b}', '{/b}', L('жирный', 'bold'), 'B'],
                        ['{i}', '{/i}', L('курсив', 'italic'), 'I'],
                        ['{size=1.5}', '{/size}', L('крупнее / мельче', 'bigger / smaller'), L('размер', 'size')],
                        ['{shake}', '{/shake}', L('дрожащие буквы', 'trembling letters'), L('дрожь', 'shake')],
                        ['{nw}', '', L('сразу дальше, не дожидаясь клика (в конце реплики)', 'go on without a click (at the end of a line)'), L('без клика', 'no click')],
                      ] as const
                    ).map(([open, close, tip, label]) => (
                      <button
                        key={open}
                        data-tag={open}
                        title={`${open}${close ? '…' + close : ''} — ${tip}`}
                        onClick={() => {
                          const el = textRef.current;
                          const txt = selected.text || '';
                          const a = el ? el.selectionStart ?? txt.length : txt.length;
                          const b = el ? el.selectionEnd ?? txt.length : txt.length;
                          updateNode(selected.id, { text: close ? txt.slice(0, a) + open + txt.slice(a, b) + close + txt.slice(b) : open === '{nw}' ? txt.replace(/\{nw\}/g, '') + '{nw}' : txt.slice(0, a) + open + txt.slice(a) });
                        }}
                        className="rounded border border-[#242d3d] bg-[#161c2a] px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-[#feae34] hover:text-white cursor-pointer"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selected.type !== 'branch' && (<>
            {(selected.type === 'narration' || selected.type === 'start') && (
              <label className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs cursor-pointer select-none">
                <input data-splash="" type="checkbox" checked={Boolean(selected.splash)} onChange={(e) => updateNode(selected.id, { splash: e.target.checked || undefined })} />
                <span className="text-slate-200">{L('Экран главы: крупный текст на тёмном экране (например «День 2»)', 'Chapter card: big text on a dark screen (e.g. "Day 2")')}</span>
              </label>
            )}

            {/* ── 3. SOUND: music, sound effect, voice-over ── */}
            <div className="rounded-xl border border-[#63c74d]/25 bg-[#63c74d]/5 p-2.5 space-y-2 text-xs">
              <div className="font-semibold text-[#9be38a]">{L('Звук шага', 'Step audio')}</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">{t.changeMusicHere}</span>
                  <select
                    value={selected.musicTrackId || ''}
                    onChange={(e) => updateNode(selected.id, { musicTrackId: e.target.value || undefined })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                  >
                    <option value="">{t.keepCurrentMusic}</option>
                    {project.musicTracks.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">{t.sfxLabel}</span>
                  <select
                    value={selected.sfxType || 'none'}
                    onChange={(e) => updateNode(selected.id, { sfxType: e.target.value as SfxType })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                  >
                    <option value="none">—</option>
                    <option value="chime">{L('Перезвон', 'Chime')}</option>
                    <option value="sparkle">{L('Искры', 'Sparkle')}</option>
                    <option value="alert">{L('Тревога', 'Alert')}</option>
                    <option value="door">{L('Дверь', 'Door')}</option>
                  </select>
                </label>
              </div>
              {selected.type !== 'cutscene' && selected.type !== 'variable' && (
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400">{L('Озвучка реплики', 'Voice-over')}</span>
                  {selected.voiceDataUrl ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          voicePreviewRef.current?.pause();
                          const a = new Audio(selected.voiceDataUrl);
                          voicePreviewRef.current = a;
                          void a.play().catch(() => {});
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#63c74d]/40 bg-[#63c74d]/15 px-2 py-1 text-[#b6f0a8] cursor-pointer"
                      >
                        <Play className="h-3 w-3 fill-current" />
                      </button>
                      <span className="flex-1 truncate text-slate-300">{selected.voiceName || 'voice'}</span>
                      <button
                        onClick={() => updateNode(selected.id, { voiceDataUrl: undefined, voiceName: undefined })}
                        className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={async () => {
                        const res = await pickAudioAsset();
                        if (res.ok && res.dataUrl) {
                          updateNode(selected.id, { voiceDataUrl: res.dataUrl, voiceName: res.fileName || 'voice' });
                        }
                      }}
                      className="w-full rounded-lg border border-dashed border-[#63c74d]/40 px-2 py-1.5 text-[#9be38a] hover:bg-[#63c74d]/10 cursor-pointer"
                    >
                      + {L('Загрузить голос (mp3/ogg/wav)', 'Upload voice (mp3/ogg/wav)')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* ── Extra staging options ── */}
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17]">
              <button
                onClick={() => setShowSceneAudio((s) => !s)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <span>
                  {L('Постановка: место, появление, крупный план, уход, эффект', 'Staging: place, entrance, close-up, exit, effect')}
                  {(selected.enterAnim && selected.enterAnim !== 'fade') || selected.closeUp || (selected.leave || []).length || (selected.stageEffect && selected.stageEffect !== 'none') ? <span className="ml-1.5 text-[#feae34]">●</span> : null}
                </span>
                {showSceneAudio ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
              {showSceneAudio && (
                <div data-staging="" className="px-3 pb-3 border-t border-[#242d3d] pt-2.5 text-xs grid grid-cols-2 gap-2">
                  <div className="col-span-2 space-y-1">
                    <span className="text-[11px] text-slate-400">{t.speakerPositionLabel}</span>
                    <div className="grid grid-cols-5 gap-1">
                      {(['farleft', 'left', 'center', 'right', 'farright'] as SpeakerPosition[]).map((pos) => (
                        <button
                          key={pos}
                          data-pos={pos}
                          onClick={() => updateNode(selected.id, { speakerPosition: pos })}
                          className={`rounded-md border px-1 py-1 text-[10px] cursor-pointer ${(selected.speakerPosition || 'center') === pos ? 'border-[#feae34] bg-[#feae34]/15 text-[#fee761]' : 'border-[#242d3d] bg-[#161c2a] text-slate-400 hover:text-white'}`}
                        >
                          {{ farleft: L('Край слева', 'Far left'), left: L('Слева', 'Left'), center: L('Центр', 'Center'), right: L('Справа', 'Right'), farright: L('Край справа', 'Far right') }[pos]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">{L('Появление / движение', 'Entrance / motion')}</span>
                    <select
                      data-enter-anim=""
                      value={selected.enterAnim || 'fade'}
                      onChange={(e) => updateNode(selected.id, { enterAnim: e.target.value === 'fade' ? undefined : (e.target.value as EnterAnim) })}
                      className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1.5 text-white"
                    >
                      <option value="fade">{L('Плавно проявиться', 'Fade in')}</option>
                      <option value="hop">{L('Подпрыгнуть', 'Hop')}</option>
                      <option value="slide-left">{L('Войти слева', 'Walk in from the left')}</option>
                      <option value="slide-right">{L('Войти справа', 'Walk in from the right')}</option>
                      <option value="none">{L('Сразу, без анимации', 'Instantly')}</option>
                    </select>
                  </label>
                  <label className="flex items-end gap-1.5 pb-1.5 cursor-pointer select-none">
                    <input data-close-up="" type="checkbox" checked={Boolean(selected.closeUp)} onChange={(e) => updateNode(selected.id, { closeUp: e.target.checked || undefined })} />
                    <span className="text-[11px] text-slate-300">{L('Крупный план (близко к камере)', 'Close-up (near the camera)')}</span>
                  </label>
                  <div className="col-span-2 space-y-1">
                    <span className="text-[11px] text-slate-400">{L('Убрать со сцены перед этой репликой', 'Remove from stage before this line')}</span>
                    <div className="flex flex-wrap gap-1">
                      {[{ id: '*', name: L('Всех', 'Everyone') }, ...project.characters.filter((c) => c.id !== selected.characterId).map((c) => ({ id: c.id, name: c.name }))].map((o) => {
                        const on = (selected.leave || []).includes(o.id);
                        return (
                          <button
                            key={o.id}
                            data-leave={o.id}
                            onClick={() => {
                              const cur = selected.leave || [];
                              const next = on ? cur.filter((x) => x !== o.id) : o.id === '*' ? ['*'] : [...cur.filter((x) => x !== '*'), o.id];
                              updateNode(selected.id, { leave: next.length ? next : undefined });
                            }}
                            className={`rounded-md border px-2 py-0.5 text-[10px] cursor-pointer ${on ? 'border-rose-400 bg-rose-500/15 text-rose-200' : 'border-[#242d3d] bg-[#161c2a] text-slate-400 hover:text-white'}`}
                          >
                            {o.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">{t.stageEffectLabel}</span>
                    <select
                      value={selected.stageEffect || 'none'}
                      onChange={(e) => updateNode(selected.id, { stageEffect: e.target.value as StageEffect })}
                      className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1.5 text-white"
                    >
                      <option value="none">—</option>
                      <option value="fade">{L('Появление из темноты', 'Fade in from black')}</option>
                      <option value="darken">{L('Затемнить на эту реплику', 'Darken during this line')}</option>
                      <option value="flash">{L('Вспышка', 'Flash')}</option>
                      <option value="shake">{L('Тряска', 'Shake')}</option>
                      <option value="glitch">{L('Сбой картинки (глитч)', 'Picture glitch')}</option>
                      <option value="noise">{L('Помехи на эту реплику', 'Static noise during this line')}</option>
                      <option value="invert">{L('Инверсия цветов на эту реплику', 'Inverted colours during this line')}</option>
                      <option value="silence">{L('Тишина: выключить музыку', 'Silence: stop the music')}</option>
                      <option value="crash">{L('Ложный вылет игры (окно ошибки)', 'Fake game crash (error window)')}</option>
                    </select>
                  </label>
                </div>
              )}
            </div>


            {selected.type === 'variable' && (
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-3 space-y-2 text-xs">
                <div className="font-semibold text-cyan-200">{t.modifyFlagLabel}</div>
                <UnifiedVarSelect
                  project={project}
                  t={t}
                  value={selected.variableId || ''}
                  onChange={(vid) => {
                    const def = findUnifiedVar(project, vid);
                    updateNode(selected.id, {
                      variableId: vid,
                      variableOp: def?.type === 'number' ? 'add' : 'set',
                      variableValue: def?.type === 'number' ? '1' : def?.type === 'boolean' ? 'true' : '',
                    });
                  }}
                />
                {(() => {
                  const vDef = findUnifiedVar(project, selected.variableId);
                  return (
                    <div className="grid grid-cols-2 gap-2">
                      <VariableOpSelect
                        t={t}
                        value={selected.variableOp || 'set'}
                        varType={vDef?.type || 'text'}
                        onChange={(op) => updateNode(selected.id, { variableOp: op as VariableOp })}
                        className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                      />
                      {vDef?.type === 'boolean' ? (
                        <select
                          value={selected.variableValue === 'false' ? 'false' : 'true'}
                          onChange={(e) => updateNode(selected.id, { variableValue: e.target.value })}
                          className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white"
                        >
                          <option value="true">{t.boolTrueLabel}</option>
                          <option value="false">{t.boolFalseLabel}</option>
                        </select>
                      ) : (
                        <input
                          type={vDef?.type === 'number' ? 'number' : 'text'}
                          value={selected.variableValue || ''}
                          onChange={(e) => updateNode(selected.id, { variableValue: e.target.value })}
                          className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-white"
                        />
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            </>)}

            {/* Inline Stat / Variable Effects for any non-variable node */}
            {selected.type !== 'variable' && (
              <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#63c74d]">
                    {t.onEnterEffectsTitle}
                  </span>
                  <button
                    onClick={() => {
                      const fallbackVar = project.variables[0]?.id || (project.characters[0] ? `stat:${project.characters[0].id}:hp` : '');
                      const newEff: VariableEffect = {
                        id: `eff_${Date.now()}`,
                        varId: fallbackVar,
                        op: 'add',
                        value: '1',
                      };
                      updateNode(selected.id, {
                        onEnterEffects: [...(selected.onEnterEffects || []), newEff],
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded bg-[#63c74d]/20 px-2 py-0.5 text-[10px] font-semibold text-[#63c74d] hover:bg-[#63c74d]/30 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    {t.addEffectBtn}
                  </button>
                </div>

                {(selected.onEnterEffects || []).map((eff) => {
                  const eDef = findUnifiedVar(project, eff.varId);
                  return (
                    <div key={eff.id} className="space-y-1.5 rounded-lg border border-[#242d3d] bg-[#121722] p-2">
                      <div className="flex items-center gap-1.5">
                        <UnifiedVarSelect
                          project={project}
                          t={t}
                          value={eff.varId}
                          onChange={(vid) => {
                            const nd = findUnifiedVar(project, vid);
                            updateNode(selected.id, {
                              onEnterEffects: (selected.onEnterEffects || []).map((item) =>
                                item.id === eff.id
                                  ? {
                                      ...item,
                                      varId: vid,
                                      op: nd?.type === 'number' ? 'add' : 'set',
                                      value: nd?.type === 'number' ? '1' : 'true',
                                    }
                                  : item,
                              ),
                            });
                          }}
                          className="flex-1 min-w-0 rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-white"
                        />
                        <button
                          onClick={() =>
                            updateNode(selected.id, {
                              onEnterEffects: (selected.onEnterEffects || []).filter(
                                (item) => item.id !== eff.id,
                              ),
                            })
                          }
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <VariableOpSelect
                          t={t}
                          value={eff.op}
                          varType={eDef?.type || 'text'}
                          onChange={(op) =>
                            updateNode(selected.id, {
                              onEnterEffects: (selected.onEnterEffects || []).map((item) =>
                                item.id === eff.id ? { ...item, op } : item,
                              ),
                            })
                          }
                          className="rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-white"
                        />
                        {eDef?.type === 'boolean' ? (
                          <select
                            value={eff.value === 'false' ? 'false' : 'true'}
                            onChange={(e) =>
                              updateNode(selected.id, {
                                onEnterEffects: (selected.onEnterEffects || []).map((item) =>
                                  item.id === eff.id ? { ...item, value: e.target.value } : item,
                                ),
                              })
                            }
                            className="rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-white"
                          >
                            <option value="true">{t.boolTrueLabel}</option>
                            <option value="false">{t.boolFalseLabel}</option>
                          </select>
                        ) : (
                          <input
                            type={eDef?.type === 'number' ? 'number' : 'text'}
                            value={eff.value}
                            onChange={(e) =>
                              updateNode(selected.id, {
                                onEnterEffects: (selected.onEnterEffects || []).map((item) =>
                                  item.id === eff.id ? { ...item, value: e.target.value } : item,
                                ),
                              })
                            }
                            className="rounded border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-white"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Compact Choices with Collapsible Condition / Effect */}
            {selected.type === 'choice' ? (
              <div className="space-y-2 pt-2 border-t border-[#242d3d]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-300">
                    {t.playerChoicesLabel}
                  </span>
                  <button
                    onClick={addChoiceOption}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/30 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    {t.btnAdd}
                  </button>
                </div>

                {(selected.choices || []).map((choice, idx) => {
                  const expanded = Boolean(expandedChoiceIds[choice.id]);
                  const condVar = findUnifiedVar(project, choice.conditionVarId);
                  const effVar = findUnifiedVar(project, choice.effectVarId);

                  return (
                    <div
                      key={choice.id}
                      className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                        <input
                          type="text"
                          placeholder={L(`Вариант ответа ${idx + 1}`, `Answer ${idx + 1}`)}
                          value={choice.text}
                          onChange={(e) =>
                            updateNode(selected.id, {
                              choices: (selected.choices || []).map((c) =>
                                c.id === choice.id ? { ...c, text: e.target.value } : c,
                              ),
                            })
                          }
                          className="flex-1 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white"
                        />
                        <button
                          onClick={() =>
                            updateNode(selected.id, {
                              choices: (selected.choices || []).filter((c) => c.id !== choice.id),
                            })
                          }
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <select
                          value={choice.targetNodeId}
                          onChange={(e) =>
                            updateNode(selected.id, {
                              choices: (selected.choices || []).map((c) =>
                                c.id === choice.id ? { ...c, targetNodeId: e.target.value } : c,
                              ),
                            })
                          }
                          className="flex-1 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-slate-200"
                        >
                          <option value="">-- {t.nextStepLabel} --</option>
                          {project.plotNodes
                            .filter((n) => n.id !== selected.id)
                            .map((n) => (
                              <option key={n.id} value={n.id}>
                                {stepLabel(n)}
                              </option>
                            ))}
                        </select>
                        <button
                          onClick={() =>
                            setExpandedChoiceIds((prev) => ({
                              ...prev,
                              [choice.id]: !expanded,
                            }))
                          }
                          className={`rounded-lg border px-2 py-1 text-[10px] cursor-pointer shrink-0 ${
                            choice.conditionVarId || choice.effectVarId
                              ? 'border-[#2ce8f5]/50 bg-[#2ce8f5]/15 text-[#2ce8f5]'
                              : 'border-[#242d3d] bg-[#161c2a] text-slate-400'
                          }`}
                        >
                          {t.condEffectToggle}
                        </button>
                      </div>

                      <label className="flex items-center gap-1.5 text-[10px] text-slate-400 cursor-pointer select-none" title={L('Удобно для меню, которое повторяется: «Кому показать стихотворение?» — пока не выбраны все', 'Handy for a menu that repeats ("Who should I show my poem to?") until everything is picked')}>
                        <input
                          data-choice-once=""
                          type="checkbox"
                          checked={Boolean(choice.once)}
                          onChange={(e) =>
                            updateNode(selected.id, {
                              choices: (selected.choices || []).map((c) => (c.id === choice.id ? { ...c, once: e.target.checked || undefined } : c)),
                            })
                          }
                        />
                        {L('Скрыть после выбора (вариант можно выбрать один раз)', 'Hide after it is picked (one-time option)')}
                      </label>

                      {expanded && (
                        <div className="space-y-2 pt-2 border-t border-[#242d3d] text-[11px]">
                          {/* Condition (Variables OR Character Stats with full comparison ops) */}
                          <div className="grid grid-cols-3 gap-1.5">
                            <UnifiedVarSelect
                              project={project}
                              t={t}
                              value={choice.conditionVarId || ''}
                              emptyLabel={t.noCondition}
                              onChange={(vidRaw) => {
                                const vid = vidRaw || undefined;
                                const vObj = findUnifiedVar(project, vid);
                                updateNode(selected.id, {
                                  choices: (selected.choices || []).map((c) =>
                                    c.id === choice.id
                                      ? {
                                          ...c,
                                          conditionVarId: vid,
                                          conditionOp: vObj?.type === 'number' ? 'gte' : 'eq',
                                          conditionValue: vObj?.type === 'number' ? '1' : 'true',
                                        }
                                      : c,
                                  ),
                                });
                              }}
                              className="col-span-3 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-slate-300"
                            />

                            {condVar && (
                              <>
                                <ConditionOpSelect
                                  t={t}
                                  value={choice.conditionOp || 'eq'}
                                  isBoolean={condVar.type === 'boolean'}
                                  onChange={(op) =>
                                    updateNode(selected.id, {
                                      choices: (selected.choices || []).map((c) =>
                                        c.id === choice.id ? { ...c, conditionOp: op } : c,
                                      ),
                                    })
                                  }
                                />
                                {condVar.type === 'boolean' ? (
                                  <select
                                    value={choice.conditionValue === 'false' ? 'false' : 'true'}
                                    onChange={(e) =>
                                      updateNode(selected.id, {
                                        choices: (selected.choices || []).map((c) =>
                                          c.id === choice.id
                                            ? { ...c, conditionValue: e.target.value }
                                            : c,
                                        ),
                                      })
                                    }
                                    className="col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white"
                                  >
                                    <option value="true">{t.boolTrueLabel}</option>
                                    <option value="false">{t.boolFalseLabel}</option>
                                  </select>
                                ) : (
                                  <input
                                    type={condVar.type === 'number' ? 'number' : 'text'}
                                    value={choice.conditionValue || ''}
                                    onChange={(e) =>
                                      updateNode(selected.id, {
                                        choices: (selected.choices || []).map((c) =>
                                          c.id === choice.id
                                            ? { ...c, conditionValue: e.target.value }
                                            : c,
                                        ),
                                      })
                                    }
                                    className="col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white"
                                  />
                                )}
                              </>
                            )}
                          </div>

                          {/* Effect on Variables OR Character Stats */}
                          <div className="grid grid-cols-3 gap-1.5">
                            <UnifiedVarSelect
                              project={project}
                              t={t}
                              value={choice.effectVarId || ''}
                              emptyLabel={`+ ${t.choiceEffectLabel}`}
                              onChange={(vidRaw) => {
                                const vid = vidRaw || undefined;
                                const vObj = findUnifiedVar(project, vid);
                                updateNode(selected.id, {
                                  choices: (selected.choices || []).map((c) =>
                                    c.id === choice.id
                                      ? {
                                          ...c,
                                          effectVarId: vid,
                                          effectOp: vObj?.type === 'number' ? 'add' : 'set',
                                          effectValue: vObj?.type === 'number' ? '1' : 'true',
                                        }
                                      : c,
                                  ),
                                });
                              }}
                              className="col-span-3 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[#63c74d]"
                            />

                            {effVar && (
                              <>
                                <VariableOpSelect
                                  t={t}
                                  value={choice.effectOp || 'set'}
                                  varType={effVar.type}
                                  onChange={(op) =>
                                    updateNode(selected.id, {
                                      choices: (selected.choices || []).map((c) =>
                                        c.id === choice.id ? { ...c, effectOp: op } : c,
                                      ),
                                    })
                                  }
                                />
                                {effVar.type === 'boolean' ? (
                                  <select
                                    value={choice.effectValue === 'false' ? 'false' : 'true'}
                                    onChange={(e) =>
                                      updateNode(selected.id, {
                                        choices: (selected.choices || []).map((c) =>
                                          c.id === choice.id
                                            ? { ...c, effectValue: e.target.value }
                                            : c,
                                        ),
                                      })
                                    }
                                    className="col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white"
                                  >
                                    <option value="true">{t.boolTrueLabel}</option>
                                    <option value="false">{t.boolFalseLabel}</option>
                                  </select>
                                ) : (
                                  <input
                                    type={effVar.type === 'number' ? 'number' : 'text'}
                                    value={choice.effectValue || '1'}
                                    onChange={(e) =>
                                      updateNode(selected.id, {
                                        choices: (selected.choices || []).map((c) =>
                                          c.id === choice.id
                                            ? { ...c, effectValue: e.target.value }
                                            : c,
                                        ),
                                      })
                                    }
                                    className="col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white"
                                  />
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              selected.type !== 'ending' && selected.type !== 'branch' && (
                <div className="space-y-2.5 pt-2 border-t border-[#242d3d]">
                  <label className="block space-y-1 text-xs">
                    <span className="text-slate-300">{t.nextStepLabel}</span>
                    <select
                      value={selected.nextNodeId || ''}
                      onChange={(e) =>
                        updateNode(selected.id, { nextNodeId: e.target.value || undefined })
                      }
                      className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white"
                    >
                      <option value="">--</option>
                      {project.plotNodes
                        .filter((n) => n.id !== selected.id)
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {stepLabel(n)}
                          </option>
                        ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => addNode('dialogue', selected.id)}
                      className="rounded-lg border border-violet-500/30 bg-violet-500/15 px-2.5 py-2 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                    >
                      {t.addDialogue}
                    </button>
                    <button
                      onClick={() => addNode('cutscene', selected.id)}
                      className="rounded-lg border border-pink-500/30 bg-pink-500/15 px-2.5 py-2 text-[11px] font-medium text-pink-200 hover:bg-pink-500/25 cursor-pointer"
                    >
                      {t.addCutsceneStep}
                    </button>
                  </div>
                </div>
              )
            )}
          </>
        )}
      </aside>
    </div>
  );
};
