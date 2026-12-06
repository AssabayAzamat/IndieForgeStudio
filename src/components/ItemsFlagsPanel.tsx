import React from 'react';
import { KeyRound, Package, Plus, Trash2, Variable } from 'lucide-react';
import type { GameItemDef, GameProject, StoryVariable } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { tl } from '../i18n/extra';

interface ItemsFlagsPanelProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
  onOpenLogic?: () => void;
}

const ITEM_ICONS = ['🗝️', '💎', '🧪', '📜', '🛡️', '⚔️', '🏮', '🧭'];

export const ItemsFlagsPanel: React.FC<ItemsFlagsPanelProps> = ({
  project,
  t,
  onUpdateProject,
  onOpenLogic,
}) => {
  const items = project.items || [];

  const addItem = () => {
    const newItem: GameItemDef = {
      id: `item_${Date.now()}`,
      name: `${tl('Предмет', 'Item')} ${items.length + 1}`,
      icon: '🗝️',
      description: tl('Квестовый предмет', 'Collectible quest item'),
      linkedFlagId: project.variables[0]?.id,
      isKeyItem: true,
    };
    onUpdateProject((p) => ({ ...p, items: [...(p.items || []), newItem] }));
  };

  const updateItem = (id: string, patch: Partial<GameItemDef>) => {
    onUpdateProject((p) => ({
      ...p,
      items: (p.items || []).map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const removeItem = (id: string) => {
    onUpdateProject((p) => ({
      ...p,
      items: (p.items || []).filter((it) => it.id !== id),
    }));
  };

  const addVariable = (type: StoryVariable['type'] = 'boolean') => {
    const n = project.variables.length + 1;
    const newVar: StoryVariable = {
      id: `var_${Date.now()}`,
      name: type === 'number' ? `${tl('Счётчик', 'Counter')}${n}` : type === 'text' ? `${tl('Текст', 'Text')}${n}` : `${tl('Флаг', 'Flag')}${n}`,
      type,
      initialValue: type === 'number' ? '0' : type === 'text' ? '' : 'false',
      description: '',
    };
    onUpdateProject((p) => ({ ...p, variables: [...p.variables, newVar] }));
  };

  const updateVariable = (id: string, patch: Partial<StoryVariable>) => {
    onUpdateProject((p) => ({
      ...p,
      variables: p.variables.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    }));
  };

  const removeVariable = (id: string) => {
    onUpdateProject((p) => ({
      ...p,
      variables: p.variables.filter((v) => v.id !== id),
    }));
  };

  const countFlagUsage = (varId: string): number => {
    let count = 0;
    project.plotNodes.forEach((n) => {
      if (n.variableId === varId) count++;
      (n.choices || []).forEach((c) => {
        if (c.conditionVarId === varId || c.effectVarId === varId) count++;
      });
    });
    project.scenes.forEach((s) => {
      s.npcs.forEach((n) => {
        if (n.conditionVarId === varId) count++;
      });
      (s.triggers || []).forEach((tr) => {
        if (tr.conditionVarId === varId || tr.rewardVarId === varId) count++;
      });
    });
    return count;
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 bg-[#0d1117]">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Items & Collectibles */}
        <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#2ce8f5]" />
              <h2 className="text-sm font-bold text-white">{t.itemsCatalogTitle}</h2>
            </div>
            <button
              onClick={addItem}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0099db] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.addItemBtn}
            </button>
          </div>

          <p data-items-hint="" className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            {tl('Здесь — сюжетные предметы: ключи, письма, артефакты. Их подбирают на карте и проверяют в условиях. Оружие, броня и зелья с характеристиками — в разделе', 'Story items live here: keys, letters, artifacts — picked up on the map and checked in conditions. Weapons, armor and potions with stats are in')}{' '}
            {onOpenLogic ? (
              <button onClick={onOpenLogic} className="text-[#2ce8f5] underline hover:brightness-125 cursor-pointer">
                {tl('«Логика игры → Предметы и экипировка»', '“Game Logic → Items & equipment”')}
              </button>
            ) : (
              tl('«Логика игры → Предметы и экипировка»', '“Game Logic → Items & equipment”')
            )}
            .
          </p>
          {items.length === 0 ? (
            <p className="text-xs text-slate-400">{t.itemsEmptyDesc}</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <select
                      value={item.icon}
                      onChange={(e) => updateItem(item.id, { icon: e.target.value })}
                      className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-base"
                    >
                      {ITEM_ICONS.map((ic) => (
                        <option key={ic} value={ic}>
                          {ic}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateItem(item.id, { name: e.target.value })}
                      className="flex-1 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 font-semibold text-white"
                    />
                    <button
                      onClick={() => removeItem(item.id)}
                      className="text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => updateItem(item.id, { description: e.target.value })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1 text-slate-300"
                  />

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#feae34] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.isKeyItem)}
                        onChange={(e) => updateItem(item.id, { isKeyItem: e.target.checked })}
                      />
                      <KeyRound className="h-3 w-3" />
                      {t.keyItemLabel}
                    </label>

                    <select
                      value={item.linkedFlagId || ''}
                      onChange={(e) =>
                        updateItem(item.id, { linkedFlagId: e.target.value || undefined })
                      }
                      className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-[#2ce8f5]"
                    >
                      <option value="">{t.linkedFlagLabel}: --</option>
                      {project.variables.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Story Flags & Variables */}
        <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Variable className="h-4 w-4 text-[#feae34]" />
              <div>
                <h2 className="text-sm font-bold text-white">{t.flagsTitle}</h2>
                <p className="text-xs text-slate-400">{t.flagsDesc}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['boolean', tl('Флаг (да/нет)', 'Flag (yes/no)'), tl('Например: «взял ключ», «поговорил с Борисом»', 'e.g. "has the key", "talked to Boris"')],
                  ['number', tl('Число', 'Number'), tl('Например: доверие, золото, очки', 'e.g. trust, gold, score')],
                  ['text', tl('Текст', 'Text'), tl('Например: имя питомца, пароль', 'e.g. pet name, password')],
                ] as const
              ).map(([ty, label, hint]) => (
                <button
                  key={ty}
                  data-add-var={ty}
                  title={hint}
                  onClick={() => addVariable(ty)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2.5 py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden md:grid grid-cols-12 gap-2 px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <span className="col-span-3">{t.colVarName}</span>
            <span className="col-span-2">{t.colVarType}</span>
            <span className="col-span-2">{t.colVarStart}</span>
            <span className="col-span-4">{t.colVarNote}</span>
            <span className="col-span-1" />
          </div>

          <div className="space-y-2">
            {project.variables.map((v) => (
              <div
                key={v.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5"
              >
                <div className="md:col-span-3 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) => updateVariable(v.id, { name: e.target.value })}
                    className="w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-white"
                  />
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-400 shrink-0">
                    {countFlagUsage(v.id)}×
                  </span>
                </div>

                <select
                  value={v.type}
                  onChange={(e) =>
                    updateVariable(v.id, { type: e.target.value as StoryVariable['type'], initialValue: e.target.value === 'number' ? '0' : e.target.value === 'boolean' ? 'false' : '' })
                  }
                  className="md:col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="boolean">{t.varTypeNames.boolean}</option>
                  <option value="number">{t.varTypeNames.number}</option>
                  <option value="text">{t.varTypeNames.text}</option>
                </select>

                {v.type === 'boolean' ? (
                  <select
                    value={v.initialValue === 'true' ? 'true' : 'false'}
                    onChange={(e) => updateVariable(v.id, { initialValue: e.target.value })}
                    className="md:col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1.5 text-xs text-[#2ce8f5]"
                  >
                    <option value="false">{t.boolFalseLabel}</option>
                    <option value="true">{t.boolTrueLabel}</option>
                  </select>
                ) : (
                  <input
                    type={v.type === 'number' ? 'number' : 'text'}
                    value={v.initialValue}
                    onChange={(e) => updateVariable(v.id, { initialValue: e.target.value })}
                    className="md:col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-white"
                  />
                )}

                <input
                  type="text"
                  value={v.description}
                  onChange={(e) => updateVariable(v.id, { description: e.target.value })}
                  className="md:col-span-2 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-slate-300"
                />
                <label
                  title={tl('Показывать значение игроку на экране карты', 'Show the value to the player on the map HUD')}
                  className="md:col-span-1 flex items-center justify-center gap-1 text-[10px] text-slate-400 cursor-pointer"
                >
                  <input type="checkbox" checked={!!v.showInHud} onChange={(e) => updateVariable(v.id, { showInHud: e.target.checked })} />
                  HUD
                </label>
                <label
                  data-var-persistent=""
                  title={tl('Сохраняется между прохождениями: «Новая игра» его не сбрасывает, общий для всех сохранений (например «первый акт пройден»). Можно показывать кнопки главного меню по нему.', 'Kept across playthroughs: "New game" does not reset it and all saves share it (e.g. "act 1 finished"). Main-menu buttons can depend on it.')}
                  className="md:col-span-1 flex items-center justify-center gap-1 text-[10px] text-slate-400 cursor-pointer"
                >
                  <input type="checkbox" checked={!!v.persistent} onChange={(e) => updateVariable(v.id, { persistent: e.target.checked || undefined })} />
                  ∞
                </label>
                <button
                  onClick={() => removeVariable(v.id)}
                  className="md:col-span-1 flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
