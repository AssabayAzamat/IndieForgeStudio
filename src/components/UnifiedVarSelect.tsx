import React from 'react';
import type { ConditionOp, GameProject, VariableOp } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { getCharacterEffectiveStats, makeCharStatKey } from '../utils/variableEngine';

interface UnifiedVarSelectProps {
  project: GameProject;
  t: TranslationStrings;
  value: string;
  onChange: (newVarId: string) => void;
  emptyLabel?: string;
  prefixLabel?: string;
  className?: string;
}

/**
 * Shared dropdown listing both Story Variables and every Character's custom attributes
 * cleanly grouped via optgroup.
 */
export const UnifiedVarSelect: React.FC<UnifiedVarSelectProps> = ({
  project,
  t,
  value,
  onChange,
  emptyLabel,
  prefixLabel = '',
  className = 'w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white',
}) => {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
      {project.variables.length > 0 && (
        <optgroup label={t.storyVarGroupLabel}>
          {project.variables.map((v) => (
            <option key={v.id} value={v.id}>
              {prefixLabel ? `${prefixLabel} ` : ''}
              {v.name} ({t.varTypeNames[v.type]})
            </option>
          ))}
        </optgroup>
      )}
      {project.characters.map((char) => {
        const stats = getCharacterEffectiveStats(char);
        if (stats.length === 0) return null;
        return (
          <optgroup key={char.id} label={`${t.charStatsGroupLabel}: ${char.name}`}>
            {stats.map((st) => {
              const id = makeCharStatKey(char.id, st.id);
              return (
                <option key={id} value={id}>
                  {prefixLabel ? `${prefixLabel} ` : ''}
                  {char.name} • {st.name}
                </option>
              );
            })}
          </optgroup>
        );
      })}
    </select>
  );
};

interface ConditionOpSelectProps {
  t: TranslationStrings;
  value?: ConditionOp;
  isBoolean?: boolean;
  onChange: (op: ConditionOp) => void;
  className?: string;
}

export const ConditionOpSelect: React.FC<ConditionOpSelectProps> = ({
  t,
  value = 'eq',
  isBoolean = false,
  onChange,
  className = 'rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white',
}) => {
  const ops: ConditionOp[] = isBoolean ? ['eq', 'neq'] : ['eq', 'neq', 'gte', 'lte', 'gt', 'lt'];
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as ConditionOp)}
      className={className}
    >
      {ops.map((op) => (
        <option key={op} value={op}>
          {t.condOpNames[op]}
        </option>
      ))}
    </select>
  );
};

interface VariableOpSelectProps {
  t: TranslationStrings;
  value?: VariableOp;
  varType: 'number' | 'boolean' | 'text';
  onChange: (op: VariableOp) => void;
  className?: string;
}

export const VariableOpSelect: React.FC<VariableOpSelectProps> = ({
  t,
  value = 'set',
  varType,
  onChange,
  className = 'rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-white',
}) => {
  const ops: VariableOp[] =
    varType === 'number'
      ? ['set', 'add', 'sub', 'mul']
      : varType === 'boolean'
      ? ['set', 'toggle']
      : ['set'];
  return (
    <select
      value={ops.includes(value) ? value : 'set'}
      onChange={(e) => onChange(e.target.value as VariableOp)}
      className={className}
    >
      {ops.map((op) => (
        <option key={op} value={op}>
          {t.varOpNames[op]}
        </option>
      ))}
    </select>
  );
};
