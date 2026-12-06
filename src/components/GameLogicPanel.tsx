import { getUiLang as __uiLang } from '../i18n/extra';
import { chibiBattler } from '../engine3d/chibi';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Box,
  Coins,
  FlaskConical,
  Gift,
  Plus,
  Shield,
  Skull,
  Sparkles,
  Store,
  Swords,
  Trash2,
  TrendingUp,
  Users,
  Workflow,
  Zap,
} from 'lucide-react';
import type { GameProject } from '../types/game';
import type {
  ChestType,
  EnemyDef,
  GameRules,
  ItemRules,
  LogicRule,
  LootTable,
  RuleAction,
  RuleCondition,
  ShopDef,
  Skill,
  StatusEffect,
  XpRule,
} from '../types/rules';
import { ELEMENTS } from '../types/rules';
import type { TranslationStrings } from '../i18n/translations';
import { defaultGameRules } from '../logic/defaults';
import { logicItemList, projectRules } from '../logic/project';
import { LogicRuntime } from '../logic/engine';
import { tr, trObj } from '../i18n/ruDict';

interface Props {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
}

type Tab = 'overview' | 'stats' | 'xp' | 'skills' | 'statuses' | 'enemies' | 'loot' | 'items' | 'shops' | 'party' | 'rules' | 'combat';

const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const ELEMENT_NAMES: Record<string, string> = trObj({ physical: 'Физ.', fire: 'Огонь', ice: 'Лёд', lightning: 'Молния', holy: 'Свет', dark: 'Тьма', poison: 'Яд' });
const ELEMENT_ICONS: Record<string, string> = { physical: '⚔️', fire: '🔥', ice: '❄️', lightning: '⚡', holy: '✨', dark: '🌑', poison: '☠️' };
const SKILL_KINDS: Record<Skill['kind'], string> = trObj({ attack: 'Атака', magic: 'Магия', defend: 'Защита', heal: 'Лечение', buff: 'Бафф', debuff: 'Дебафф', drain: 'Вампиризм', revive: 'Воскрешение' });
const SKILL_TARGETS: Record<Skill['target'], string> = trObj({ enemy: 'Один враг', all_enemies: 'Все враги', random_enemy: 'Случайный враг (×удары)', self: 'На себя', ally: 'Союзник', all_allies: 'Весь отряд' });
const XP_EVENTS: Record<XpRule['event'], string> = trObj({
  enemy_defeated: 'Победа над врагом', battle_won: 'Выигранный бой', chest_opened: 'Открыт сундук', trigger_fired: 'Сработал триггер', scene_entered: 'Вход в локацию',
  dialogue_choice: 'Выбор в диалоге', item_used: 'Использован предмет', npc_talked: 'Разговор с NPC', ending_reached: 'Достигнута концовка',
});
const RULE_EVENTS: Record<LogicRule['event'], string> = trObj({
  game_start: 'Начало игры', scene_entered: 'Вход в сцену', trigger_fired: 'Сработал триггер', enemy_defeated: 'Побеждён враг', battle_won: 'Бой выигран', battle_lost: 'Бой проигран',
  battle_start: 'Начало боя', level_up: 'Новый уровень', chest_opened: 'Открыт сундук', item_obtained: 'Получен предмет', item_used: 'Использован предмет', hp_below: 'HP ниже %',
  var_changed: 'Изменена переменная', step: 'Шаг героя',
});
const COND_KINDS: Record<RuleCondition['kind'], string> = trObj({ var: 'Переменная', level: 'Уровень', has_item: 'Есть предмет', stat: 'Характеристика', hp_percent: 'HP %', gold: 'Золото', chance: 'Шанс %', status: 'Есть эффект', scene: 'Сцена' });
const OPS: Record<RuleCondition['op'], string> = trObj({ eq: '=', neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤', has: 'есть', not: 'нет' });
const ACTION_KINDS: Record<RuleAction['kind'], string> = trObj({
  give_xp: 'Дать опыт', give_gold: 'Дать золото', give_item: 'Дать предмет', remove_item: 'Забрать предмет', set_var: 'Установить переменную', add_var: 'Прибавить к переменной',
  heal: 'Вылечить (0 = полностью)', damage: 'Нанести урон', restore_mp: 'Восстановить MP', apply_status: 'Наложить эффект', cure_status: 'Снять эффект', start_battle: 'Начать бой',
  open_shop: 'Открыть магазин', learn_skill: 'Выучить навык', stat_bonus: 'Бонус к характеристике', message: 'Сообщение', goto_node: 'Перейти к сцене сюжета', teleport: 'Телепорт в локацию', game_over: 'Конец игры',
});

// ─────────────────────────────── small UI atoms ───────────────────────────────
const inputCls = 'rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-xs text-white outline-none focus:border-[#2ce8f5]';

const Num: React.FC<{ value: number | undefined; onChange: (v: number) => void; step?: number; min?: number; max?: number; className?: string; title?: string }> = ({ value, onChange, step = 1, min, max, className, title }) => (
  <input type="number" title={title} value={value ?? 0} step={step} min={min} max={max} onChange={(e) => onChange(Number(e.target.value))} className={`${inputCls} w-20 ${className || ''}`} />
);
const Txt: React.FC<{ value: string | undefined; onChange: (v: string) => void; className?: string; placeholder?: string }> = ({ value, onChange, className, placeholder }) => (
  <input value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${inputCls} ${className || ''}`} />
);
function Sel<T extends string>({ value, options, onChange, className, empty }: { value: T | undefined | ''; options: [T, string][]; onChange: (v: T) => void; className?: string; empty?: string }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value as T)} className={`${inputCls} ${className || ''}`}>
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400" title={hint}>
    {label}
    {children}
  </label>
);
const Card: React.FC<{ title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; accent?: string }> = ({ title, right, children, accent }) => (
  <div className="rounded-2xl border border-[#242d3d] bg-[#131a27] p-4" style={accent ? { borderLeft: `3px solid ${accent}` } : undefined}>
    {(title || right) && (
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="text-sm font-bold text-white">{title}</div>
        <div className="flex items-center gap-2">{right}</div>
      </div>
    )}
    {children}
  </div>
);
const AddBtn: React.FC<{ onClick: () => void; label: string }> = ({ onClick, label }) => (
  <button onClick={onClick} className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2.5 py-1 text-xs font-bold text-white hover:brightness-110">
    <Plus className="h-3.5 w-3.5" />
    {label}
  </button>
);
const Del: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button onClick={onClick} className="rounded-md p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400" title={tr('Удалить')}>
    <Trash2 className="h-3.5 w-3.5" />
  </button>
);
const Check: React.FC<{ checked: boolean | undefined; onChange: (v: boolean) => void; label: string; hint?: string }> = ({ checked, onChange, label, hint }) => (
  <label className="flex items-center gap-1.5 text-xs text-slate-300" title={hint}>
    <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);
/** Multi-select as toggle chips. */
const Chips: React.FC<{ value: string[]; options: [string, string][]; onChange: (v: string[]) => void }> = ({ value, options, onChange }) => (
  <div className="flex flex-wrap gap-1">
    {options.map(([id, label]) => {
      const on = value.includes(id);
      return (
        <button key={id} onClick={() => onChange(on ? value.filter((x) => x !== id) : [...value, id])} className={`rounded-md border px-1.5 py-0.5 text-[11px] ${on ? 'border-[#2ce8f5] bg-[#0e7490]/40 text-white' : 'border-[#242d3d] text-slate-400 hover:text-slate-200'}`}>
          {label}
        </button>
      );
    })}
    {!options.length && <span className="text-[11px] text-slate-500">—</span>}
  </div>
);

// ─────────────────────────────── the page ───────────────────────────────
export const GameLogicPanel: React.FC<Props> = ({ project, onUpdateProject }) => {
  const rules = useMemo(() => projectRules(project, __uiLang()), [project]);
  const [tab, setTab] = useState<Tab>('overview');
  const items = useMemo(() => logicItemList(project, __uiLang()), [project]);

  const setR = (fn: (r: GameRules) => GameRules) => onUpdateProject((p) => ({ ...p, gameRules: fn(projectRules(p, __uiLang())) }));
  /** Generic list helpers for array fields of GameRules. */
  function listOps<K extends 'xpRules' | 'statuses' | 'skills' | 'enemies' | 'lootTables' | 'chests' | 'shops' | 'items' | 'characters' | 'rules' | 'stats'>(key: K, idKey: string = 'id') {
    type E = GameRules[K][number];
    return {
      add: (e: E) => setR((r) => ({ ...r, [key]: [...(r[key] as E[]), e] })),
      upd: (id: string, patch: Partial<E>) => setR((r) => ({ ...r, [key]: (r[key] as E[]).map((x) => ((x as unknown as Record<string, unknown>)[idKey] === id ? { ...x, ...patch } : x)) })),
      del: (id: string) => setR((r) => ({ ...r, [key]: (r[key] as E[]).filter((x) => (x as unknown as Record<string, unknown>)[idKey] !== id) })),
    };
  }

  const statOpts: [string, string][] = rules.stats.map((s) => [s.id, `${s.icon} ${s.name}`]);
  const statusOpts: [string, string][] = rules.statuses.map((s) => [s.id, `${s.icon} ${s.name}`]);
  const skillOpts: [string, string][] = rules.skills.map((s) => [s.id, `${s.icon} ${s.name}`]);
  const enemyOpts: [string, string][] = rules.enemies.map((s) => [s.id, `${s.icon} ${s.name}`]);
  const itemOpts: [string, string][] = items.map((s) => [s.id, `${s.icon} ${s.name}`]);
  const lootOpts: [string, string][] = rules.lootTables.map((s) => [s.id, s.name]);
  const varOpts: [string, string][] = project.variables.map((v) => [v.id, v.name]);
  const sceneOpts: [string, string][] = project.scenes.map((s) => [s.id, s.name]);
  const nodeOpts: [string, string][] = project.plotNodes.map((n) => [n.id, n.title]);
  const charOpts: [string, string][] = project.characters.map((c) => [c.id, c.name]);
  const chestOpts: [string, string][] = rules.chests.map((c) => [c.id, c.name]);
  const shopOpts: [string, string][] = rules.shops.map((c) => [c.id, c.name]);

  const tabs: { id: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'overview', label: tr('Обзор и тест-бой'), icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'stats', label: tr('Характеристики и уровни'), icon: <TrendingUp className="h-3.5 w-3.5" /> },
    { id: 'xp', label: tr('Опыт и награды'), icon: <Sparkles className="h-3.5 w-3.5" />, count: rules.xpRules.length },
    { id: 'skills', label: tr('Навыки (атака/защита)'), icon: <Swords className="h-3.5 w-3.5" />, count: rules.skills.length },
    { id: 'statuses', label: tr('Баффы и дебаффы'), icon: <FlaskConical className="h-3.5 w-3.5" />, count: rules.statuses.length },
    { id: 'enemies', label: tr('Враги'), icon: <Skull className="h-3.5 w-3.5" />, count: rules.enemies.length },
    { id: 'loot', label: tr('Добыча и сундуки'), icon: <Box className="h-3.5 w-3.5" />, count: rules.chests.length },
    { id: 'items', label: tr('Предметы и экипировка'), icon: <Gift className="h-3.5 w-3.5" />, count: rules.items.length },
    { id: 'shops', label: tr('Магазины'), icon: <Store className="h-3.5 w-3.5" />, count: rules.shops.length },
    { id: 'party', label: tr('Персонажи и отряд'), icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'rules', label: tr('Правила «Когда → Если → То»'), icon: <Workflow className="h-3.5 w-3.5" />, count: rules.rules.length },
    { id: 'combat', label: tr('Правила боя'), icon: <Shield className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full min-h-0 gap-4 p-5">
      <div className="w-56 shrink-0 space-y-1 overflow-y-auto">
        <div className="mb-3 rounded-2xl border border-[#242d3d] bg-[#131a27] p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <BookOpen className="h-4 w-4 text-[#2ce8f5]" /> {' '}{tr('Логика игры')}
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">{tr('Бэкенд игры: бои, опыт, уровни, эффекты, добыча, сундуки, магазины и правила событий.')}</p>
          <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
            <input type="checkbox" checked={rules.enabled} onChange={(e) => setR((r) => ({ ...r, enabled: e.target.checked }))} />
            {tr('Включить в игре')}
          </label>
        </div>
        {tabs.map((tb) => (
          <button
            key={tb.id}
            data-subtab="" onClick={() => setTab(tb.id)}
            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-medium ${tab === tb.id ? 'border-[#2ce8f5]/45 bg-[#0099db]/20 text-white' : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'}`}
          >
            <span className="flex items-center gap-2">
              {tb.icon}
              {tb.label}
            </span>
            {tb.count !== undefined && <span className="rounded-full bg-[#242d3d] px-1.5 text-[10px] text-slate-300">{tb.count}</span>}
          </button>
        ))}
        <button
          onClick={() => {
            if (confirm(tr('Сбросить всю логику к стандартному набору? Текущие настройки будут заменены.'))) setR(() => defaultGameRules(__uiLang()));
          }}
          className="mt-3 w-full rounded-xl border border-[#242d3d] px-3 py-2 text-[11px] text-slate-500 hover:text-rose-300"
        >
          {tr('Сбросить к стандартному набору')}
        </button>
      </div>

      <div className="min-w-0 flex-1 space-y-4 overflow-y-auto pb-10">
        {!rules.enabled && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {tr('Логика выключена — в игре не будет боёв, опыта и HUD. Включите её слева.')}
          </div>
        )}

        {tab === 'overview' && <Overview project={project} rules={rules} onGo={setTab} />}

        {/* ───────────── STATS & LEVELS ───────────── */}
        {tab === 'stats' && (
          <>
            <Card title={tr('Характеристики')} right={<AddBtn label={tr('Своя характеристика')} onClick={() => listOps('stats').add({ id: uid('stat'), name: tr('Новая'), icon: '🔸', base: 5, perLevel: 1 })} />}>
              <p className="mb-2 text-[11px] text-slate-400">{tr('Значение = База + Рост × (уровень − 1) + бонусы наград/очков + экипировка, затем баффы/дебаффы.')}</p>
              <div className="grid grid-cols-[40px_1fr_90px_90px_90px_32px] items-center gap-2 text-[10px] uppercase text-slate-500">
                <span>{tr('Иконка')}</span>
                <span>{tr('Название')}</span>
                <span>{tr('База (ур.1)')}</span>
                <span>{tr('+ за уровень')}</span>
                <span>{tr('Максимум')}</span>
                <span />
              </div>
              {rules.stats.map((s) => {
                const core = ['maxHp', 'maxMp', 'atk', 'def', 'mag', 'res', 'spd', 'luck'].includes(s.id);
                return (
                  <div key={s.id} className="mt-1.5 grid grid-cols-[40px_1fr_90px_90px_90px_32px] items-center gap-2">
                    <Txt value={s.icon} onChange={(v) => listOps('stats').upd(s.id, { icon: v })} className="w-10 text-center" />
                    <Txt value={s.name} onChange={(v) => listOps('stats').upd(s.id, { name: v })} />
                    <Num value={s.base} onChange={(v) => listOps('stats').upd(s.id, { base: v })} />
                    <Num value={s.perLevel} step={0.5} onChange={(v) => listOps('stats').upd(s.id, { perLevel: v })} />
                    <Num value={s.max} onChange={(v) => listOps('stats').upd(s.id, { max: v || undefined })} />
                    {core ? <span className="text-center text-[10px] text-slate-600" title={tr('Базовая характеристика')}>🔒</span> : <Del onClick={() => listOps('stats').del(s.id)} />}
                  </div>
                );
              })}
            </Card>
            <LevelingCard rules={rules} setR={setR} skillOpts={skillOpts} itemOpts={itemOpts} statOpts={statOpts} varOpts={varOpts} />
          </>
        )}

        {/* ───────────── XP ───────────── */}
        {tab === 'xp' && (
          <Card title={tr('Опыт за события и действия')} right={<AddBtn label={tr('Правило опыта')} onClick={() => listOps('xpRules').add({ id: uid('xp'), event: 'trigger_fired', xp: 5 })} />}>
            <p className="mb-3 text-[11px] text-slate-400">
              {tr('Опыт за врагов задаётся у каждого врага (вкладка «Враги»), за сундуки — у типа сундука. Здесь — дополнительные награды за любые события. «Фильтр» ограничивает конкретным врагом / сундуком / сценой / триггером.')}
            </p>
            <div className="space-y-2">
              {rules.xpRules.map((x) => {
                const filterOpts: [string, string][] =
                  x.event === 'enemy_defeated' ? enemyOpts : x.event === 'chest_opened' ? chestOpts : x.event === 'scene_entered' ? sceneOpts : x.event === 'item_used' ? itemOpts : x.event === 'npc_talked' ? charOpts : x.event === 'ending_reached' || x.event === 'dialogue_choice' ? nodeOpts : [];
                return (
                  <div key={x.id} className="flex flex-wrap items-end gap-2 rounded-xl border border-[#242d3d] bg-[#101520] p-2">
                    <Field label={tr('Событие')}>
                      <Sel value={x.event} options={Object.entries(XP_EVENTS) as [XpRule['event'], string][]} onChange={(v) => listOps('xpRules').upd(x.id, { event: v, targetId: undefined })} />
                    </Field>
                    <Field label={tr('Фильтр')}>
                      {filterOpts.length ? (
                        <Sel value={x.targetId || ''} options={filterOpts} empty={tr('— любой —')} onChange={(v) => listOps('xpRules').upd(x.id, { targetId: v || undefined })} />
                      ) : (
                        <Txt value={x.targetId} placeholder={tr('id (необязательно)')} onChange={(v) => listOps('xpRules').upd(x.id, { targetId: v || undefined })} className="w-40" />
                      )}
                    </Field>
                    <Field label={tr('Опыт')}>
                      <Num value={x.xp} onChange={(v) => listOps('xpRules').upd(x.id, { xp: v })} />
                    </Field>
                    <Field label={tr('Золото')}>
                      <Num value={x.gold} onChange={(v) => listOps('xpRules').upd(x.id, { gold: v })} />
                    </Field>
                    <Field label={tr('Подпись')}>
                      <Txt value={x.note} onChange={(v) => listOps('xpRules').upd(x.id, { note: v })} className="w-40" />
                    </Field>
                    <Check checked={x.once} onChange={(v) => listOps('xpRules').upd(x.id, { once: v })} label={tr('Только 1 раз')} />
                    <div className="ml-auto">
                      <Del onClick={() => listOps('xpRules').del(x.id)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* ───────────── SKILLS ───────────── */}
        {tab === 'skills' && (
          <Card
            title={tr('Навыки и действия')}
            right={
              <AddBtn
                label={tr('Навык')}
                onClick={() =>
                  listOps('skills').add({ id: uid('sk'), name: tr('Новый навык'), icon: '✴️', kind: 'attack', target: 'enemy', element: 'physical', mpCost: 3, scaleStat: 'atk', power: 1.5, flat: 0, variance: 10, accuracy: 95, critBonus: 0, hits: 1, statuses: [], cooldown: 0, unlockLevel: 1 })
                }
              />
            }
          >
            <p className="mb-3 text-[11px] text-slate-400">
              {tr('Тип определяет, что делает действие:')}{' '} <b>{tr('Атака/Магия')}</b> {' '}{tr('— урон (Сила × характеристика + фикс. − защита цели),')}{' '} <b>{tr('Защита')}</b> {' '}{tr('— стойка, снижающая урон по формуле боя и накладывающая эффекты на себя,')}{' '} <b>{tr('Лечение')}</b>, <b>{tr('Баффы/Дебаффы')}</b>, <b>{tr('Вампиризм')}</b>, <b>{tr('Воскрешение')}</b>{tr('. Навык с id «attack» заменяет стандартную атаку.')}
            </p>
            <div className="space-y-3">
              {rules.skills.map((sk) => (
                <SkillEditor key={sk.id} sk={sk} upd={(p) => listOps('skills').upd(sk.id, p)} del={() => listOps('skills').del(sk.id)} statOpts={statOpts} statusOpts={statusOpts} charOpts={charOpts} rules={rules} />
              ))}
            </div>
          </Card>
        )}

        {/* ───────────── STATUSES ───────────── */}
        {tab === 'statuses' && (
          <Card title={tr('Баффы и дебаффы (эффекты состояния)')} right={<AddBtn label={tr('Эффект')} onClick={() => listOps('statuses').add({ id: uid('st'), name: tr('Новый эффект'), icon: '🌀', kind: 'debuff', duration: 3, modifiers: [] })} />}>
            <p className="mb-3 text-[11px] text-slate-400">{tr('Длительность — в ходах боя (на карте 1 ход = 5 шагов; 0 = до снятия). Модификатор «×» умножает характеристику, «+» прибавляет. Урон за ход отрицательный = лечение.')}</p>
            <div className="grid gap-3 xl:grid-cols-2">
              {rules.statuses.map((st) => (
                <StatusEditor key={st.id} st={st} upd={(p) => listOps('statuses').upd(st.id, p)} del={() => listOps('statuses').del(st.id)} statOpts={statOpts} />
              ))}
            </div>
          </Card>
        )}

        {/* ───────────── ENEMIES ───────────── */}
        {tab === 'enemies' && (
          <Card
            title={tr('Враги и боссы')}
            right={
              <AddBtn
                label={tr('Враг')}
                onClick={() =>
                  listOps('enemies').add({ id: uid('en'), name: tr('Новый враг'), icon: '👾', level: 1, stats: { maxHp: 30, maxMp: 0, atk: 8, def: 3, mag: 3, res: 3, spd: 5, luck: 3 }, skills: [], ai: 'random', xp: 10, gold: 5, elementMods: {} })
                }
              />
            }
          >
            <div className="space-y-3">
              {rules.enemies.map((en) => (
                <EnemyEditor key={en.id} en={en} upd={(p) => listOps('enemies').upd(en.id, p)} del={() => listOps('enemies').del(en.id)} skillOpts={skillOpts} lootOpts={lootOpts} statusOpts={statusOpts} rules={rules} />
              ))}
            </div>
          </Card>
        )}

        {/* ───────────── LOOT & CHESTS ───────────── */}
        {tab === 'loot' && (
          <>
            <Card
              title={tr('Типы сундуков')}
              right={<AddBtn label={tr('Тип сундука')} onClick={() => listOps('chests').add({ id: uid('chest'), name: tr('Новый сундук'), look: 'wood', lootTableId: rules.lootTables[0]?.id })} />}
            >
              <p className="mb-3 text-[11px] text-slate-400">
                {tr('Поставьте на карту триггер «Сундук (логика)» и выберите тип. Сундук может требовать ключ или уровень, содержать ловушку (урон + эффект) или оказаться мимиком (бой).')}
              </p>
              <div className="grid gap-3 xl:grid-cols-2">
                {rules.chests.map((c) => (
                  <ChestEditor key={c.id} c={c} upd={(p) => listOps('chests').upd(c.id, p)} del={() => listOps('chests').del(c.id)} lootOpts={lootOpts} itemOpts={itemOpts} statusOpts={statusOpts} enemyOpts={enemyOpts} />
                ))}
              </div>
            </Card>
            <Card title={tr('Таблицы добычи')} right={<AddBtn label={tr('Таблица')} onClick={() => listOps('lootTables').add({ id: uid('lt'), name: tr('Новая таблица'), mode: 'all', rolls: 1, entries: [] })} />}>
              <p className="mb-3 text-[11px] text-slate-400">{tr('«Каждая запись по шансу» — каждая строка выпадает с указанным %, удача героя немного повышает шанс. «По весу» — выбирается N записей пропорционально весу.')}</p>
              <div className="space-y-3">
                {rules.lootTables.map((lt) => (
                  <LootEditor key={lt.id} lt={lt} upd={(p) => listOps('lootTables').upd(lt.id, p)} del={() => listOps('lootTables').del(lt.id)} itemOpts={itemOpts} varOpts={varOpts} rules={rules} items={items} />
                ))}
              </div>
            </Card>
          </>
        )}

        {/* ───────────── ITEMS ───────────── */}
        {tab === 'items' && <ItemsTab rules={rules} setR={setR} items={items} statOpts={statOpts} statusOpts={statusOpts} skillOpts={skillOpts} />}

        {/* ───────────── SHOPS ───────────── */}
        {tab === 'shops' && (
          <Card title={tr('Магазины')} right={<AddBtn label={tr('Магазин')} onClick={() => listOps('shops').add({ id: uid('shop'), name: tr('Новый магазин'), sellRate: 50, entries: [] })} />}>
            <p className="mb-3 text-[11px] text-slate-400">{tr('Откройте магазин триггером «Магазин» на карте или действием правила «Открыть магазин».')}</p>
            <div className="space-y-3">
              {rules.shops.map((sh) => (
                <ShopEditor key={sh.id} sh={sh} upd={(p) => listOps('shops').upd(sh.id, p)} del={() => listOps('shops').del(sh.id)} itemOpts={itemOpts} rules={rules} />
              ))}
            </div>
          </Card>
        )}

        {/* ───────────── PARTY ───────────── */}
        {tab === 'party' && <PartyTab project={project} rules={rules} setR={setR} statOpts={statOpts} skillOpts={skillOpts} items={items} />}

        {/* ───────────── RULES ───────────── */}
        {tab === 'rules' && (
          <Card
            title={tr('Правила событий: Когда → Если → То')}
            right={<AddBtn label={tr('Правило')} onClick={() => listOps('rules').add({ id: uid('rule'), name: tr('Новое правило'), enabled: true, event: 'trigger_fired', conditions: [], match: 'all', actions: [] })} />}
          >
            <p className="mb-3 text-[11px] text-slate-400">
              {tr('Логика без кода. Например: «Когда побеждён Лич → если есть Ключ → выдать 500 опыта и перейти к концовке». Триггер «Событие логики» на карте запускает правила с событием «Сработал триггер».')}
            </p>
            <div className="space-y-3">
              {rules.rules.map((r) => (
                <RuleEditor
                  key={r.id}
                  r={r}
                  upd={(p) => listOps('rules').upd(r.id, p)}
                  del={() => listOps('rules').del(r.id)}
                  o={{ statOpts, statusOpts, skillOpts, enemyOpts, itemOpts, varOpts, sceneOpts, nodeOpts, chestOpts, shopOpts, triggerOpts: project.scenes.flatMap((s) => (s.triggers || []).map((tr) => [tr.id, `${s.name}: ${tr.label}`] as [string, string])) }}
                />
              ))}
            </div>
          </Card>
        )}

        {/* ───────────── COMBAT ───────────── */}
        {tab === 'combat' && <CombatTab rules={rules} setR={setR} enemyOpts={enemyOpts} />}
      </div>
    </div>
  );
};

// ─────────────────────────────── Overview + simulator ───────────────────────────────
const Overview: React.FC<{ project: GameProject; rules: GameRules; onGo: (t: Tab) => void }> = ({ project, rules, onGo }) => {
  const host = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string[]>([rules.enemies[0]?.id].filter(Boolean) as string[]);
  const [level, setLevel] = useState(1);
  const [initiative, setInitiative] = useState<'normal' | 'ambush' | 'preemptive'>('normal');
  const [log, setLog] = useState<string[]>([]);
  const rtRef = useRef<LogicRuntime | null>(null);
  const vars = useRef<Record<string, string>>({});
  const triggersUsing = project.scenes.flatMap((s) => (s.triggers || []).filter((tr) => !['portal', 'proximity_dialogue', 'pickup_chest'].includes(tr.type)));

  const makeRt = () => {
    const rt = new LogicRuntime(
      { ...rules, enabled: true },
      {
        container: () => host.current,
        items: () => logicItemList(project, __uiLang()),
        characters: () =>
          project.characters.map((c) => ({ id: c.id, name: c.name, color: c.themeColor, image: c.faceImageDataUrl || c.battlerImageDataUrl || (c.avatar ? chibiBattler(c.avatar) : c.customImageDataUrl), isPlayer: c.isPlayer })),
        getVar: (id) => vars.current[id],
        setVar: (id, op, v) => {
          vars.current[id] = op === 'add' ? String(Number(vars.current[id] || 0) + Number(v)) : v;
        },
        toast: (m) => setLog((l) => [m, ...l].slice(0, 30)),
        lang: 'ru',
      },
    );
    rt.state.xp = rt.xpForLevel(level);
    rt.state.level = level;
    for (const m of rt.state.members) {
      m.hp = rt.stat(m, 'maxHp');
      m.mp = rt.stat(m, 'maxMp');
    }
    rt.state.bag = { __potion: 3, __ether: 1 };
    rtRef.current = rt;
    return rt;
  };

  useEffect(() => () => host.current?.replaceChildren(), []);

  const xpRows = Array.from({ length: Math.min(rules.leveling.maxLevel, 12) }, (_, i) => i + 1);
  const tmp = new LogicRuntime(rules, { container: () => null, items: () => [], characters: () => [], getVar: () => undefined, setVar: () => {}, toast: () => {} }, { level: 1, xp: 0, gold: 0, statPoints: 0, bonus: {}, members: [], bag: {}, once: {}, chests: {}, stock: {}, steps: 0, kills: {} });

  const stat = (sum: number, label: string, tab: Tab, icon: React.ReactNode) => (
    <button onClick={() => onGo(tab)} className="rounded-2xl border border-[#242d3d] bg-[#131a27] p-3 text-left hover:border-[#2ce8f5]/50">
      <div className="flex items-center gap-2 text-slate-400">{icon}</div>
      <div className="mt-1 text-2xl font-black text-white">{sum}</div>
      <div className="text-[11px] text-slate-400">{label}</div>
    </button>
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {stat(rules.skills.length, tr('навыков'), 'skills', <Swords className="h-4 w-4" />)}
        {stat(rules.statuses.length, tr('баффов/дебаффов'), 'statuses', <FlaskConical className="h-4 w-4" />)}
        {stat(rules.enemies.length, tr('врагов'), 'enemies', <Skull className="h-4 w-4" />)}
        {stat(rules.chests.length, tr('типов сундуков'), 'loot', <Box className="h-4 w-4" />)}
        {stat(rules.shops.length, tr('магазинов'), 'shops', <Store className="h-4 w-4" />)}
        {stat(rules.rules.length, tr('правил событий'), 'rules', <Workflow className="h-4 w-4" />)}
        {stat(triggersUsing.length, tr('логических триггеров на картах'), 'overview', <Zap className="h-4 w-4" />)}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Card
          title={tr('⚔ Тестовый бой (симулятор)')}
          right={
            <>
              <span className="text-[11px] text-slate-400">{tr('Ур. героя')}</span>
              <Num value={level} min={1} max={rules.leveling.maxLevel} onChange={(v) => setLevel(Math.max(1, Math.min(rules.leveling.maxLevel, v)))} className="w-16" />
              <Sel value={initiative} options={[['normal', tr('Обычный')], ['ambush', tr('Засада')], ['preemptive', tr('Внезапная атака')]]} onChange={setInitiative} />
              <button
                disabled={!picked.length}
                onClick={() => {
                  host.current?.replaceChildren();
                  setLog([]);
                  void makeRt()
                    .startBattle(picked, { simulate: true, initiative })
                    .then((r) => setLog((l) => [`${tr('Итог')}: ${r === 'win' ? '🏆 ' + tr('победа') : r === 'lose' ? '💀 ' + tr('поражение') : '🏃 ' + tr('побег')}`, ...l]));
                }}
                className="rounded-lg bg-[#63c74d] px-3 py-1 text-xs font-bold text-slate-950 disabled:opacity-40"
              >
                {tr('▶ В бой')}
              </button>
            </>
          }
        >
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
            {tr('Противники:')}
            {rules.enemies.map((e) => (
              <button key={e.id} onClick={() => setPicked((p) => (p.length < 5 ? [...p, e.id] : p))} className="rounded-md border border-[#242d3d] px-1.5 py-0.5 hover:border-[#2ce8f5]">
                + {e.icon} {e.name}
              </button>
            ))}
          </div>
          <div className="mb-2 flex min-h-6 flex-wrap gap-1">
            {picked.map((id, i) => {
              const e = rules.enemies.find((x) => x.id === id);
              return (
                <button key={i} onClick={() => setPicked((p) => p.filter((_, j) => j !== i))} className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[11px] text-rose-200" title={tr('Убрать')}>
                  {e?.icon} {e?.name} ✕
                </button>
              );
            })}
          </div>
          <div ref={host} className="relative overflow-hidden rounded-xl border border-[#242d3d] bg-[#0b0f17]" style={{ height: 380 }}>
            <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">{tr('Выберите противников и нажмите «В бой». Это та же боевая система, что в игре и экспорте.')}</div>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title={tr('Журнал')}>
            <div className="max-h-48 space-y-1 overflow-y-auto text-[11px] text-slate-300">
              {log.length ? log.map((l, i) => <div key={i}>{l}</div>) : <span className="text-slate-500">{tr('Пока пусто')}</span>}
            </div>
          </Card>
          <Card title={tr('Кривая опыта')}>
            <div className="space-y-1">
              {xpRows.map((lv) => {
                const xp = tmp.xpForLevel(lv + 1) - tmp.xpForLevel(lv);
                const max = tmp.xpForLevel(xpRows.length + 1) - tmp.xpForLevel(xpRows.length);
                return (
                  <div key={lv} className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span className="w-10">{lv}→{lv + 1}</span>
                    <div className="h-2 flex-1 rounded bg-[#1e293b]">
                      <div className="h-2 rounded bg-gradient-to-r from-violet-500 to-fuchsia-400" style={{ width: `${(xp / Math.max(1, max)) * 100}%` }} />
                    </div>
                    <span className="w-14 text-right text-slate-300">{xp}</span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      <Card title={tr('Как это связано с картой')}>
        <div className="grid gap-2 text-[12px] text-slate-300 md:grid-cols-2">
          <div>⚔ <b>{tr('Бой')}</b> {tr('— триггер на клетке запускает бой с выбранными врагами; «Засада» = враги атакуют первыми, «Внезапная атака» = первым ходит герой.')}</div>
          <div>💥 <b>{tr('Ловушка')}</b> {' '}{tr('— урон и дебафф при наступании (можно по условию уровня/предмета).')}</div>
          <div>💚 <b>{tr('Лечебная зона')}</b>, 🛡 <b>{tr('Святилище защиты')}</b> {' '}{tr('(бафф защиты), ✨')}{' '} <b>{tr('Зона эффекта')}</b> {' '}{tr('(любой бафф/дебафф).')}</div>
          <div>📦 <b>{tr('Сундук (логика)')}</b> {' '}{tr('— тип сундука с таблицей добычи, ключом, ловушкой или мимиком.')}</div>
          <div>🏪 <b>{tr('Магазин')}</b>, 🎁 <b>{tr('Награда')}</b> {' '}{tr('(опыт + золото + предмет), ⚙')}{' '} <b>{tr('Событие логики')}</b> {' '}{tr('— запускает ваши правила.')}</div>
          <div>{tr('☰ В игре у героя есть HUD (уровень, HP/MP, опыт, золото) и меню: статус, очки характеристик, экипировка, сумка, навыки.')}</div>
        </div>
      </Card>
    </>
  );
};

// ─────────────────────────────── Leveling ───────────────────────────────
const LevelingCard: React.FC<{ rules: GameRules; setR: (fn: (r: GameRules) => GameRules) => void; skillOpts: [string, string][]; itemOpts: [string, string][]; statOpts: [string, string][]; varOpts: [string, string][] }> = ({ rules, setR, skillOpts, itemOpts, statOpts, varOpts }) => {
  const L = rules.leveling;
  const setL = (p: Partial<GameRules['leveling']>) => setR((r) => ({ ...r, leveling: { ...r.leveling, ...p } }));
  const updRw = (id: string, p: Partial<GameRules['leveling']['rewards'][number]>) => setL({ rewards: L.rewards.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <Card title={tr('Уровни и награды за уровень')} right={<AddBtn label={tr('Награда за уровень')} onClick={() => setL({ rewards: [...L.rewards, { id: uid('lr'), level: 2 }].sort((a, b) => a.level - b.level) })} />}>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={tr('Макс. уровень')}>
          <Num value={L.maxLevel} min={2} onChange={(v) => setL({ maxLevel: Math.max(2, v) })} />
        </Field>
        <Field label={tr('Кривая опыта')}>
          <Sel value={L.curve} options={[['linear', tr('Линейная')], ['quadratic', tr('Квадратичная')], ['exponential', tr('Экспоненциальная')], ['custom', tr('Своя таблица')]]} onChange={(v) => setL({ curve: v })} />
        </Field>
        <Field label={tr('Опыт до ур. 2')}>
          <Num value={L.baseXp} onChange={(v) => setL({ baseXp: v })} />
        </Field>
        <Field label={tr('Рост')} hint={tr('Квадратичная: прирост за уровень; экспоненциальная: множитель (например 1.25)')}>
          <Num value={L.growth} step={0.05} onChange={(v) => setL({ growth: v })} />
        </Field>
        <Field label={tr('Очки характеристик / ур.')}>
          <Num value={L.statPointsPerLevel} onChange={(v) => setL({ statPointsPerLevel: v })} />
        </Field>
        <Check checked={L.fullHealOnLevelUp} onChange={(v) => setL({ fullHealOnLevelUp: v })} label={tr('Полное лечение при новом уровне')} />
      </div>
      {L.curve === 'custom' && (
        <Field label={tr('Всего опыта для уровней 2, 3, 4… (через запятую)')}>
          <Txt value={(L.customTable || []).join(', ')} onChange={(v) => setL({ customTable: v.split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x)) })} className="w-full" />
        </Field>
      )}
      <p className="my-2 text-[11px] text-slate-400">{tr('Каждый уровень автоматически добавляет «+ за уровень» ко всем характеристикам и открывает навыки, у которых «Уровень открытия» = новому уровню. Ниже — дополнительные награды.')}</p>
      <div className="space-y-2">
        {L.rewards.map((rw) => (
          <div key={rw.id} className="rounded-xl border border-[#242d3d] bg-[#101520] p-2">
            <div className="flex flex-wrap items-end gap-2">
              <Field label={tr('На уровне')}>
                <Num value={rw.level} min={2} onChange={(v) => updRw(rw.id, { level: v })} className="w-16" />
              </Field>
              <Field label={tr('Золото')}>
                <Num value={rw.gold} onChange={(v) => updRw(rw.id, { gold: v })} />
              </Field>
              <Field label={tr('Сообщение')}>
                <Txt value={rw.message} onChange={(v) => updRw(rw.id, { message: v })} className="w-56" />
              </Field>
              <Field label={tr('Установить флаг')}>
                <Sel value={rw.setVarId || ''} options={varOpts} empty="—" onChange={(v) => updRw(rw.id, { setVarId: v || undefined })} />
              </Field>
              <div className="ml-auto">
                <Del onClick={() => setL({ rewards: L.rewards.filter((x) => x.id !== rw.id) })} />
              </div>
            </div>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              <Field label={tr('Бонус к характеристикам')}>
                <div className="flex flex-wrap gap-1">
                  {statOpts.map(([id, label]) => (
                    <span key={id} className="flex items-center gap-1 text-[11px] normal-case text-slate-300">
                      {label.split(' ')[0]}
                      <input type="number" value={rw.statBonus?.[id] ?? ''} placeholder="0" onChange={(e) => updRw(rw.id, { statBonus: { ...(rw.statBonus || {}), [id]: Number(e.target.value) || 0 } })} className={`${inputCls} w-12`} />
                    </span>
                  ))}
                </div>
              </Field>
              <Field label={tr('Новые навыки')}>
                <Chips value={rw.skillIds || []} options={skillOpts} onChange={(v) => updRw(rw.id, { skillIds: v })} />
              </Field>
              <Field label={tr('Предметы')}>
                <Chips value={rw.itemIds || []} options={itemOpts} onChange={(v) => updRw(rw.id, { itemIds: v })} />
              </Field>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

// ─────────────────────────────── Skill ───────────────────────────────
const SkillEditor: React.FC<{ sk: Skill; upd: (p: Partial<Skill>) => void; del: () => void; statOpts: [string, string][]; statusOpts: [string, string][]; charOpts: [string, string][]; rules: GameRules }> = ({ sk, upd, del, statOpts, statusOpts, charOpts, rules }) => {
  const kindColor: Record<string, string> = { attack: '#ef4444', magic: '#a855f7', defend: '#3b82f6', heal: '#22c55e', buff: '#eab308', debuff: '#f97316', drain: '#be123c', revive: '#fde68a' };
  const dmgish = sk.kind === 'attack' || sk.kind === 'magic' || sk.kind === 'drain';
  const base = rules.stats.find((s) => s.id === sk.scaleStat)?.base || 10;
  const preview = Math.round(base * sk.power + sk.flat);
  return (
    <div className="rounded-xl border border-[#242d3d] bg-[#101520] p-3" style={{ borderLeft: `3px solid ${kindColor[sk.kind]}` }}>
      <div className="flex flex-wrap items-end gap-2">
        <Txt value={sk.icon} onChange={(v) => upd({ icon: v })} className="w-10 text-center" />
        <Field label={tr('Название')}>
          <Txt value={sk.name} onChange={(v) => upd({ name: v })} className="w-40" />
        </Field>
        <Field label={tr('Тип')}>
          <Sel value={sk.kind} options={Object.entries(SKILL_KINDS) as [Skill['kind'], string][]} onChange={(v) => upd({ kind: v, scaleStat: v === 'magic' || v === 'heal' ? 'mag' : v === 'defend' ? 'def' : sk.scaleStat })} />
        </Field>
        <Field label={tr('Цель')}>
          <Sel value={sk.target} options={Object.entries(SKILL_TARGETS) as [Skill['target'], string][]} onChange={(v) => upd({ target: v })} />
        </Field>
        <Field label={tr('Стихия')}>
          <Sel value={sk.element} options={ELEMENTS.map((e) => [e, `${ELEMENT_ICONS[e]} ${ELEMENT_NAMES[e]}`])} onChange={(v) => upd({ element: v })} />
        </Field>
        <Field label="MP">
          <Num value={sk.mpCost} onChange={(v) => upd({ mpCost: v })} className="w-14" />
        </Field>
        <Field label={tr('HP цена')}>
          <Num value={sk.hpCost} onChange={(v) => upd({ hpCost: v })} className="w-14" />
        </Field>
        <Field label={tr('Перезарядка')}>
          <Num value={sk.cooldown} onChange={(v) => upd({ cooldown: v })} className="w-14" />
        </Field>
        <Field label={tr('Открыть на ур.')}>
          <Num value={sk.unlockLevel} onChange={(v) => upd({ unlockLevel: v })} className="w-14" />
        </Field>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[10px] text-slate-500">{sk.id}</span>
          <Del onClick={del} />
        </div>
      </div>
      {sk.kind !== 'defend' && sk.kind !== 'buff' && sk.kind !== 'debuff' && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Field label={tr('Зависит от')}>
            <Sel value={sk.scaleStat} options={statOpts} onChange={(v) => upd({ scaleStat: v })} />
          </Field>
          <Field label={tr('Сила ×')}>
            <Num value={sk.power} step={0.1} onChange={(v) => upd({ power: v })} className="w-16" />
          </Field>
          <Field label={tr('+ Фикс.')}>
            <Num value={sk.flat} onChange={(v) => upd({ flat: v })} className="w-16" />
          </Field>
          {dmgish && (
            <>
              <Field label={tr('Разброс %')}>
                <Num value={sk.variance} onChange={(v) => upd({ variance: v })} className="w-14" />
              </Field>
              <Field label={tr('Точность %')}>
                <Num value={sk.accuracy} onChange={(v) => upd({ accuracy: v })} className="w-14" />
              </Field>
              <Field label={tr('+ Крит %')}>
                <Num value={sk.critBonus} onChange={(v) => upd({ critBonus: v })} className="w-14" />
              </Field>
              <Field label={tr('Ударов')}>
                <Num value={sk.hits} min={1} onChange={(v) => upd({ hits: Math.max(1, v) })} className="w-14" />
              </Field>
              <Field label={tr('Пробитие %')} hint={tr('Игнорирует часть защиты цели')}>
                <Num value={sk.pierce} onChange={(v) => upd({ pierce: v })} className="w-14" />
              </Field>
            </>
          )}
          {sk.kind === 'drain' && (
            <Field label={tr('Вампиризм %')}>
              <Num value={sk.drainPercent} onChange={(v) => upd({ drainPercent: v })} className="w-14" />
            </Field>
          )}
          <span className="pb-1 text-[11px] text-slate-400">
            ≈ {preview} {sk.kind === 'heal' || sk.kind === 'revive' ? tr('лечения') : tr('урона до защиты')} {tr('при')} {sk.scaleStat}={base}
          </span>
        </div>
      )}
      <div className="mt-2 grid gap-2 md:grid-cols-[1fr_1fr_1fr]">
        <Field label={tr('Накладывает эффекты (шанс %)')}>
          <div className="space-y-1">
            {sk.statuses.map((st, i) => (
              <div key={i} className="flex items-center gap-1">
                <Sel value={st.statusId} options={statusOpts} onChange={(v) => upd({ statuses: sk.statuses.map((x, j) => (j === i ? { ...x, statusId: v } : x)) })} />
                <Num value={st.chance} onChange={(v) => upd({ statuses: sk.statuses.map((x, j) => (j === i ? { ...x, chance: v } : x)) })} className="w-14" />
                <Sel value={st.target} options={[['target', tr('на цель')], ['self', tr('на себя')]]} onChange={(v) => upd({ statuses: sk.statuses.map((x, j) => (j === i ? { ...x, target: v } : x)) })} />
                <Del onClick={() => upd({ statuses: sk.statuses.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <button onClick={() => upd({ statuses: [...sk.statuses, { statusId: statusOpts[0]?.[0] || '', chance: 100, target: sk.kind === 'buff' || sk.kind === 'defend' ? 'self' : 'target' }] })} className="text-[11px] normal-case text-[#2ce8f5]">
              {tr('+ эффект')}
            </button>
          </div>
        </Field>
        <Field label={tr('Снимает эффекты')}>
          <Chips value={sk.removeStatusIds || []} options={statusOpts} onChange={(v) => upd({ removeStatusIds: v })} />
        </Field>
        <Field label={tr('Знают с начала (пусто = герой)')}>
          <Chips value={sk.learnedBy || []} options={charOpts} onChange={(v) => upd({ learnedBy: v })} />
        </Field>
      </div>
      <Field label={tr('Описание')}>
        <Txt value={sk.description} onChange={(v) => upd({ description: v })} className="w-full" />
      </Field>
    </div>
  );
};

// ─────────────────────────────── Status ───────────────────────────────
const StatusEditor: React.FC<{ st: StatusEffect; upd: (p: Partial<StatusEffect>) => void; del: () => void; statOpts: [string, string][] }> = ({ st, upd, del, statOpts }) => (
  <div className="rounded-xl border border-[#242d3d] bg-[#101520] p-3" style={{ borderLeft: `3px solid ${st.kind === 'buff' ? '#22c55e' : '#ef4444'}` }}>
    <div className="flex flex-wrap items-end gap-2">
      <Txt value={st.icon} onChange={(v) => upd({ icon: v })} className="w-10 text-center" />
      <Field label={tr('Название')}>
        <Txt value={st.name} onChange={(v) => upd({ name: v })} className="w-32" />
      </Field>
      <Field label={tr('Тип')}>
        <Sel value={st.kind} options={[['buff', tr('🟢 Бафф')], ['debuff', tr('🔴 Дебафф')]]} onChange={(v) => upd({ kind: v })} />
      </Field>
      <Field label={tr('Ходов')}>
        <Num value={st.duration} onChange={(v) => upd({ duration: v })} className="w-14" />
      </Field>
      <div className="ml-auto">
        <Del onClick={del} />
      </div>
    </div>
    <div className="mt-2 space-y-1">
      {st.modifiers.map((m, i) => (
        <div key={i} className="flex items-center gap-1">
          <Sel value={m.stat} options={statOpts} onChange={(v) => upd({ modifiers: st.modifiers.map((x, j) => (j === i ? { ...x, stat: v } : x)) })} />
          <Sel value={m.op} options={[['mul', '×'], ['add', '+']]} onChange={(v) => upd({ modifiers: st.modifiers.map((x, j) => (j === i ? { ...x, op: v } : x)) })} className="w-14" />
          <Num value={m.value} step={0.05} onChange={(v) => upd({ modifiers: st.modifiers.map((x, j) => (j === i ? { ...x, value: v } : x)) })} />
          <Del onClick={() => upd({ modifiers: st.modifiers.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <button onClick={() => upd({ modifiers: [...st.modifiers, { stat: 'atk', op: 'mul', value: st.kind === 'buff' ? 1.3 : 0.75 }] })} className="text-[11px] text-[#2ce8f5]">
        {tr('+ модификатор характеристики')}
      </button>
    </div>
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <Field label={tr('Урон/ход')}>
        <Num value={st.tickFlat} onChange={(v) => upd({ tickFlat: v || undefined })} className="w-14" />
      </Field>
      <Field label={tr('% HP/ход')}>
        <Num value={st.tickPercent} onChange={(v) => upd({ tickPercent: v || undefined })} className="w-14" />
      </Field>
      <Field label={tr('Щит')}>
        <Num value={st.shield} onChange={(v) => upd({ shield: v || undefined })} className="w-14" />
      </Field>
      <Field label={tr('Отражение %')}>
        <Num value={st.reflectPercent} onChange={(v) => upd({ reflectPercent: v || undefined })} className="w-14" />
      </Field>
    </div>
    <div className="mt-2 flex flex-wrap gap-3">
      <Check checked={st.stun} onChange={(v) => upd({ stun: v })} label={tr('Пропуск хода')} />
      <Check checked={st.silence} onChange={(v) => upd({ silence: v })} label={tr('Немота')} />
      <Check checked={st.taunt} onChange={(v) => upd({ taunt: v })} label={tr('Провокация')} hint={tr('Враги атакуют носителя')} />
      <Check checked={st.breaksOnHit} onChange={(v) => upd({ breaksOnHit: v })} label={tr('Спадает от удара')} />
      <Check checked={st.stackable} onChange={(v) => upd({ stackable: v })} label={tr('Суммируется (до 5)')} />
    </div>
  </div>
);

// ─────────────────────────────── Enemy ───────────────────────────────
const EnemyEditor: React.FC<{ en: EnemyDef; upd: (p: Partial<EnemyDef>) => void; del: () => void; skillOpts: [string, string][]; lootOpts: [string, string][]; statusOpts: [string, string][]; rules: GameRules }> = ({ en, upd, del, skillOpts, lootOpts, statusOpts, rules }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-xl border border-[#242d3d] bg-[#101520] p-3" style={{ borderLeft: `3px solid ${en.boss ? '#ef4444' : '#64748b'}` }}>
      <div className="flex flex-wrap items-end gap-2">
        <button onClick={() => fileRef.current?.click()} className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-[#242d3d] bg-[#0b0f17] text-2xl" title={tr('Загрузить изображение')}>
          {en.imageDataUrl ? <img src={en.imageDataUrl} className="h-full w-full object-contain" style={{ imageRendering: 'pixelated' }} /> : en.icon}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const rd = new FileReader();
            rd.onload = () => upd({ imageDataUrl: String(rd.result) });
            rd.readAsDataURL(f);
          }}
        />
        <Field label={tr('Иконка')}>
          <Txt value={en.icon} onChange={(v) => upd({ icon: v })} className="w-12 text-center" />
        </Field>
        <Field label={tr('Имя')}>
          <Txt value={en.name} onChange={(v) => upd({ name: v })} className="w-36" />
        </Field>
        <Field label={tr('Уровень')}>
          <Num value={en.level} onChange={(v) => upd({ level: v })} className="w-14" />
        </Field>
        <Field label={tr('Поведение (ИИ)')}>
          <Sel value={en.ai} options={[['random', tr('Случайное')], ['aggressive', tr('Агрессивное')], ['defensive', tr('Осторожное (лечится/защищается)')], ['smart', tr('Умное (добивает слабых)')]]} onChange={(v) => upd({ ai: v })} />
        </Field>
        <Field label={tr('Опыт')}>
          <Num value={en.xp} onChange={(v) => upd({ xp: v })} className="w-16" />
        </Field>
        <Field label={tr('Золото')}>
          <Num value={en.gold} onChange={(v) => upd({ gold: v })} className="w-16" />
        </Field>
        <Field label={tr('Добыча')}>
          <Sel value={en.lootTableId || ''} options={lootOpts} empty="—" onChange={(v) => upd({ lootTableId: v || undefined })} />
        </Field>
        <Check checked={en.boss} onChange={(v) => upd({ boss: v })} label={tr('Босс')} />
        <Check checked={en.canFlee !== false} onChange={(v) => upd({ canFlee: v })} label={tr('Можно сбежать')} />
        <div className="ml-auto flex items-center gap-1">
          {en.imageDataUrl && (
            <button onClick={() => upd({ imageDataUrl: undefined })} className="text-[10px] text-slate-500 hover:text-rose-300">
              {tr('убрать картинку')}
            </button>
          )}
          <Del onClick={del} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {rules.stats.map((s) => (
          <Field key={s.id} label={`${s.icon} ${s.name}`}>
            <Num value={en.stats[s.id]} onChange={(v) => upd({ stats: { ...en.stats, [s.id]: v } })} className="w-16" />
          </Field>
        ))}
      </div>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        <Field label={tr('Навыки (вес, при HP ниже %)')}>
          <div className="space-y-1">
            {en.skills.map((u, i) => (
              <div key={i} className="flex items-center gap-1">
                <Sel value={u.skillId} options={skillOpts} onChange={(v) => upd({ skills: en.skills.map((x, j) => (j === i ? { ...x, skillId: v } : x)) })} />
                <Num value={u.weight} title={tr('Вес')} onChange={(v) => upd({ skills: en.skills.map((x, j) => (j === i ? { ...x, weight: v } : x)) })} className="w-12" />
                <Num value={u.whenHpBelow} title={tr('Только при HP ниже %')} onChange={(v) => upd({ skills: en.skills.map((x, j) => (j === i ? { ...x, whenHpBelow: v || undefined } : x)) })} className="w-12" />
                <Del onClick={() => upd({ skills: en.skills.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <button onClick={() => upd({ skills: [...en.skills, { skillId: skillOpts[0]?.[0] || '', weight: 1 }] })} className="text-[11px] normal-case text-[#2ce8f5]">
              {tr('+ навык')}
            </button>
          </div>
        </Field>
        <Field label={tr('Стихии: множитель урона (2 слабость · 0.5 сопр. · 0 иммун · −1 поглощ.)')}>
          <div className="flex flex-wrap gap-1">
            {ELEMENTS.map((e) => (
              <span key={e} className="flex items-center gap-0.5 text-[11px] normal-case text-slate-300" title={ELEMENT_NAMES[e]}>
                {ELEMENT_ICONS[e]}
                <input type="number" step={0.25} value={en.elementMods[e] ?? 1} onChange={(ev) => upd({ elementMods: { ...en.elementMods, [e]: Number(ev.target.value) } })} className={`${inputCls} w-14`} />
              </span>
            ))}
          </div>
        </Field>
        <Field label={tr('Иммунитет к эффектам')}>
          <Chips value={en.statusImmunities || []} options={statusOpts} onChange={(v) => upd({ statusImmunities: v })} />
        </Field>
      </div>
    </div>
  );
};

// ─────────────────────────────── Chest ───────────────────────────────
const CHEST_LOOK: Record<ChestType['look'], string> = trObj({ wood: '📦 Деревянный', iron: '🧰 Железный', gold: '💰 Золотой', crystal: '💎 Кристальный', cursed: '☠️ Проклятый' });
const ChestEditor: React.FC<{ c: ChestType; upd: (p: Partial<ChestType>) => void; del: () => void; lootOpts: [string, string][]; itemOpts: [string, string][]; statusOpts: [string, string][]; enemyOpts: [string, string][] }> = ({ c, upd, del, lootOpts, itemOpts, statusOpts, enemyOpts }) => (
  <div className="rounded-xl border border-[#242d3d] bg-[#101520] p-3">
    <div className="flex flex-wrap items-end gap-2">
      <Field label={tr('Название')}>
        <Txt value={c.name} onChange={(v) => upd({ name: v })} className="w-44" />
      </Field>
      <Field label={tr('Вид')}>
        <Sel value={c.look} options={Object.entries(CHEST_LOOK) as [ChestType['look'], string][]} onChange={(v) => upd({ look: v })} />
      </Field>
      <Field label={tr('Таблица добычи')}>
        <Sel value={c.lootTableId || ''} options={lootOpts} empty={tr('— пусто —')} onChange={(v) => upd({ lootTableId: v || undefined })} />
      </Field>
      <Field label={tr('Опыт')}>
        <Num value={c.xp} onChange={(v) => upd({ xp: v })} className="w-14" />
      </Field>
      <div className="ml-auto">
        <Del onClick={del} />
      </div>
    </div>
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <Field label={tr('🔑 Нужен ключ')}>
        <Sel value={c.keyItemId || ''} options={itemOpts} empty={tr('— нет —')} onChange={(v) => upd({ keyItemId: v || undefined })} />
      </Field>
      {c.keyItemId && <Check checked={c.keyConsumed} onChange={(v) => upd({ keyConsumed: v })} label={tr('Ключ тратится')} />}
      <Field label={tr('Мин. уровень')}>
        <Num value={c.minLevel} onChange={(v) => upd({ minLevel: v || undefined })} className="w-14" />
      </Field>
      <Check checked={c.respawns} onChange={(v) => upd({ respawns: v })} label={tr('Пополняется')} />
    </div>
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <Field label={tr('💥 Ловушка %')}>
        <Num value={c.trapChance} onChange={(v) => upd({ trapChance: v || undefined })} className="w-14" />
      </Field>
      {!!c.trapChance && (
        <>
          <Field label={tr('Урон')}>
            <Num value={c.trapDamage} onChange={(v) => upd({ trapDamage: v })} className="w-14" />
          </Field>
          <Field label={tr('Эффект')}>
            <Sel value={c.trapStatusId || ''} options={statusOpts} empty="—" onChange={(v) => upd({ trapStatusId: v || undefined })} />
          </Field>
        </>
      )}
      <Field label={tr('👄 Мимик (враг)')}>
        <Sel value={c.mimicEnemyId || ''} options={enemyOpts} empty={tr('— нет —')} onChange={(v) => upd({ mimicEnemyId: v || undefined })} />
      </Field>
      {c.mimicEnemyId && (
        <Field label={tr('Шанс %')}>
          <Num value={c.mimicChance ?? 100} onChange={(v) => upd({ mimicChance: v })} className="w-14" />
        </Field>
      )}
    </div>
  </div>
);

// ─────────────────────────────── Loot table ───────────────────────────────
const LootEditor: React.FC<{ lt: LootTable; upd: (p: Partial<LootTable>) => void; del: () => void; itemOpts: [string, string][]; varOpts: [string, string][]; rules: GameRules; items: { id: string; name: string; icon: string }[] }> = ({ lt, upd, del, itemOpts, varOpts, rules, items }) => {
  const [sample, setSample] = useState<string>('');
  const updE = (id: string, p: Partial<LootTable['entries'][number]>) => upd({ entries: lt.entries.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <div className="rounded-xl border border-[#242d3d] bg-[#101520] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={tr('Название')}>
          <Txt value={lt.name} onChange={(v) => upd({ name: v })} className="w-44" />
        </Field>
        <Field label={tr('Режим')}>
          <Sel value={lt.mode} options={[['all', tr('Каждая запись по шансу')], ['weighted', tr('По весу')]]} onChange={(v) => upd({ mode: v })} />
        </Field>
        <Field label={tr('Бросков')}>
          <Num value={lt.rolls} min={1} onChange={(v) => upd({ rolls: Math.max(1, v) })} className="w-14" />
        </Field>
        <button
          onClick={() => {
            const rt = new LogicRuntime(rules, { container: () => null, items: () => items, characters: () => [], getVar: () => undefined, setVar: () => {}, toast: () => {} }, { level: 1, xp: 0, gold: 0, statPoints: 0, bonus: {}, members: [], bag: {}, once: {}, chests: {}, stock: {}, steps: 0, kills: {} });
            const l = rt.rollLoot(lt.id);
            const parts = [l.gold ? `🪙${l.gold}` : '', l.xp ? `✨${l.xp}` : '', ...Object.entries(l.items).map(([id, n]) => `${items.find((i) => i.id === id)?.icon || '📦'}×${n}`)].filter(Boolean);
            setSample(parts.join('  ') || tr('ничего'));
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] px-2 py-1 text-xs text-slate-300 hover:border-[#2ce8f5]"
        >
          <Coins className="h-3.5 w-3.5" /> {' '}{tr('Пробный бросок')}
        </button>
        {sample && <span className="text-xs text-amber-200">{sample}</span>}
        <div className="ml-auto">
          <Del onClick={del} />
        </div>
      </div>
      <div className="mt-2 space-y-1">
        {lt.entries.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-1">
            <Sel value={e.kind} options={[['item', tr('Предмет')], ['gold', tr('Золото')], ['xp', tr('Опыт')], ['var', tr('Переменная')]]} onChange={(v) => updE(e.id, { kind: v })} />
            {e.kind === 'item' && <Sel value={e.itemId || ''} options={itemOpts} empty="—" onChange={(v) => updE(e.id, { itemId: v })} />}
            {e.kind === 'var' && <Sel value={e.varId || ''} options={varOpts} empty="—" onChange={(v) => updE(e.id, { varId: v })} />}
            <span className="text-[11px] text-slate-500">{tr('кол-во')}</span>
            <Num value={e.min} onChange={(v) => updE(e.id, { min: v })} className="w-14" />
            <span className="text-slate-500">–</span>
            <Num value={e.max} onChange={(v) => updE(e.id, { max: v })} className="w-14" />
            <span className="text-[11px] text-slate-500">{lt.mode === 'weighted' ? tr('вес') : tr('шанс %')}</span>
            <Num value={e.chance} onChange={(v) => updE(e.id, { chance: v })} className="w-14" />
            <Del onClick={() => upd({ entries: lt.entries.filter((x) => x.id !== e.id) })} />
          </div>
        ))}
        <button onClick={() => upd({ entries: [...lt.entries, { id: uid('le'), kind: 'item', itemId: itemOpts[0]?.[0], min: 1, max: 1, chance: 50 }] })} className="text-[11px] text-[#2ce8f5]">
          {tr('+ запись')}
        </button>
      </div>
    </div>
  );
};

// ─────────────────────────────── Items ───────────────────────────────
const ItemsTab: React.FC<{ rules: GameRules; setR: (fn: (r: GameRules) => GameRules) => void; items: { id: string; name: string; icon: string; description?: string }[]; statOpts: [string, string][]; statusOpts: [string, string][]; skillOpts: [string, string][] }> = ({ rules, setR, items, statOpts, statusOpts, skillOpts }) => {
  const get = (id: string): ItemRules => rules.items.find((i) => i.itemId === id) || { itemId: id, kind: 'key', price: 0 };
  const upd = (id: string, p: Partial<ItemRules>) =>
    setR((r) => {
      const ex = r.items.find((i) => i.itemId === id);
      return { ...r, items: ex ? r.items.map((i) => (i.itemId === id ? { ...i, ...p } : i)) : [...r.items, { itemId: id, kind: 'key', price: 0, ...p }] };
    });
  return (
    <Card title={tr('Игровые свойства предметов')}>
      <p className="mb-3 text-[11px] text-slate-400">
        {tr('Предметы создаются на странице «Инвентарь и флаги» (плюс стандартные: зелья, эфир, эликсир, ключ, меч, кольчуга, бомба). Здесь задаётся, что они делают: расходники лечат/снимают эффекты/наносят урон, экипировка даёт бонусы к характеристикам, сопротивления и навыки.')}
      </p>
      <div className="space-y-2">
        {items.map((it) => {
          const ir = get(it.id);
          return (
            <div key={it.id} className="rounded-xl border border-[#242d3d] bg-[#101520] p-3">
              <div className="flex flex-wrap items-end gap-2">
                <span className="w-44 truncate text-sm text-white">
                  {it.icon} {it.name}
                  {it.id.startsWith('__') && <span className="ml-1 text-[9px] text-slate-500">{tr('стандарт')}</span>}
                </span>
                <Field label={tr('Тип')}>
                  <Sel value={ir.kind} options={[['consumable', tr('Расходник')], ['equipment', tr('Экипировка')], ['key', tr('Ключевой')], ['material', tr('Материал')]]} onChange={(v) => upd(it.id, { kind: v })} />
                </Field>
                <Field label={tr('Цена')}>
                  <Num value={ir.price} onChange={(v) => upd(it.id, { price: v })} className="w-16" />
                </Field>
                {ir.kind === 'consumable' && (
                  <>
                    <Field label="+HP">
                      <Num value={ir.healHp} onChange={(v) => upd(it.id, { healHp: v || undefined })} className="w-14" />
                    </Field>
                    <Field label="+HP %">
                      <Num value={ir.healHpPercent} onChange={(v) => upd(it.id, { healHpPercent: v || undefined })} className="w-14" />
                    </Field>
                    <Field label="+MP">
                      <Num value={ir.healMp} onChange={(v) => upd(it.id, { healMp: v || undefined })} className="w-14" />
                    </Field>
                    <Field label={tr('Урон (бросок)')}>
                      <Num value={ir.damage} onChange={(v) => upd(it.id, { damage: v || undefined })} className="w-14" />
                    </Field>
                    {!!ir.damage && (
                      <Field label={tr('Стихия')}>
                        <Sel value={ir.element || 'physical'} options={ELEMENTS.map((e) => [e, `${ELEMENT_ICONS[e]} ${ELEMENT_NAMES[e]}`])} onChange={(v) => upd(it.id, { element: v })} />
                      </Field>
                    )}
                    <Field label={tr('Накладывает')}>
                      <Sel value={ir.applyStatusId || ''} options={statusOpts} empty="—" onChange={(v) => upd(it.id, { applyStatusId: v || undefined })} />
                    </Field>
                    <Check checked={ir.usableInBattle !== false} onChange={(v) => upd(it.id, { usableInBattle: v })} label={tr('В бою')} />
                    <Check checked={ir.usableOnMap !== false} onChange={(v) => upd(it.id, { usableOnMap: v })} label={tr('На карте')} />
                  </>
                )}
                {ir.kind === 'equipment' && (
                  <Field label={tr('Слот')}>
                    <Sel value={ir.slot || 'weapon'} options={[['weapon', tr('Оружие')], ['shield', tr('Щит')], ['head', tr('Голова')], ['body', tr('Тело')], ['accessory', tr('Аксессуар')]]} onChange={(v) => upd(it.id, { slot: v })} />
                  </Field>
                )}
              </div>
              {ir.kind === 'consumable' && (
                <div className="mt-2">
                  <Field label={tr('Снимает эффекты')}>
                    <Chips value={ir.cureStatusIds || []} options={statusOpts} onChange={(v) => upd(it.id, { cureStatusIds: v })} />
                  </Field>
                </div>
              )}
              {ir.kind === 'equipment' && (
                <div className="mt-2 grid gap-2 md:grid-cols-3">
                  <Field label={tr('Бонусы к характеристикам')}>
                    <div className="space-y-1">
                      {(ir.statMods || []).map((m, i) => (
                        <div key={i} className="flex items-center gap-1">
                          <Sel value={m.stat} options={statOpts} onChange={(v) => upd(it.id, { statMods: (ir.statMods || []).map((x, j) => (j === i ? { ...x, stat: v } : x)) })} />
                          <Sel value={m.op} options={[['add', '+'], ['mul', '×']]} onChange={(v) => upd(it.id, { statMods: (ir.statMods || []).map((x, j) => (j === i ? { ...x, op: v } : x)) })} className="w-14" />
                          <Num value={m.value} step={0.1} onChange={(v) => upd(it.id, { statMods: (ir.statMods || []).map((x, j) => (j === i ? { ...x, value: v } : x)) })} className="w-16" />
                          <Del onClick={() => upd(it.id, { statMods: (ir.statMods || []).filter((_, j) => j !== i) })} />
                        </div>
                      ))}
                      <button onClick={() => upd(it.id, { statMods: [...(ir.statMods || []), { stat: 'atk', op: 'add', value: 3 }] })} className="text-[11px] normal-case text-[#2ce8f5]">
                        {tr('+ бонус')}
                      </button>
                    </div>
                  </Field>
                  <Field label={tr('Сопротивления стихиям (множитель)')}>
                    <div className="flex flex-wrap gap-1">
                      {ELEMENTS.map((e) => (
                        <span key={e} className="flex items-center gap-0.5 text-[11px] normal-case text-slate-300">
                          {ELEMENT_ICONS[e]}
                          <input type="number" step={0.25} value={ir.elementMods?.[e] ?? 1} onChange={(ev) => upd(it.id, { elementMods: { ...(ir.elementMods || {}), [e]: Number(ev.target.value) } })} className={`${inputCls} w-14`} />
                        </span>
                      ))}
                    </div>
                  </Field>
                  <Field label={tr('Даёт навыки')}>
                    <Chips value={ir.grantSkillIds || []} options={skillOpts} onChange={(v) => upd(it.id, { grantSkillIds: v })} />
                  </Field>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
};

// ─────────────────────────────── Shop ───────────────────────────────
const ShopEditor: React.FC<{ sh: ShopDef; upd: (p: Partial<ShopDef>) => void; del: () => void; itemOpts: [string, string][]; rules: GameRules }> = ({ sh, upd, del, itemOpts, rules }) => {
  const updE = (id: string, p: Partial<ShopDef['entries'][number]>) => upd({ entries: sh.entries.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <div className="rounded-xl border border-[#242d3d] bg-[#101520] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field label={tr('Название')}>
          <Txt value={sh.name} onChange={(v) => upd({ name: v })} className="w-44" />
        </Field>
        <Field label={tr('Приветствие')}>
          <Txt value={sh.greeting} onChange={(v) => upd({ greeting: v })} className="w-64" />
        </Field>
        <Field label={tr('Скупка, % цены')}>
          <Num value={sh.sellRate} onChange={(v) => upd({ sellRate: v })} className="w-16" />
        </Field>
        <div className="ml-auto">
          <Del onClick={del} />
        </div>
      </div>
      <div className="mt-2 space-y-1">
        {sh.entries.map((e) => (
          <div key={e.id} className="flex items-center gap-1">
            <Sel value={e.itemId} options={itemOpts} onChange={(v) => updE(e.id, { itemId: v, price: rules.items.find((i) => i.itemId === v)?.price ?? e.price })} />
            <span className="text-[11px] text-slate-500">{tr('цена')}</span>
            <Num value={e.price} onChange={(v) => updE(e.id, { price: v })} className="w-16" />
            <span className="text-[11px] text-slate-500">{tr('в наличии (пусто = ∞)')}</span>
            <input type="number" value={e.stock ?? ''} onChange={(ev) => updE(e.id, { stock: ev.target.value === '' ? undefined : Number(ev.target.value) })} className={`${inputCls} w-16`} />
            <Del onClick={() => upd({ entries: sh.entries.filter((x) => x.id !== e.id) })} />
          </div>
        ))}
        <button onClick={() => upd({ entries: [...sh.entries, { id: uid('se'), itemId: itemOpts[0]?.[0] || '', price: 10 }] })} className="text-[11px] text-[#2ce8f5]">
          {tr('+ товар')}
        </button>
      </div>
    </div>
  );
};

// ─────────────────────────────── Party ───────────────────────────────
const PartyTab: React.FC<{ project: GameProject; rules: GameRules; setR: (fn: (r: GameRules) => GameRules) => void; statOpts: [string, string][]; skillOpts: [string, string][]; items: { id: string; name: string; icon: string }[] }> = ({ project, rules, setR, statOpts, skillOpts, items }) => {
  const get = (id: string) => rules.characters.find((c) => c.characterId === id) || { characterId: id, level: 1, statOverrides: {}, skillIds: [] };
  const upd = (id: string, p: Partial<GameRules['characters'][number]>) =>
    setR((r) => {
      const ex = r.characters.find((c) => c.characterId === id);
      return { ...r, characters: ex ? r.characters.map((c) => (c.characterId === id ? { ...c, ...p } : c)) : [...r.characters, { characterId: id, level: 1, statOverrides: {}, skillIds: [], ...p }] };
    });
  const equipOpts = (slot: string): [string, string][] => items.filter((i) => rules.items.find((r) => r.itemId === i.id && r.kind === 'equipment' && (r.slot || 'weapon') === slot)).map((i) => [i.id, `${i.icon} ${i.name}`]);
  return (
    <Card title={tr('Персонажи: стартовые параметры и отряд')}>
      <p className="mb-3 text-[11px] text-slate-400">{tr('Главный герой всегда в отряде (до 4 участников). Пустое поле характеристики = общее значение со вкладки «Характеристики».')}</p>
      <div className="space-y-3">
        {project.characters.map((ch) => {
          const cr = get(ch.id);
          return (
            <div key={ch.id} className="rounded-xl border border-[#242d3d] bg-[#101520] p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-2">
                  {(ch.faceImageDataUrl || ch.customImageDataUrl) && <img src={ch.faceImageDataUrl || ch.customImageDataUrl} className="h-10 w-10 rounded-lg object-cover" />}
                  <div>
                    <div className="text-sm font-bold text-white">{ch.name}</div>
                    <div className="text-[10px] text-slate-500">{ch.isPlayer ? tr('Главный герой') : ch.role}</div>
                  </div>
                </div>
                {!ch.isPlayer && <Check checked={cr.inParty} onChange={(v) => upd(ch.id, { inParty: v })} label={tr('В отряде')} />}
                {ch.isPlayer && (
                  <Field label={tr('Стартовый уровень')}>
                    <Num value={cr.level} min={1} onChange={(v) => upd(ch.id, { level: Math.max(1, v) })} className="w-14" />
                  </Field>
                )}
              </div>
              {(ch.isPlayer || cr.inParty) && (
                <>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {statOpts.map(([id, label]) => (
                      <Field key={id} label={label}>
                        <input type="number" value={cr.statOverrides[id] ?? ''} placeholder={String(rules.stats.find((s) => s.id === id)?.base ?? '')} onChange={(e) => upd(ch.id, { statOverrides: { ...cr.statOverrides, [id]: e.target.value === '' ? (undefined as unknown as number) : Number(e.target.value) } })} className={`${inputCls} w-16`} />
                      </Field>
                    ))}
                  </div>
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    <Field label={tr('Стартовые навыки')}>
                      <Chips value={cr.skillIds} options={skillOpts} onChange={(v) => upd(ch.id, { skillIds: v })} />
                    </Field>
                    <Field label={tr('Стартовая экипировка')}>
                      <div className="flex flex-wrap gap-1">
                        {(['weapon', 'shield', 'head', 'body', 'accessory'] as const).map((sl) => (
                          <Sel key={sl} value={cr.equipment?.[sl] || ''} options={equipOpts(sl)} empty={{ weapon: tr('Оружие —'), shield: tr('Щит —'), head: tr('Голова —'), body: tr('Тело —'), accessory: tr('Аксессуар —') }[sl]} onChange={(v) => upd(ch.id, { equipment: { ...(cr.equipment || {}), [sl]: v || undefined } })} />
                        ))}
                      </div>
                    </Field>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
};

// ─────────────────────────────── Rule ───────────────────────────────
type RuleOpts = Record<'statOpts' | 'statusOpts' | 'skillOpts' | 'enemyOpts' | 'itemOpts' | 'varOpts' | 'sceneOpts' | 'nodeOpts' | 'chestOpts' | 'shopOpts' | 'triggerOpts', [string, string][]>;
const RuleEditor: React.FC<{ r: LogicRule; upd: (p: Partial<LogicRule>) => void; del: () => void; o: RuleOpts }> = ({ r, upd, del, o }) => {
  const evRefOpts: [string, string][] | null =
    r.event === 'enemy_defeated' ? o.enemyOpts : r.event === 'scene_entered' ? o.sceneOpts : r.event === 'trigger_fired' ? o.triggerOpts : r.event === 'chest_opened' ? o.chestOpts : r.event === 'item_obtained' || r.event === 'item_used' ? o.itemOpts : r.event === 'var_changed' ? o.varOpts : null;
  const condRefOpts = (k: RuleCondition['kind']) => (k === 'var' ? o.varOpts : k === 'has_item' ? o.itemOpts : k === 'stat' ? o.statOpts : k === 'status' ? o.statusOpts : k === 'scene' ? o.sceneOpts : null);
  const actRefOpts = (k: RuleAction['kind']) =>
    k === 'give_item' || k === 'remove_item' ? o.itemOpts : k === 'set_var' || k === 'add_var' ? o.varOpts : k === 'apply_status' || k === 'cure_status' ? o.statusOpts : k === 'learn_skill' ? o.skillOpts : k === 'stat_bonus' ? o.statOpts : k === 'open_shop' ? o.shopOpts : k === 'goto_node' ? o.nodeOpts : k === 'teleport' ? o.sceneOpts : null;
  const needsAmount = (k: RuleAction['kind']) => ['give_xp', 'give_gold', 'give_item', 'remove_item', 'add_var', 'heal', 'damage', 'restore_mp', 'stat_bonus'].includes(k);
  const updC = (id: string, p: Partial<RuleCondition>) => upd({ conditions: r.conditions.map((c) => (c.id === id ? { ...c, ...p } : c)) });
  const updA = (id: string, p: Partial<RuleAction>) => upd({ actions: r.actions.map((c) => (c.id === id ? { ...c, ...p } : c)) });
  return (
    <div className={`rounded-xl border border-[#242d3d] bg-[#101520] p-3 ${r.enabled ? '' : 'opacity-50'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <input type="checkbox" checked={r.enabled} onChange={(e) => upd({ enabled: e.target.checked })} />
        <Txt value={r.name} onChange={(v) => upd({ name: v })} className="w-64 font-semibold" />
        <Check checked={r.once} onChange={(v) => upd({ once: v })} label={tr('Один раз за игру')} />
        <div className="ml-auto">
          <Del onClick={del} />
        </div>
      </div>
      <div className="mt-2 grid gap-2 lg:grid-cols-3">
        <div className="rounded-lg bg-[#0b0f17] p-2">
          <div className="mb-1 text-[10px] font-bold uppercase text-sky-300">{tr('Когда')}</div>
          <Sel value={r.event} options={Object.entries(RULE_EVENTS) as [LogicRule['event'], string][]} onChange={(v) => upd({ event: v, eventRef: undefined })} className="w-full" />
          {r.event === 'hp_below' ? (
            <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
              {tr('порог %')}{' '} <Num value={Number(r.eventRef || 30)} onChange={(v) => upd({ eventRef: String(v) })} className="w-16" />
            </div>
          ) : r.event === 'level_up' ? (
            <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
              {tr('уровень (пусто = любой)')}{' '} <Txt value={r.eventRef} onChange={(v) => upd({ eventRef: v || undefined })} className="w-16" />
            </div>
          ) : evRefOpts ? (
            <Sel value={r.eventRef || ''} options={evRefOpts} empty={tr('— любой —')} onChange={(v) => upd({ eventRef: v || undefined })} className="mt-1 w-full" />
          ) : null}
        </div>
        <div className="rounded-lg bg-[#0b0f17] p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase text-amber-300">
            {tr('Если')}
            {r.conditions.length > 1 && <Sel value={r.match} options={[['all', tr('все условия')], ['any', tr('любое условие')]]} onChange={(v) => upd({ match: v })} />}
          </div>
          <div className="space-y-1">
            {r.conditions.map((c) => {
              const refs = condRefOpts(c.kind);
              return (
                <div key={c.id} className="flex flex-wrap items-center gap-1">
                  <Sel value={c.kind} options={Object.entries(COND_KINDS) as [RuleCondition['kind'], string][]} onChange={(v) => updC(c.id, { kind: v, ref: undefined, op: v === 'has_item' || v === 'status' ? 'has' : 'gte' })} />
                  {refs && <Sel value={c.ref || ''} options={refs} empty="—" onChange={(v) => updC(c.id, { ref: v })} />}
                  {c.kind === 'has_item' || c.kind === 'status' ? (
                    <Sel value={c.op} options={[['has', tr('есть')], ['not', tr('нет')]]} onChange={(v) => updC(c.id, { op: v })} />
                  ) : c.kind === 'chance' || c.kind === 'scene' ? null : (
                    <Sel value={c.op} options={(Object.entries(OPS) as [RuleCondition['op'], string][]).filter(([k]) => k !== 'has' && k !== 'not')} onChange={(v) => updC(c.id, { op: v })} className="w-14" />
                  )}
                  {c.kind !== 'status' && c.kind !== 'scene' && <Txt value={c.value} onChange={(v) => updC(c.id, { value: v })} className="w-16" />}
                  <Del onClick={() => upd({ conditions: r.conditions.filter((x) => x.id !== c.id) })} />
                </div>
              );
            })}
            <button onClick={() => upd({ conditions: [...r.conditions, { id: uid('c'), kind: 'level', op: 'gte', value: '1' }] })} className="text-[11px] text-[#2ce8f5]">
              {tr('+ условие')}{' '} {r.conditions.length ? '' : tr('(без условий — всегда)')}
            </button>
          </div>
        </div>
        <div className="rounded-lg bg-[#0b0f17] p-2">
          <div className="mb-1 text-[10px] font-bold uppercase text-emerald-300">{tr('То')}</div>
          <div className="space-y-1">
            {r.actions.map((a) => {
              const refs = actRefOpts(a.kind);
              return (
                <div key={a.id} className="flex flex-wrap items-center gap-1">
                  <Sel value={a.kind} options={Object.entries(ACTION_KINDS) as [RuleAction['kind'], string][]} onChange={(v) => updA(a.id, { kind: v, ref: undefined })} />
                  {refs && <Sel value={a.ref || ''} options={refs} empty="—" onChange={(v) => updA(a.id, { ref: v })} />}
                  {a.kind === 'start_battle' && (
                    <>
                      <Chips value={(a.ref || '').split(',').filter(Boolean)} options={o.enemyOpts} onChange={(v) => updA(a.id, { ref: v.join(',') })} />
                      <Sel value={a.value || ''} options={o.nodeOpts} empty={tr('после победы —')} onChange={(v) => updA(a.id, { value: v || undefined })} />
                    </>
                  )}
                  {needsAmount(a.kind) && <Num value={a.amount} onChange={(v) => updA(a.id, { amount: v })} className="w-16" />}
                  {(a.kind === 'message' || a.kind === 'set_var') && <Txt value={a.value} onChange={(v) => updA(a.id, { value: v })} className="w-40" placeholder={a.kind === 'message' ? tr('текст') : tr('значение')} />}
                  <Del onClick={() => upd({ actions: r.actions.filter((x) => x.id !== a.id) })} />
                </div>
              );
            })}
            <button onClick={() => upd({ actions: [...r.actions, { id: uid('a'), kind: 'give_xp', amount: 10 }] })} className="text-[11px] text-[#2ce8f5]">
              {tr('+ действие')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────── Combat ───────────────────────────────
const CombatTab: React.FC<{ rules: GameRules; setR: (fn: (r: GameRules) => GameRules) => void; enemyOpts: [string, string][] }> = ({ rules, setR, enemyOpts }) => {
  const c = rules.combat;
  const set = (p: Partial<GameRules['combat']>) => setR((r) => ({ ...r, combat: { ...r.combat, ...p } }));
  const ex = { atk: 20, def: 10 };
  const formulaPreview = c.formula === 'ratio' ? Math.round(ex.atk * (100 / (100 + ex.def * 3))) : c.formula === 'flat' ? ex.atk - ex.def : Math.round(ex.atk - ex.def / 2);
  return (
    <>
      <Card title={tr('Формула урона и защиты')}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={tr('Формула')}>
            <Sel
              value={c.formula}
              options={[
                ['classic', tr('Классика: Сила − Защита/2')],
                ['ratio', tr('Процентная: Сила × 100/(100+3×Защита)')],
                ['flat', tr('Жёсткая: Сила − Защита')],
              ]}
              onChange={(v) => set({ formula: v })}
            />
          </Field>
          <Field label={tr('Базовый крит %')}>
            <Num value={c.baseCrit} onChange={(v) => set({ baseCrit: v })} className="w-16" />
          </Field>
          <Field label={tr('Множитель крита')}>
            <Num value={c.critMultiplier} step={0.05} onChange={(v) => set({ critMultiplier: v })} className="w-16" />
          </Field>
          <Field label={tr('Урон в защите %')} hint={tr('Какой % урона проходит, когда персонаж в стойке «Защита»')}>
            <Num value={c.guardReduction} onChange={(v) => set({ guardReduction: v })} className="w-16" />
          </Field>
          <Field label={tr('MP за защиту')}>
            <Num value={c.guardMpRegen} onChange={(v) => set({ guardMpRegen: v })} className="w-16" />
          </Field>
          <Field label={tr('Мин. урон')}>
            <Num value={c.minDamage} onChange={(v) => set({ minDamage: v })} className="w-16" />
          </Field>
        </div>
        <p className="mt-3 text-[11px] text-slate-400">
          {tr('Пример: Атака 20 против Защиты 10 →')}{' '} <b className="text-white">{formulaPreview}</b> {tr('урона')} ({tr('в защите')}: {Math.round((formulaPreview * c.guardReduction) / 100)}, {tr('крит')}: {Math.round(formulaPreview * c.critMultiplier)}). {tr('Магия использует Магию против Сопротивления. Точность снижается, если цель быстрее; удача повышает шанс крита и добычи.')}
        </p>
      </Card>
      <Card title={tr('Ход боя, побег и поражение')}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={tr('Шанс побега %')}>
            <Num value={c.fleeChance} onChange={(v) => set({ fleeChance: v })} className="w-16" />
          </Field>
          <Field label={tr('Темп (мс)')}>
            <Num value={c.pace} step={50} onChange={(v) => set({ pace: v })} className="w-20" />
          </Field>
          <Field label={tr('При поражении')}>
            <Sel value={c.onDefeat} options={[['respawn', tr('Возрождение на старте')], ['lose_gold', tr('Потеря золота + возрождение')], ['game_over', tr('Конец игры')]]} onChange={(v) => set({ onDefeat: v })} />
          </Field>
          {c.onDefeat === 'lose_gold' && (
            <Field label={tr('Потеря золота %')}>
              <Num value={c.defeatGoldLossPercent} onChange={(v) => set({ defeatGoldLossPercent: v })} className="w-16" />
            </Field>
          )}
          <Field label={tr('Фон боя')}>
            <Sel value={c.battleBackground} options={[['scene', tr('Текущая сцена')], ['dark', tr('Тёмный')], ['forest', tr('Лес')], ['castle', tr('Замок')]]} onChange={(v) => set({ battleBackground: v })} />
          </Field>
          <Check checked={c.showDamageNumbers} onChange={(v) => set({ showDamageNumbers: v })} label={tr('Всплывающие цифры урона')} />
        </div>
      </Card>
      <Card title={tr('Валюта и случайные встречи')}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={tr('Валюта')}>
            <Txt value={c.currencyName} onChange={(v) => set({ currencyName: v })} className="w-28" />
          </Field>
          <Field label={tr('Иконка')}>
            <Txt value={c.currencyIcon} onChange={(v) => set({ currencyIcon: v })} className="w-12 text-center" />
          </Field>
          <Field label={tr('Стартовое золото')}>
            <Num value={rules.startGold} onChange={(v) => setR((r) => ({ ...r, startGold: v }))} />
          </Field>
          <Field label={tr('Шанс встречи на траве, % за шаг')}>
            <Num value={c.encounterRate} step={0.5} onChange={(v) => set({ encounterRate: v })} className="w-16" />
          </Field>
        </div>
        <div className="mt-2">
          <Field label={tr('Кто встречается')}>
            <Chips value={c.encounterEnemyIds} options={enemyOpts} onChange={(v) => set({ encounterEnemyIds: v })} />
          </Field>
        </div>
      </Card>
    </>
  );
};

export default GameLogicPanel;
