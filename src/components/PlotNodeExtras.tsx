import { getUiLang as __uiLang } from '../i18n/extra';
import React, { useEffect, useRef } from 'react';
import type { GameplayGoal, GameplayObjective, GameProject, PlotNode, StoryVariable } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { ConditionOpSelect, UnifiedVarSelect } from './UnifiedVarSelect';
import { listUnifiedVariables } from '../utils/variableEngine';
import { logicItemList } from '../logic/project';
import { tl } from '../i18n/extra';

type Lfn = (ru: string, en: string) => string;
const inputCls = 'w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-xs text-white';

const BLOCKING = new Set(['wall', 'water', 'tree', 'house', 'rock', 'cliff', 'lava', 'pillar', 'fence']);
/** A walkable cell a few steps away from the spawn – a sensible "reach" target. */
export function defaultReachTarget(sc: GameProject['scenes'][number]): { x: number; y: number } {
  const W = sc.gridWidth || 1;
  const H = sc.gridHeight || 1;
  const sx = sc.playerSpawn?.x ?? 0;
  const sy = sc.playerSpawn?.y ?? 0;
  const ideal = Math.max(3, Math.min(8, Math.floor((W + H) / 4)));
  let best = { x: Math.min(W - 1, sx + 3), y: sy };
  let bestScore = Infinity;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const blocked = typeof sc.collisions?.[i] === 'boolean' ? sc.collisions[i] : BLOCKING.has(String(sc.tiles?.[i]));
      if (blocked || (sc.mapDimension === '3d' && (sc.tileElevations?.[i] ?? 0) >= 2)) continue;
      if ((sc.npcs || []).some((n) => n.x === x && n.y === y) || (sc.triggers || []).some((t) => t.x === x && t.y === y)) continue;
      const d = Math.abs(x - sx) + Math.abs(y - sy);
      if (d < 3) continue;
      const score = Math.abs(d - ideal) + (y === sy ? 0 : 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  return best;
}

export function sceneKindLabel(s: { mapDimension?: '2d' | '3d' }, L: Lfn) {
  return s.mapDimension === '3d' ? '2.5D / 3D' : L('2D карта', '2D map');
}

export const OBJECTIVES: { id: GameplayObjective; ru: string; en: string }[] = [
  { id: 'reach', ru: '📍 Дойти до точки', en: '📍 Reach a spot' },
  { id: 'trigger', ru: '⚡ Активировать триггер', en: '⚡ Activate a trigger' },
  { id: 'talk', ru: '💬 Поговорить с персонажем', en: '💬 Talk to a character' },
  { id: 'defeat', ru: '⚔ Победить врагов', en: '⚔ Defeat enemies' },
  { id: 'collect', ru: '🎒 Найти / собрать предмет', en: '🎒 Find / collect an item' },
  { id: 'var', ru: '🔣 Выполнить условие (переменная)', en: '🔣 Meet a condition (variable)' },
  { id: 'explore', ru: '🧭 Свободное исследование', en: '🧭 Free exploration' },
];

/** Short summary for the storyboard card. */
export function gameplaySummary(node: PlotNode, project: GameProject, L: Lfn): string {
  const g = node.gameplay;
  if (!g) return L('Сцена не выбрана', 'No scene selected');
  const sc = project.scenes.find((s) => s.id === g.sceneId);
  const ob = OBJECTIVES.find((o) => o.id === g.objective);
  return `${sc ? `${sc.name} (${sceneKindLabel(sc, L)})` : '?'} · ${ob ? L(ob.ru, ob.en) : ''}${g.hint ? ` — «${g.hint}»` : ''}${g.timeLimitSec ? ` · ⏱ ${g.timeLimitSec}s` : ''}`;
}

export function defaultGoalHint(g: GameplayGoal, project: GameProject, L: Lfn): string {
  const sc = project.scenes.find((s) => s.id === g.sceneId);
  switch (g.objective) {
    case 'reach':
      return L('Доберитесь до отмеченного места', 'Reach the marked spot');
    case 'trigger': {
      const tr = sc?.triggers?.find((x) => x.id === g.triggerId);
      return L(`Найдите: ${tr?.label || 'цель'}`, `Find: ${tr?.label || 'the target'}`);
    }
    case 'talk': {
      const c = project.characters.find((x) => x.id === g.characterId);
      return L(`Поговорите с ${c ? '{' + c.name + '}' : 'жителем'}`, `Talk to ${c ? '{' + c.name + '}' : 'someone'}`);
    }
    case 'defeat':
      return L(`Победите врагов: ${g.count || 1}`, `Defeat enemies: ${g.count || 1}`);
    case 'collect': {
      const it = logicItemList(project, __uiLang()).find((i) => i.id === g.itemId);
      return L(`Найдите ${it ? it.icon + ' ' + it.name : 'предмет'}${(g.count || 1) > 1 ? ' ×' + g.count : ''}`, `Find ${it ? it.icon + ' ' + it.name : 'the item'}`);
    }
    case 'explore':
      return L('Исследуйте локацию', 'Explore the area');
    default:
      return L('Выполните задание', 'Complete the task');
  }
}

/** Clickable chips that insert {tokens} into a text field. */
export const TextTokenBar: React.FC<{ project: GameProject; onInsert: (token: string) => void; L: Lfn }> = ({ project, onInsert, L }) => {
  const vars = listUnifiedVariables(project).filter((v) => v.source === 'variable');
  const chip = (token: string, label: string, cls: string, title?: string) => (
    <button key={token + label} type="button" title={title || token} onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(token)} className={`rounded-md border px-1.5 py-0.5 text-[10px] cursor-pointer hover:brightness-125 ${cls}`}>
      {label}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="text-[10px] text-slate-500">{L('Вставить:', 'Insert:')}</span>
      {chip(L('{Игрок}', '{Player}'), L('👤 Имя игрока', '👤 Player name'), 'border-[#2ce8f5]/40 text-[#7ff3fb]', L('Имя главного героя (меняется шагом «Ввод текста»)', 'Main hero name'))}
      {project.characters.map((c) => chip(`{${c.name}}`, `🧑 ${c.name}`, 'border-violet-500/40 text-violet-200'))}
      {vars.map((v) => chip(`{${v.name}}`, `🔣 ${v.name}`, 'border-amber-500/40 text-amber-200', L('Значение переменной', 'Variable value')))}
    </div>
  );
};

/** Inserts text at the caret of a textarea/input, returning the new value. */
export function insertAtCaret(el: HTMLTextAreaElement | HTMLInputElement | null, value: string, token: string): string {
  if (!el) return value + token;
  const a = el.selectionStart ?? value.length;
  const b = el.selectionEnd ?? value.length;
  const next = value.slice(0, a) + token + value.slice(b);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(a + token.length, a + token.length);
  });
  return next;
}

// ─────────────────────────────── Text input step ───────────────────────────────
export const InputNodeEditor: React.FC<{ project: GameProject; t: TranslationStrings; node: PlotNode; update: (p: Partial<PlotNode>) => void; onUpdateProject: (u: (p: GameProject) => GameProject) => void; L: Lfn }> = ({ project, t, node, update, onUpdateProject, L }) => {
  const player = project.characters.find((c) => c.isPlayer) || project.characters.find((c) => c.id === 'char_hero');
  const createNameVar = () => {
    const v: StoryVariable = { id: `var_${Date.now()}`, name: L('Имя игрока', 'Player name'), type: 'text', initialValue: player?.name || '', description: L('Вводится игроком', 'Typed by the player') };
    onUpdateProject((p) => ({ ...p, variables: [...p.variables, v] }));
    update({ inputVarId: v.id });
  };
  return (
    <div className="rounded-xl border border-teal-500/30 bg-teal-500/5 p-2.5 space-y-2 text-xs">
      <div className="font-semibold text-teal-200">⌨ {L('Поле ввода для игрока', 'Player text input')}</div>
      <p className="text-[11px] text-slate-400">
        {L('Текст шага — это вопрос (например «Как тебя зовут?»). Поле и кнопка рисуются в стиле диалогового окна игры.', 'The step text is the question. The field uses the game dialogue style.')}
      </p>
      <label className="block space-y-1">
        <span className="text-[11px] text-slate-400">{L('Переименовать персонажа', 'Rename character')}</span>
        <select value={node.inputCharacterId || ''} onChange={(e) => update({ inputCharacterId: e.target.value || undefined })} className={inputCls}>
          <option value="">— {L('не менять имя', 'none')} —</option>
          {project.characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.isPlayer ? L(' (игрок)', ' (player)') : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className="text-[11px] text-slate-400">{L('Сохранить в переменную', 'Store in variable')}</span>
        <div className="flex gap-1.5">
          <UnifiedVarSelect project={project} t={t} value={node.inputVarId || ''} emptyLabel="—" onChange={(v) => update({ inputVarId: v || undefined })} />
          <button onClick={createNameVar} className="shrink-0 rounded-lg border border-teal-500/40 px-2 text-[11px] text-teal-200 hover:bg-teal-500/10 cursor-pointer">
            + {L('«Имя игрока»', '"Player name"')}
          </button>
        </div>
      </label>
      <div className="grid grid-cols-3 gap-1.5">
        <label className="col-span-2 space-y-1">
          <span className="text-[11px] text-slate-400">{L('Подсказка в поле', 'Placeholder')}</span>
          <input value={node.inputPlaceholder || ''} onChange={(e) => update({ inputPlaceholder: e.target.value })} placeholder={L('Введите имя…', 'Enter a name…')} className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400">{L('Макс. символов', 'Max length')}</span>
          <input type="number" min={1} max={200} value={node.inputMaxLength ?? 16} onChange={(e) => update({ inputMaxLength: Number(e.target.value) || 16 })} className={inputCls} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-[11px] text-slate-400">{L('Значение, если поле пустое', 'Default if empty')}</span>
        <input value={node.inputDefault || ''} onChange={(e) => update({ inputDefault: e.target.value })} placeholder={player?.name || ''} className={inputCls} />
      </label>
      <div className="text-[10px] text-slate-500">{L('Дальше в любом тексте используйте {Игрок} или {Имя переменной}.', 'Then use {Player} or {variable name} in any text.')}</div>
    </div>
  );
};

// ─────────────────────────────── Gameplay step ───────────────────────────────
const TILE_COLORS: Record<string, string> = {
  grass: '#4f8a3c', flower: '#5d9a45', path: '#b59a6a', sand: '#d6c08a', water: '#2f6fa8', wall: '#5b5f6b', tree: '#2f5a2a', house: '#8a5a3a', floor: '#8c7a63', bridge: '#9a7448', portal: '#8b5cf6', campfire: '#d97706', chest: '#eab308',
};

const MiniMap: React.FC<{ project: GameProject; goal: GameplayGoal; onPick: (x: number, y: number, spawn: boolean) => void }> = ({ project, goal, onPick }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const sc = project.scenes.find((s) => s.id === goal.sceneId);
  const W = sc?.gridWidth || 1;
  const H = sc?.gridHeight || 1;
  const cell = Math.max(4, Math.floor(300 / Math.max(W, H)));
  useEffect(() => {
    const c = ref.current;
    if (!c || !sc) return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const tile = sc.tiles[idx] as string;
        g.fillStyle = TILE_COLORS[tile] || '#3a4254';
        g.fillRect(x * cell, y * cell, cell, cell);
        if (sc.mapDimension === '3d' && (sc.tileElevations?.[idx] ?? 0) >= 2) {
          g.fillStyle = 'rgba(0,0,0,.35)';
          g.fillRect(x * cell, y * cell, cell, cell);
        }
        if (sc.collisions?.[idx]) {
          g.fillStyle = 'rgba(239,68,68,.25)';
          g.fillRect(x * cell, y * cell, cell, cell);
        }
      }
    for (const o of sc.objects3d || []) {
      g.fillStyle = 'rgba(226,232,240,.55)';
      g.fillRect(o.x * cell + 1, o.y * cell + 1, (o.footprintW || 1) * cell - 2, (o.footprintH || 1) * cell - 2);
    }
    for (const tr of sc.triggers || []) {
      g.fillStyle = tr.id === goal.triggerId ? '#fde047' : '#a78bfa';
      g.beginPath();
      g.arc(tr.x * cell + cell / 2, tr.y * cell + cell / 2, cell * 0.32, 0, Math.PI * 2);
      g.fill();
    }
    for (const n of sc.npcs) {
      g.fillStyle = n.characterId === goal.characterId ? '#fde047' : '#34d399';
      g.fillRect(n.x * cell + cell * 0.2, n.y * cell + cell * 0.2, cell * 0.6, cell * 0.6);
    }
    const sx = goal.spawnX ?? sc.playerSpawn.x;
    const sy = goal.spawnY ?? sc.playerSpawn.y;
    g.strokeStyle = '#2ce8f5';
    g.lineWidth = 2;
    g.strokeRect(sx * cell + 1, sy * cell + 1, cell - 2, cell - 2);
    if (goal.objective === 'reach' && goal.x !== undefined && goal.y !== undefined) {
      const r = goal.radius || 0;
      g.strokeStyle = '#fde047';
      g.lineWidth = 2;
      g.strokeRect((goal.x - r) * cell + 1, (goal.y - r) * cell + 1, (2 * r + 1) * cell - 2, (2 * r + 1) * cell - 2);
      g.fillStyle = '#fde047';
      g.font = `${Math.max(9, cell)}px sans-serif`;
      g.fillText('★', goal.x * cell + cell * 0.1, goal.y * cell + cell * 0.85);
    }
  });
  if (!sc) return null;
  return (
    <div className="space-y-1">
      <canvas
        ref={ref}
        width={W * cell}
        height={H * cell}
        className="max-w-full rounded-lg border border-[#242d3d] cursor-crosshair"
        style={{ imageRendering: 'pixelated' }}
        onClick={(e) => {
          const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
          const x = Math.floor(((e.clientX - r.left) / r.width) * W);
          const y = Math.floor(((e.clientY - r.top) / r.height) * H);
          onPick(Math.max(0, Math.min(W - 1, x)), Math.max(0, Math.min(H - 1, y)), e.shiftKey || e.altKey);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
          onPick(Math.floor(((e.clientX - r.left) / r.width) * W), Math.floor(((e.clientY - r.top) / r.height) * H), true);
        }}
      />
      <div className="text-[10px] text-slate-500">
        <span className="text-[#2ce8f5]">▢</span> {tl('старт (ПКМ / Shift+клик)', 'start (right-click / Shift+click)')} · <span className="text-yellow-300">★</span> {tl('цель (клик)', 'target (click)')} · <span className="text-violet-300">●</span> {tl('триггеры', 'triggers')} · <span className="text-emerald-300">■</span> NPC
      </div>
    </div>
  );
};

export const GameplayNodeEditor: React.FC<{ project: GameProject; t: TranslationStrings; node: PlotNode; update: (p: Partial<PlotNode>) => void; onNavigate?: (tab: 'scenes' | 'logic') => void; L: Lfn }> = ({ project, t, node, update, onNavigate, L }) => {
  const g: GameplayGoal = node.gameplay || { sceneId: project.scenes[0]?.id || '', objective: 'reach' };
  const set = (p: Partial<GameplayGoal>) => update({ gameplay: { ...g, ...p } });
  const sc = project.scenes.find((s) => s.id === g.sceneId);
  const items = logicItemList(project, __uiLang());
  const hintRef = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-xl border border-lime-500/30 bg-lime-500/5 p-2.5 space-y-2 text-xs">
      <div className="font-semibold text-lime-200">🎮 {L('Игровая сцена — игрок управляет героем', 'Gameplay scene — the player controls the hero')}</div>
      <p className="text-[11px] text-slate-400">
        {L(
          'Игра переключается на карту (2D, 2.5D или 3D), игрок проходит задание, и сюжет продолжается со следующего шага. Работает в любом жанре: так можно начать игру с карты, вставить испытание посреди новеллы или чередовать их.',
          'The game switches to a playable map, the player completes the task, and the story continues with the next step. Works in any genre.',
        )}
      </p>
      <label className="block space-y-1">
        <span className="text-[11px] text-slate-400">{L('Локация', 'Location')}</span>
        <select
          value={g.sceneId}
          onChange={(e) => {
            const ns = project.scenes.find((x) => x.id === e.target.value);
            const tgt = ns ? defaultReachTarget(ns) : { x: 0, y: 0 };
            set({ sceneId: e.target.value, spawnX: undefined, spawnY: undefined, triggerId: undefined, x: tgt.x, y: tgt.y });
          }}
          className={inputCls}
        >
          {project.scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} — {sceneKindLabel(s, L)}
            </option>
          ))}
        </select>
      </label>
      {sc && (
        <MiniMap
          project={project}
          goal={g}
          onPick={(x, y, spawn) => (spawn ? set({ spawnX: x, spawnY: y }) : set({ objective: 'reach', x, y }))}
        />
      )}
      {(g.spawnX !== undefined || g.spawnY !== undefined) && (
        <button onClick={() => set({ spawnX: undefined, spawnY: undefined })} className="text-[10px] text-slate-400 underline cursor-pointer">
          {L('Старт: вернуть точку появления сцены', 'Reset start to scene spawn')} ({g.spawnX},{g.spawnY})
        </button>
      )}
      <label className="block space-y-1">
        <span className="text-[11px] text-slate-400">{L('Задание', 'Objective')}</span>
        <select value={g.objective} onChange={(e) => set({ objective: e.target.value as GameplayObjective })} className={inputCls}>
          {OBJECTIVES.map((o) => (
            <option key={o.id} value={o.id}>
              {L(o.ru, o.en)}
            </option>
          ))}
        </select>
      </label>

      {g.objective === 'reach' && (
        <div className="grid grid-cols-3 gap-1.5">
          {(['x', 'y', 'radius'] as const).map((k) => (
            <label key={k} className="space-y-1">
              <span className="text-[11px] text-slate-400">{k === 'radius' ? L('Радиус', 'Radius') : k.toUpperCase()}</span>
              <input type="number" min={0} value={g[k] ?? (k === 'radius' ? 0 : '')} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<GameplayGoal>)} className={inputCls} />
            </label>
          ))}
        </div>
      )}
      {g.objective === 'trigger' && (
        <select value={g.triggerId || ''} onChange={(e) => set({ triggerId: e.target.value || undefined })} className={inputCls}>
          <option value="">— {L('выберите триггер этой локации', 'pick a trigger in this location')} —</option>
          {(sc?.triggers || []).map((tr) => (
            <option key={tr.id} value={tr.id}>
              {tr.label} ({tr.x},{tr.y})
            </option>
          ))}
        </select>
      )}
      {g.objective === 'talk' && (
        <select value={g.characterId || ''} onChange={(e) => set({ characterId: e.target.value || undefined })} className={inputCls}>
          <option value="">— {L('любой NPC', 'any NPC')} —</option>
          {project.characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {sc?.npcs.some((n) => n.characterId === c.id) ? '' : L(' (нет на этой карте!)', ' (not on this map!)')}
            </option>
          ))}
        </select>
      )}
      {g.objective === 'defeat' && (
        <label className="block space-y-1">
          <span className="text-[11px] text-slate-400">{L('Сколько врагов победить (бои — триггеры «Бой» или случайные встречи)', 'Enemies to defeat')}</span>
          <input type="number" min={1} value={g.count ?? 1} onChange={(e) => set({ count: Number(e.target.value) || 1 })} className={inputCls} />
          {onNavigate && (
            <button onClick={() => onNavigate('logic')} className="text-[10px] text-[#2ce8f5] underline cursor-pointer">
              {L('Настроить врагов в «Логике игры»', 'Configure enemies in Game Logic')}
            </button>
          )}
        </label>
      )}
      {g.objective === 'collect' && (
        <div className="grid grid-cols-3 gap-1.5">
          <select value={g.itemId || ''} onChange={(e) => set({ itemId: e.target.value || undefined })} className={`${inputCls} col-span-2`}>
            <option value="">—</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.icon} {i.name}
              </option>
            ))}
          </select>
          <input type="number" min={1} value={g.count ?? 1} onChange={(e) => set({ count: Number(e.target.value) || 1 })} className={inputCls} />
        </div>
      )}
      {g.objective === 'var' && (
        <div className="grid grid-cols-3 gap-1.5">
          <div className="col-span-3">
            <UnifiedVarSelect project={project} t={t} value={g.varId || ''} emptyLabel="—" onChange={(v) => set({ varId: v || undefined })} />
          </div>
          <ConditionOpSelect t={t} value={g.op || 'eq'} onChange={(op) => set({ op })} className={inputCls} />
          <input value={g.value ?? 'true'} onChange={(e) => set({ value: e.target.value })} className={`${inputCls} col-span-2`} />
        </div>
      )}
      {g.objective === 'explore' && (
        <div className="text-[11px] text-slate-400">{L('В баннере задания будет кнопка «Продолжить» — игрок нажмёт её, когда захочет.', 'The objective banner gets a Continue button.')}</div>
      )}

      <label className="block space-y-1">
        <span className="text-[11px] text-slate-400">{L('Текст задания на экране', 'Objective text on screen')}</span>
        <input ref={hintRef} value={g.hint ?? ''} placeholder={defaultGoalHint(g, project, L)} onChange={(e) => set({ hint: e.target.value })} className={inputCls} />
      </label>
      <TextTokenBar project={project} L={L} onInsert={(tok) => set({ hint: insertAtCaret(hintRef.current, g.hint ?? '', tok) })} />
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400">⏱ {L('Лимит времени, сек (0 = нет)', 'Time limit, s (0 = none)')}</span>
          <input type="number" min={0} value={g.timeLimitSec ?? 0} onChange={(e) => set({ timeLimitSec: Number(e.target.value) || undefined })} className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400">{L('Если не успел →', 'On timeout →')}</span>
          <select value={g.failNodeId || ''} onChange={(e) => set({ failNodeId: e.target.value || undefined })} className={inputCls} disabled={!g.timeLimitSec}>
            <option value="">{L('↻ начать задание заново', '↻ retry')}</option>
            {project.plotNodes
              .filter((n) => n.id !== node.id)
              .map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="text-[10px] text-slate-500">
        {L('После выполнения задания сюжет переходит к «Следующему шагу». Диалоги NPC на карте работают как обычно.', 'When done, the story moves to the next step.')}
        {onNavigate && (
          <button onClick={() => onNavigate('scenes')} className="ml-1 text-[#2ce8f5] underline cursor-pointer">
            {L('Редактировать карту', 'Edit map')}
          </button>
        )}
      </div>
    </div>
  );
};

/** "Condition" step: the game picks the next step by itself — the player sees nothing. */
export const BranchNodeEditor: React.FC<{
  project: GameProject;
  t: TranslationStrings;
  node: PlotNode;
  update: (p: Partial<PlotNode>) => void;
  stepOptions: { id: string; label: string }[];
  L: Lfn;
}> = ({ project, t, node, update, stepOptions, L }) => {
  const mode = node.branchMode || 'rules';
  const rules = node.branches || [];
  const vars = listUnifiedVariables(project);
  const setRule = (id: string, p: Partial<NonNullable<PlotNode['branches']>[number]>) =>
    update({ branches: rules.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const addRule = () => {
    const firstNum = vars.find((v) => v.type === 'number') || vars[0];
    update({
      branches: [
        ...rules,
        { id: `br_${Date.now()}`, varId: firstNum?.id || '', op: firstNum?.type === 'number' ? 'gte' : 'eq', value: firstNum?.type === 'number' ? '1' : 'true', targetNodeId: '' },
      ],
    });
  };
  const stepSelect = (value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 min-w-0 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-slate-200">
      <option value="">— {L('перейти к шагу', 'go to step')} —</option>
      {stepOptions.filter((o) => o.id !== node.id).map((o) => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  );
  return (
    <div data-branch-editor="" className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-2.5 space-y-2 text-xs">
      <div className="font-semibold text-violet-200">{L('Игра сама выбирает, куда идти', 'The game picks where to go')}</div>
      <p className="text-[11px] text-slate-400">
        {L('Игрок этот шаг не видит. Например: после мини-игры перейти к персонажу, у которого больше очков.', 'The player never sees this step. E.g. after a mini-game go to the character with the most points.')}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {(['rules', 'highest'] as const).map((m) => (
          <button
            key={m}
            data-branch-mode={m}
            onClick={() => update({ branchMode: m })}
            className={`rounded-lg border px-2 py-1.5 text-[11px] cursor-pointer ${mode === m ? 'border-violet-400 bg-violet-500/20 text-white' : 'border-[#242d3d] bg-[#0b0f17] text-slate-300 hover:border-slate-500'}`}
          >
            {m === 'rules' ? L('Если… то…', 'If… then…') : L('У кого больше', 'Highest wins')}
          </button>
        ))}
      </div>
      {rules.map((r, idx) => {
        const v = vars.find((x) => x.id === r.varId);
        return (
          <div key={r.id} data-branch-rule="" className="rounded-lg border border-[#242d3d] bg-[#0b0f17] p-2 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-violet-300 shrink-0">{mode === 'rules' ? (idx === 0 ? L('Если', 'If') : L('Иначе если', 'Else if')) : `#${idx + 1}`}</span>
              <UnifiedVarSelect project={project} t={t} value={r.varId} emptyLabel={L('— переменная —', '— variable —')} onChange={(id) => setRule(r.id, { varId: id })} className="flex-1 min-w-0 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-white" />
              <button onClick={() => update({ branches: rules.filter((x) => x.id !== r.id) })} title={L('Удалить', 'Delete')} className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0">✕</button>
            </div>
            {mode === 'rules' && (
              <div className="flex items-center gap-1.5">
                <ConditionOpSelect t={t} value={r.op || 'eq'} isBoolean={v?.type === 'boolean'} onChange={(op) => setRule(r.id, { op })} className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-1.5 py-1 text-[11px] text-white" />
                <select
                  value={r.compareVarId ? 'var' : 'value'}
                  onChange={(e) => setRule(r.id, e.target.value === 'var' ? { compareVarId: vars.find((x) => x.id !== r.varId)?.id || r.varId } : { compareVarId: undefined })}
                  className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-1.5 py-1 text-[11px] text-slate-300"
                >
                  <option value="value">{L('числа / значения', 'a value')}</option>
                  <option value="var">{L('другой переменной', 'another variable')}</option>
                </select>
                {r.compareVarId ? (
                  <UnifiedVarSelect project={project} t={t} value={r.compareVarId} onChange={(id) => setRule(r.id, { compareVarId: id })} className="flex-1 min-w-0 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-white" />
                ) : v?.type === 'boolean' ? (
                  <select value={r.value === 'false' ? 'false' : 'true'} onChange={(e) => setRule(r.id, { value: e.target.value })} className="flex-1 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-white">
                    <option value="true">{t.boolTrueLabel}</option>
                    <option value="false">{t.boolFalseLabel}</option>
                  </select>
                ) : (
                  <input type={v?.type === 'number' ? 'number' : 'text'} value={r.value ?? ''} onChange={(e) => setRule(r.id, { value: e.target.value })} className="flex-1 min-w-0 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-white" />
                )}
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-slate-400 shrink-0">→</span>
              {stepSelect(r.targetNodeId, (id) => setRule(r.id, { targetNodeId: id }))}
            </div>
          </div>
        );
      })}
      <button data-branch-add="" onClick={addRule} className="w-full rounded-lg border border-dashed border-violet-500/40 px-2 py-1.5 text-[11px] text-violet-200 hover:bg-violet-500/10 cursor-pointer">
        + {mode === 'rules' ? L('Добавить условие', 'Add a condition') : L('Добавить участника (переменную)', 'Add a contender (variable)')}
      </button>
      {mode === 'highest' && (
        <p className="text-[10px] text-slate-500">{L('Побеждает переменная с наибольшим значением; при равенстве — та, что выше в списке.', 'The largest variable wins; on a tie, the one higher in the list.')}</p>
      )}
      <div className="flex items-center gap-1.5 pt-1 border-t border-[#242d3d]">
        <span className="text-[10px] font-bold text-slate-400 shrink-0">{mode === 'rules' ? L('Иначе', 'Otherwise') : L('Если список пуст', 'If the list is empty')}</span>
        {stepSelect(node.nextNodeId || '', (id) => update({ nextNodeId: id || undefined }))}
      </div>
    </div>
  );
};

const OP_SIGN: Record<string, string> = { eq: '=', neq: '≠', gte: '≥', lte: '≤', gt: '>', lt: '<' };
/** One-line description of a "condition" step for its card in the story list / graph. */
export function branchSummary(node: PlotNode, project: GameProject, L: Lfn): string {
  const vars = listUnifiedVariables(project);
  const vn = (id?: string) => vars.find((v) => v.id === id)?.displayLabel || '?';
  const step = (id?: string) => project.plotNodes.find((n) => n.id === id)?.title || '—';
  const rules = node.branches || [];
  if (!rules.length) return L('Условие не настроено', 'Condition not set up');
  if (node.branchMode === 'highest') return `${L('У кого больше', 'Highest')}: ${rules.map((r) => `${vn(r.varId)} → ${step(r.targetNodeId)}`).join(' · ')}`;
  const parts = rules.map((r) => `${vn(r.varId)} ${OP_SIGN[r.op || 'eq']} ${r.compareVarId ? vn(r.compareVarId) : r.value ?? ''} → ${step(r.targetNodeId)}`);
  return `${L('Если', 'If')} ${parts.join(`; ${L('иначе если', 'else if')} `)}; ${L('иначе', 'else')} → ${step(node.nextNodeId)}`;
}

/** Word-choice mini-game ("write a poem"): rounds × words, each word gives points to variables; reactors hop. */
export const WordGameNodeEditor: React.FC<{
  project: GameProject;
  t: TranslationStrings;
  node: PlotNode;
  update: (p: Partial<PlotNode>) => void;
  onUpdateProject: (u: (p: GameProject) => GameProject) => void;
  L: Lfn;
}> = ({ project, t, node, update, onUpdateProject, L }) => {
  const g: NonNullable<PlotNode['wordGame']> = node.wordGame || { rounds: 10, perRound: 10, words: [], reactors: [] };
  const set = (p: Partial<NonNullable<PlotNode['wordGame']>>) => update({ wordGame: { ...g, ...p } });
  const vars = listUnifiedVariables(project).filter((v) => v.type === 'number');
  const vName = (id: string) => vars.find((v) => v.id === id)?.displayLabel || '?';
  const [bulk, setBulk] = React.useState('');
  const npcs = project.characters.filter((c) => !(c.isPlayer || c.id === 'char_hero'));

  const autoReactors = () => {
    const created: StoryVariable[] = [];
    const reactors = npcs.map((c) => {
      const name = `${L('очки', 'points')}_${c.name}`.replace(/\s+/g, '_');
      let v = project.variables.find((x) => x.name === name);
      if (!v) {
        v = { id: `var_pts_${c.id}_${Date.now() % 100000}`, name, type: 'number', initialValue: '0', description: L('Очки мини-игры слов', 'Word game points') };
        created.push(v);
      }
      return { varId: v.id, characterId: c.id };
    });
    if (created.length) onUpdateProject((p) => ({ ...p, variables: [...p.variables, ...created] }));
    set({ reactors });
  };
  const addBulk = () => {
    const rows = bulk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, i) => {
        const parts = l.split(/[;,\t]|\s+/).filter(Boolean);
        const text = parts.shift() || '';
        const scores: Record<string, number> = {};
        g.reactors.forEach((r, k) => {
          const n = Number(parts[k]);
          if (Number.isFinite(n) && n) scores[r.varId] = n;
        });
        return { id: `w_${Date.now()}_${i}`, text, scores };
      })
      .filter((w) => w.text);
    if (rows.length) set({ words: [...g.words, ...rows] });
    setBulk('');
  };
  const inCls = 'rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-white';
  return (
    <div data-wordgame-editor="" className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/5 p-2.5 space-y-2.5 text-xs">
      <div className="font-semibold text-fuchsia-200">{L('Мини-игра «собери слова»', 'Word-choice mini-game')}</div>
      <p className="text-[11px] text-slate-400">
        {L('Игрок выбирает по одному слову за раунд. Каждое слово добавляет очки переменным. Фигурка того, кому слово понравилось больше всех, подпрыгивает. После мини-игры поставьте шаг «Условие → у кого больше», чтобы игра сама выбрала маршрут.', 'The player picks one word per round. Each word adds points to variables. The character who likes it most hops. Put a "Condition → highest wins" step after it so the game picks the route by itself.')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400">{L('Раундов (слов выбрать)', 'Rounds (words to pick)')}</span>
          <input data-wg-rounds="" type="number" min={1} max={60} value={g.rounds} onChange={(e) => set({ rounds: Math.max(1, Number(e.target.value) || 1) })} className={`w-full ${inCls}`} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400">{L('Слов на странице', 'Words per page')}</span>
          <input type="number" min={2} max={14} value={g.perRound} onChange={(e) => set({ perRound: Math.max(2, Math.min(14, Number(e.target.value) || 10)) })} className={`w-full ${inCls}`} />
        </label>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">{L('Кто оценивает (переменная очков ↔ персонаж)', 'Who judges (points variable ↔ character)')}</span>
          <button data-wg-auto="" onClick={autoReactors} className="rounded-lg border border-fuchsia-500/40 px-2 py-0.5 text-[10px] text-fuchsia-200 hover:bg-fuchsia-500/15 cursor-pointer">
            ✦ {L('Создать для всех персонажей', 'Create for every character')}
          </button>
        </div>
        {g.reactors.map((r, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <select value={r.varId} onChange={(e) => set({ reactors: g.reactors.map((x, k) => (k === i ? { ...x, varId: e.target.value } : x)) })} className={`flex-1 min-w-0 ${inCls}`}>
              <option value="">— {L('переменная', 'variable')} —</option>
              {vars.map((v) => (
                <option key={v.id} value={v.id}>{v.displayLabel}</option>
              ))}
            </select>
            <select value={r.characterId} onChange={(e) => set({ reactors: g.reactors.map((x, k) => (k === i ? { ...x, characterId: e.target.value } : x)) })} className={`flex-1 min-w-0 ${inCls}`}>
              <option value="">— {L('персонаж', 'character')} —</option>
              {project.characters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button onClick={() => set({ reactors: g.reactors.filter((_, k) => k !== i) })} className="text-slate-500 hover:text-rose-400 cursor-pointer">✕</button>
          </div>
        ))}
        <button onClick={() => set({ reactors: [...g.reactors, { varId: vars[0]?.id || '', characterId: npcs[0]?.id || '' }] })} className="text-[10px] text-fuchsia-300 hover:text-fuchsia-100 cursor-pointer">
          + {L('добавить', 'add')}
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-200">
            {L('Слова', 'Words')} <span className="text-slate-500">({g.words.length})</span>
          </span>
          {g.words.length > 0 && g.words.length < g.perRound && <span className="text-[10px] text-amber-300">{L('слов меньше, чем на странице', 'fewer words than a page holds')}</span>}
        </div>
        {g.words.length > 0 && (
          <div className="max-h-56 overflow-auto rounded-lg border border-[#242d3d]">
            <table className="w-full text-[11px]">
              <thead className="sticky top-0 bg-[#121722] text-slate-400">
                <tr>
                  <th className="text-left px-1.5 py-1 font-medium">{L('слово', 'word')}</th>
                  {g.reactors.map((r, i) => (
                    <th key={i} className="px-1 py-1 font-medium truncate max-w-[70px]" title={vName(r.varId)}>
                      {project.characters.find((c) => c.id === r.characterId)?.name || vName(r.varId)}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {g.words.map((w) => (
                  <tr key={w.id} data-wg-word="" className="border-t border-[#242d3d]">
                    <td className="px-1 py-0.5">
                      <input value={w.text} onChange={(e) => set({ words: g.words.map((x) => (x.id === w.id ? { ...x, text: e.target.value } : x)) })} className="w-full bg-transparent text-white outline-none" />
                    </td>
                    {g.reactors.map((r, i) => (
                      <td key={i} className="px-1 py-0.5">
                        <input
                          type="number"
                          value={w.scores[r.varId] ?? 0}
                          onChange={(e) => set({ words: g.words.map((x) => (x.id === w.id ? { ...x, scores: { ...x.scores, [r.varId]: Number(e.target.value) || 0 } } : x)) })}
                          className="w-12 rounded border border-[#242d3d] bg-[#0b0f17] px-1 text-center text-white"
                        />
                      </td>
                    ))}
                    <td className="px-1">
                      <button onClick={() => set({ words: g.words.filter((x) => x.id !== w.id) })} className="text-slate-500 hover:text-rose-400 cursor-pointer">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <textarea
          data-wg-bulk=""
          value={bulk}
          onChange={(e) => setBulk(e.target.value)}
          rows={3}
          placeholder={L(
            `Добавить списком — одно слово в строке, потом очки по порядку оценщиков:\nсолнце 3 1 0\nтишина 0 3 1`,
            `Add as a list — one word per line, then points in judge order:\nsunshine 3 1 0\nsilence 0 3 1`,
          )}
          className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-[11px] text-white"
        />
        <button data-wg-add="" onClick={addBulk} disabled={!bulk.trim()} className="w-full rounded-lg border border-dashed border-fuchsia-500/40 px-2 py-1.5 text-[11px] text-fuchsia-200 hover:bg-fuchsia-500/10 cursor-pointer disabled:opacity-40">
          + {L('Добавить слова', 'Add words')}
        </button>
      </div>
      <p className="text-[10px] text-slate-500">{t.dialogueTextLabel}: {L('текст шага покажется как подсказка перед началом (можно оставить пустым).', 'the step text is shown as an intro before it starts (may be empty).')}</p>
    </div>
  );
};

export function wordGameSummary(node: PlotNode, project: GameProject, L: Lfn): string {
  const g = node.wordGame;
  if (!g) return L('Мини-игра не настроена', 'Mini-game not set up');
  const who = g.reactors.map((r) => project.characters.find((c) => c.id === r.characterId)?.name).filter(Boolean).join(', ');
  return `${L('Раундов', 'Rounds')}: ${g.rounds} · ${L('слов', 'words')}: ${g.words.length}${who ? ` · ${who}` : ''}`;
}
