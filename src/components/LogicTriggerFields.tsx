import { getUiLang as __uiLang } from '../i18n/extra';
import React from 'react';
import type { GameProject, MapTrigger, MapTriggerType } from '../types/game';
import { logicItemList, projectRules } from '../logic/project';
import { tr as trRu } from '../i18n/ruDict';
import { tl } from '../i18n/extra';


/** All trigger types with labels, colors and the badge glyph shown on the map. */
export function triggerTypeList(t: { navPlot: string; triggerTypePortal: string; triggerTypeDialogue: string; triggerTypeChest: string }) {
  return [
    { type: 'portal', label: t.triggerTypePortal, color: 'text-violet-300', bg: 'bg-violet-500 text-white', glyph: 'P' },
    { type: 'proximity_dialogue', label: t.triggerTypeDialogue, color: 'text-emerald-300', bg: 'bg-emerald-400 text-slate-950', glyph: '!' },
    { type: 'pickup_chest', label: t.triggerTypeChest, color: 'text-[#fee761]', bg: 'bg-[#feae34] text-slate-950', glyph: '★' },
    { type: 'battle', label: tl('⚔ Бой (атака врагов)', '⚔ Battle'), color: 'text-rose-300', bg: 'bg-rose-500 text-white', glyph: '⚔' },
    { type: 'trap', label: tl('💥 Ловушка (урон/дебафф)', '💥 Trap'), color: 'text-orange-300', bg: 'bg-orange-500 text-white', glyph: '✖' },
    { type: 'guard_shrine', label: tl('🛡 Святилище защиты (бафф)', '🛡 Guard shrine'), color: 'text-sky-300', bg: 'bg-sky-500 text-white', glyph: '◆' },
    { type: 'heal_zone', label: tl('💚 Лечебная зона', '💚 Healing spot'), color: 'text-green-300', bg: 'bg-green-500 text-white', glyph: '+' },
    { type: 'status_zone', label: tl('✨ Зона эффекта (бафф/дебафф)', '✨ Status zone'), color: 'text-fuchsia-300', bg: 'bg-fuchsia-500 text-white', glyph: '✦' },
    { type: 'logic_chest', label: tl('📦 Сундук (логика, добыча)', '📦 Chest (loot)'), color: 'text-amber-300', bg: 'bg-amber-500 text-slate-950', glyph: '▣' },
    { type: 'shop', label: tl('🏪 Магазин', '🏪 Shop'), color: 'text-teal-300', bg: 'bg-teal-500 text-white', glyph: '$' },
    { type: 'reward', label: tl('🎁 Награда (опыт/золото)', '🎁 Reward'), color: 'text-yellow-200', bg: 'bg-yellow-400 text-slate-950', glyph: '✚' },
    { type: 'logic_event', label: tl('⚙ Событие логики (правила)', '⚙ Logic event'), color: 'text-slate-300', bg: 'bg-slate-400 text-slate-950', glyph: '⚙' },
  ] as { type: MapTriggerType; label: string; color: string; bg: string; glyph: string }[];
}

export const LOGIC_TRIGGER_TYPES: MapTriggerType[] = ['battle', 'trap', 'guard_shrine', 'heal_zone', 'status_zone', 'logic_chest', 'shop', 'reward', 'logic_event'];

const cls = 'w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white';
const numCls = 'w-full rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-white';

/** Extra fields for game-logic trigger types (rendered under the type select in the scene editor). */
export const LogicTriggerFields: React.FC<{ project: GameProject; tr: MapTrigger; onChange: (patch: Partial<MapTrigger>) => void; onOpenLogic?: () => void }> = ({ project, tr, onChange }) => {
  if (!LOGIC_TRIGGER_TYPES.includes(tr.type)) return null;
  const rules = projectRules(project, __uiLang());
  const items = logicItemList(project, __uiLang());
  const L = (label: string, el: React.ReactNode) => (
    <label className="block space-y-0.5">
      <span className="text-[9px] uppercase tracking-wide text-slate-500">{label}</span>
      {el}
    </label>
  );
  const statusSel = (filter?: 'buff' | 'debuff') => (
    <select value={tr.statusId || ''} onChange={(e) => onChange({ statusId: e.target.value || undefined })} className={cls}>
      <option value="">—</option>
      {rules.statuses
        .filter((s) => !filter || s.kind === filter)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.icon} {s.name}
          </option>
        ))}
    </select>
  );
  const enemies = tr.enemyIds || [];
  return (
    <div className="space-y-1.5 rounded-lg border border-dashed border-[#2ce8f5]/25 p-2">
      {!rules.enabled && <div className="text-[10px] text-amber-300">{trRu('Логика игры выключена — включите её на странице «Логика игры».')}</div>}

      {tr.type === 'battle' && (
        <>
          {L(
            trRu('Враги (клик — добавить, ещё клик по метке — убрать)'),
            <div className="flex flex-wrap gap-1">
              {rules.enemies.map((e) => (
                <button key={e.id} onClick={() => onChange({ enemyIds: enemies.length < 5 ? [...enemies, e.id] : enemies })} className="rounded border border-[#242d3d] px-1 text-[10px] text-slate-300 hover:border-rose-400">
                  +{e.icon}
                  {e.name}
                </button>
              ))}
            </div>,
          )}
          <div className="flex flex-wrap gap-1">
            {enemies.map((id, i) => {
              const e = rules.enemies.find((x) => x.id === id);
              return (
                <button key={i} onClick={() => onChange({ enemyIds: enemies.filter((_, j) => j !== i) })} className="rounded bg-rose-500/20 px-1 text-[10px] text-rose-200">
                  {e?.icon} {e?.name || id} ✕
                </button>
              );
            })}
            {!enemies.length && <span className="text-[10px] text-rose-300">{trRu('Добавьте хотя бы одного врага')}</span>}
          </div>
          {L(
            trRu('Кто атакует первым'),
            <select value={tr.initiative || 'normal'} onChange={(e) => onChange({ initiative: e.target.value as MapTrigger['initiative'] })} className={cls}>
              <option value="normal">{trRu('По скорости (обычно)')}</option>
              <option value="ambush">{trRu('Засада — враги атакуют первыми')}</option>
              <option value="preemptive">{trRu('Внезапная атака — первым бьёт герой')}</option>
            </select>,
          )}
          {L(
            trRu('После победы → сцена сюжета'),
            <select value={tr.winNodeId || ''} onChange={(e) => onChange({ winNodeId: e.target.value || undefined })} className={cls}>
              <option value="">{trRu('— продолжить на карте —')}</option>
              {project.plotNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>,
          )}
          {L(
            trRu('После поражения → сцена сюжета'),
            <select value={tr.loseNodeId || ''} onChange={(e) => onChange({ loseNodeId: e.target.value || undefined })} className={cls}>
              <option value="">{trRu('— правило «При поражении» —')}</option>
              {project.plotNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>,
          )}
          <label className="flex items-center gap-2 text-[10px] text-slate-300">
            <input type="checkbox" checked={tr.canFlee !== false} onChange={(e) => onChange({ canFlee: e.target.checked })} /> {' '}{trRu('Можно сбежать')}
          </label>
        </>
      )}

      {tr.type === 'trap' && (
        <div className="grid grid-cols-2 gap-1.5">
          {L(trRu('Урон'), <input type="number" value={tr.amount ?? 10} onChange={(e) => onChange({ amount: Number(e.target.value) })} className={numCls} />)}
          {L(trRu('Дебафф'), statusSel('debuff'))}
        </div>
      )}

      {tr.type === 'heal_zone' && (
        <div className="grid grid-cols-2 gap-1.5">
          {L(trRu('HP (0 = полностью)'), <input type="number" value={tr.amount ?? 0} onChange={(e) => onChange({ amount: Number(e.target.value) })} className={numCls} />)}
          {L(trRu('Также бафф'), statusSel('buff'))}
        </div>
      )}

      {tr.type === 'guard_shrine' && L(trRu('Защитный бафф (пусто = «Броня»)'), statusSel('buff'))}
      {tr.type === 'status_zone' && L(trRu('Эффект'), statusSel())}

      {tr.type === 'logic_chest' && (
        <>
          {L(
            trRu('Тип сундука'),
            <select value={tr.chestTypeId || ''} onChange={(e) => onChange({ chestTypeId: e.target.value || undefined })} className={cls}>
              <option value="">—</option>
              {rules.chests.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.keyItemId ? ' 🔑' : ''}
                  {c.mimicEnemyId ? ' 👄' : ''}
                  {c.trapChance ? ' 💥' : ''}
                </option>
              ))}
            </select>,
          )}
        </>
      )}

      {tr.type === 'shop' &&
        L(
          trRu('Магазин'),
          <select value={tr.shopId || ''} onChange={(e) => onChange({ shopId: e.target.value || undefined })} className={cls}>
            <option value="">—</option>
            {rules.shops.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>,
        )}

      {tr.type === 'reward' && (
        <div className="grid grid-cols-2 gap-1.5">
          {L(trRu('Опыт'), <input type="number" value={tr.amount ?? 10} onChange={(e) => onChange({ amount: Number(e.target.value) })} className={numCls} />)}
          {L(trRu('Золото'), <input type="number" value={tr.gold ?? 0} onChange={(e) => onChange({ gold: Number(e.target.value) })} className={numCls} />)}
          <div className="col-span-2">
            {L(
              trRu('Предмет'),
              <select value={tr.rewardItemId || ''} onChange={(e) => onChange({ rewardItemId: e.target.value || undefined })} className={cls}>
                <option value="">—</option>
                {items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>,
            )}
          </div>
        </div>
      )}

      {tr.type === 'logic_event' && <div className="text-[10px] text-slate-400">{trRu('Запускает правила «Когда: Сработал триггер» со страницы «Логика игры» (фильтр — этот триггер).')}</div>}

      <div className="grid grid-cols-2 gap-1.5 border-t border-[#242d3d] pt-1.5">
        {L(trRu('Мин. уровень'), <input type="number" value={tr.minLevel ?? ''} placeholder="—" onChange={(e) => onChange({ minLevel: e.target.value ? Number(e.target.value) : undefined })} className={numCls} />)}
        {L(
          trRu('Нужен предмет'),
          <select value={tr.requireItemId || ''} onChange={(e) => onChange({ requireItemId: e.target.value || undefined })} className={cls}>
            <option value="">—</option>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>,
        )}
      </div>
      {tr.requireItemId && (
        <label className="flex items-center gap-2 text-[10px] text-slate-300">
          <input type="checkbox" checked={Boolean(tr.requireItemConsumed)} onChange={(e) => onChange({ requireItemConsumed: e.target.checked })} /> {' '}{trRu('Предмет тратится')}
        </label>
      )}
      {L(trRu('Сообщение при срабатывании'), <input value={tr.message || ''} onChange={(e) => onChange({ message: e.target.value || undefined })} className={cls} />)}
    </div>
  );
};
