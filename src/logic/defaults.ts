import type { GameRules } from '../types/rules';
import { localizeDefaultRules, relocalizeRules, rulesText, type RulesLang } from './defaultsI18n';

/** A complete, playable starter rule-set in the game's language (editable on the «Логика игры» page). */
export function defaultGameRules(lang: RulesLang = 'ru'): GameRules {
  return localizeDefaultRules(baseRulesRu(), lang);
}

function baseRulesRu(): GameRules {
  return {
    enabled: true,
    startGold: 50,
    stats: [
      { id: 'maxHp', name: 'Здоровье', icon: '❤️', base: 40, perLevel: 8, color: '#ef4444', showInHud: true },
      { id: 'maxMp', name: 'Мана', icon: '🔷', base: 12, perLevel: 3, color: '#3b82f6', showInHud: true },
      { id: 'atk', name: 'Атака', icon: '⚔️', base: 9, perLevel: 2 },
      { id: 'def', name: 'Защита', icon: '🛡️', base: 5, perLevel: 1.5 },
      { id: 'mag', name: 'Магия', icon: '✨', base: 6, perLevel: 1.5 },
      { id: 'res', name: 'Сопротивление', icon: '🔰', base: 4, perLevel: 1 },
      { id: 'spd', name: 'Скорость', icon: '💨', base: 6, perLevel: 1 },
      { id: 'luck', name: 'Удача', icon: '🍀', base: 5, perLevel: 0.5 },
    ],
    leveling: {
      maxLevel: 30,
      curve: 'quadratic',
      baseXp: 30,
      growth: 0.6,
      fullHealOnLevelUp: true,
      statPointsPerLevel: 2,
      rewards: [
        { id: 'lr3', level: 3, statBonus: { maxHp: 10 }, message: 'Вы стали выносливее!' },
        { id: 'lr5', level: 5, skillIds: ['shield_wall'], gold: 100, message: 'Открыт навык «Стена щитов»' },
        { id: 'lr10', level: 10, statBonus: { atk: 5, mag: 5 }, itemIds: ['__elixir'], message: 'Мастерство растёт' },
      ],
    },
    xpRules: [
      { id: 'x1', event: 'chest_opened', xp: 5, note: 'Сундук' },
      { id: 'x2', event: 'scene_entered', xp: 10, once: true, note: 'Новая локация' },
      { id: 'x3', event: 'npc_talked', xp: 2, once: true, note: 'Знакомство' },
      { id: 'x4', event: 'trigger_fired', xp: 3, once: true, note: 'Событие' },
    ],
    statuses: [
      { id: 'poison', name: 'Яд', icon: '☠️', kind: 'debuff', duration: 4, modifiers: [], tickPercent: 6, color: '#a855f7' },
      { id: 'burn', name: 'Ожог', icon: '🔥', kind: 'debuff', duration: 3, modifiers: [{ stat: 'def', op: 'mul', value: 0.85 }], tickFlat: 4, color: '#f97316' },
      { id: 'stun', name: 'Оглушение', icon: '💫', kind: 'debuff', duration: 1, modifiers: [], stun: true },
      { id: 'sleep', name: 'Сон', icon: '💤', kind: 'debuff', duration: 3, modifiers: [], stun: true, breaksOnHit: true },
      { id: 'weak', name: 'Слабость', icon: '🥀', kind: 'debuff', duration: 3, modifiers: [{ stat: 'atk', op: 'mul', value: 0.7 }] },
      { id: 'silence', name: 'Немота', icon: '🤐', kind: 'debuff', duration: 2, modifiers: [], silence: true },
      { id: 'rage', name: 'Ярость', icon: '😤', kind: 'buff', duration: 3, modifiers: [{ stat: 'atk', op: 'mul', value: 1.5 }, { stat: 'def', op: 'mul', value: 0.8 }] },
      { id: 'guard_up', name: 'Броня', icon: '🛡️', kind: 'buff', duration: 3, modifiers: [{ stat: 'def', op: 'mul', value: 1.6 }], taunt: true },
      { id: 'regen', name: 'Регенерация', icon: '💚', kind: 'buff', duration: 4, modifiers: [], tickPercent: -8 },
      { id: 'haste', name: 'Ускорение', icon: '⚡', kind: 'buff', duration: 3, modifiers: [{ stat: 'spd', op: 'add', value: 10 }] },
      { id: 'barrier', name: 'Барьер', icon: '🔮', kind: 'buff', duration: 3, modifiers: [], shield: 25 },
      { id: 'thorns', name: 'Шипы', icon: '🌵', kind: 'buff', duration: 3, modifiers: [], reflectPercent: 30 },
    ],
    skills: [
      { id: 'attack', name: 'Атака', icon: '⚔️', kind: 'attack', target: 'enemy', element: 'physical', mpCost: 0, scaleStat: 'atk', power: 1, flat: 0, variance: 10, accuracy: 95, critBonus: 0, hits: 1, statuses: [], cooldown: 0, unlockLevel: 1, animation: 'slash' },
      { id: 'power_strike', name: 'Мощный удар', icon: '🗡️', description: 'x1.8 урона, шанс оглушить', kind: 'attack', target: 'enemy', element: 'physical', mpCost: 4, scaleStat: 'atk', power: 1.8, flat: 2, variance: 10, accuracy: 90, critBonus: 10, hits: 1, statuses: [{ statusId: 'stun', chance: 20, target: 'target' }], cooldown: 0, unlockLevel: 1 },
      { id: 'fireball', name: 'Огненный шар', icon: '🔥', description: 'Магия огня, поджигает', kind: 'magic', target: 'enemy', element: 'fire', mpCost: 5, scaleStat: 'mag', power: 2, flat: 4, variance: 12, accuracy: 100, critBonus: 0, hits: 1, statuses: [{ statusId: 'burn', chance: 35, target: 'target' }], cooldown: 0, unlockLevel: 2 },
      { id: 'heal', name: 'Лечение', icon: '💖', description: 'Восстанавливает HP', kind: 'heal', target: 'ally', element: 'holy', mpCost: 4, scaleStat: 'mag', power: 2.2, flat: 8, variance: 5, accuracy: 100, critBonus: 0, hits: 1, statuses: [], removeStatusIds: ['poison'], cooldown: 0, unlockLevel: 1 },
      { id: 'shield_wall', name: 'Стена щитов', icon: '🛡️', description: 'Защита + бафф брони, враги бьют вас', kind: 'defend', target: 'self', element: 'physical', mpCost: 3, scaleStat: 'def', power: 0, flat: 0, variance: 0, accuracy: 100, critBonus: 0, hits: 1, statuses: [{ statusId: 'guard_up', chance: 100, target: 'self' }], cooldown: 2, unlockLevel: 5 },
      { id: 'chain_lightning', name: 'Цепная молния', icon: '⚡', description: 'Бьёт всех врагов', kind: 'magic', target: 'all_enemies', element: 'lightning', mpCost: 9, scaleStat: 'mag', power: 1.3, flat: 2, variance: 15, accuracy: 95, critBonus: 0, hits: 1, statuses: [], cooldown: 1, unlockLevel: 6 },
      { id: 'battle_cry', name: 'Боевой клич', icon: '😤', description: 'Ярость на себя', kind: 'buff', target: 'self', element: 'physical', mpCost: 3, scaleStat: 'atk', power: 0, flat: 0, variance: 0, accuracy: 100, critBonus: 0, hits: 1, statuses: [{ statusId: 'rage', chance: 100, target: 'self' }], cooldown: 3, unlockLevel: 4 },
      { id: 'bite', name: 'Ядовитый укус', icon: '🦷', kind: 'attack', target: 'enemy', element: 'poison', mpCost: 0, scaleStat: 'atk', power: 1.1, flat: 0, variance: 10, accuracy: 90, critBonus: 0, hits: 1, statuses: [{ statusId: 'poison', chance: 40, target: 'target' }], cooldown: 0, unlockLevel: 99 },
      { id: 'dark_bolt', name: 'Тёмная стрела', icon: '🌑', kind: 'magic', target: 'enemy', element: 'dark', mpCost: 4, scaleStat: 'mag', power: 1.7, flat: 3, variance: 10, accuracy: 95, critBonus: 0, hits: 1, statuses: [{ statusId: 'weak', chance: 30, target: 'target' }], cooldown: 0, unlockLevel: 99 },
      { id: 'drain', name: 'Вампиризм', icon: '🩸', kind: 'drain', target: 'enemy', element: 'dark', mpCost: 5, scaleStat: 'mag', power: 1.4, flat: 0, variance: 10, accuracy: 95, critBonus: 0, hits: 1, drainPercent: 60, statuses: [], cooldown: 0, unlockLevel: 99 },
    ],
    enemies: [
      { id: 'slime', name: 'Слайм', icon: '🟢', level: 1, stats: { maxHp: 16, maxMp: 0, atk: 5, def: 2, mag: 2, res: 2, spd: 3, luck: 1 }, skills: [], ai: 'random', xp: 8, gold: 5, lootTableId: 'lt_common', elementMods: { fire: 1.5, ice: 0.5 } },
      { id: 'wolf', name: 'Волк', icon: '🐺', level: 3, stats: { maxHp: 34, maxMp: 0, atk: 10, def: 4, mag: 1, res: 2, spd: 9, luck: 4 }, skills: [{ skillId: 'bite', weight: 2 }], ai: 'aggressive', xp: 16, gold: 8, lootTableId: 'lt_common', elementMods: { fire: 1.5 } },
      { id: 'skeleton', name: 'Скелет', icon: '💀', level: 5, stats: { maxHp: 48, maxMp: 10, atk: 13, def: 8, mag: 4, res: 3, spd: 5, luck: 2 }, skills: [{ skillId: 'power_strike', weight: 1 }], ai: 'smart', xp: 28, gold: 15, lootTableId: 'lt_rare', elementMods: { holy: 2, dark: 0, poison: 0 }, statusImmunities: ['poison'] },
      { id: 'mimic', name: 'Мимик', icon: '👄', level: 6, stats: { maxHp: 60, maxMp: 0, atk: 15, def: 9, mag: 2, res: 6, spd: 6, luck: 10 }, skills: [{ skillId: 'bite', weight: 1 }], ai: 'aggressive', xp: 45, gold: 60, lootTableId: 'lt_rare', elementMods: {}, canFlee: false },
      { id: 'lich', name: 'Лич', icon: '🧙', level: 10, boss: true, stats: { maxHp: 220, maxMp: 60, atk: 14, def: 10, mag: 22, res: 14, spd: 8, luck: 6 }, skills: [{ skillId: 'dark_bolt', weight: 3 }, { skillId: 'drain', weight: 2, whenHpBelow: 50 }, { skillId: 'chain_lightning', weight: 1 }], ai: 'smart', xp: 300, gold: 250, lootTableId: 'lt_boss', elementMods: { holy: 2, dark: -1 }, statusImmunities: ['stun', 'sleep', 'silence'], canFlee: false },
    ],
    lootTables: [
      { id: 'lt_common', name: 'Обычная добыча', mode: 'all', rolls: 1, entries: [
        { id: 'l1', kind: 'gold', min: 3, max: 12, chance: 80 },
        { id: 'l2', kind: 'item', itemId: '__potion', min: 1, max: 1, chance: 30 },
      ] },
      { id: 'lt_rare', name: 'Редкая добыча', mode: 'all', rolls: 1, entries: [
        { id: 'l3', kind: 'gold', min: 20, max: 50, chance: 100 },
        { id: 'l4', kind: 'item', itemId: '__potion', min: 1, max: 2, chance: 60 },
        { id: 'l5', kind: 'item', itemId: '__ether', min: 1, max: 1, chance: 35 },
        { id: 'l6', kind: 'item', itemId: '__sword', min: 1, max: 1, chance: 10 },
      ] },
      { id: 'lt_boss', name: 'Сокровища босса', mode: 'all', rolls: 1, entries: [
        { id: 'l7', kind: 'gold', min: 150, max: 300, chance: 100 },
        { id: 'l8', kind: 'item', itemId: '__elixir', min: 1, max: 2, chance: 100 },
        { id: 'l9', kind: 'xp', min: 50, max: 50, chance: 100 },
      ] },
    ],
    chests: [
      { id: 'chest_wood', name: 'Деревянный сундук', look: 'wood', lootTableId: 'lt_common', xp: 3 },
      { id: 'chest_iron', name: 'Железный сундук', look: 'iron', lootTableId: 'lt_rare', keyItemId: '__key', keyConsumed: true, xp: 10, trapChance: 15, trapDamage: 8, trapStatusId: 'poison' },
      { id: 'chest_gold', name: 'Золотой сундук', look: 'gold', lootTableId: 'lt_boss', minLevel: 5, xp: 25 },
      { id: 'chest_cursed', name: 'Подозрительный сундук', look: 'cursed', lootTableId: 'lt_rare', mimicEnemyId: 'mimic', mimicChance: 60, xp: 15 },
    ],
    shops: [
      { id: 'shop_general', name: 'Лавка торговца', greeting: 'Добро пожаловать, путник!', sellRate: 50, entries: [
        { id: 's1', itemId: '__potion', price: 15 },
        { id: 's2', itemId: '__ether', price: 30 },
        { id: 's3', itemId: '__antidote', price: 12 },
        { id: 's4', itemId: '__sword', price: 120, stock: 1 },
        { id: 's5', itemId: '__armor', price: 100, stock: 1 },
        { id: 's6', itemId: '__key', price: 40, stock: 3 },
      ] },
    ],
    items: [
      { itemId: '__potion', kind: 'consumable', price: 15, healHp: 30, usableInBattle: true, usableOnMap: true },
      { itemId: '__ether', kind: 'consumable', price: 30, healMp: 15, usableInBattle: true, usableOnMap: true },
      { itemId: '__elixir', kind: 'consumable', price: 200, healHpPercent: 100, healMp: 99, usableInBattle: true, usableOnMap: true },
      { itemId: '__antidote', kind: 'consumable', price: 12, cureStatusIds: ['poison', 'burn'], usableInBattle: true, usableOnMap: true },
      { itemId: '__bomb', kind: 'consumable', price: 40, damage: 35, element: 'fire', usableInBattle: true, usableOnMap: false },
      { itemId: '__sword', kind: 'equipment', price: 120, slot: 'weapon', statMods: [{ stat: 'atk', op: 'add', value: 6 }] },
      { itemId: '__armor', kind: 'equipment', price: 100, slot: 'body', statMods: [{ stat: 'def', op: 'add', value: 5 }, { stat: 'maxHp', op: 'add', value: 15 }] },
      { itemId: '__key', kind: 'key', price: 40 },
    ],
    characters: [],
    rules: [
      { id: 'r1', name: 'Тревога при низком HP', enabled: true, event: 'hp_below', eventRef: '25', conditions: [], match: 'all', actions: [{ id: 'a1', kind: 'message', value: '⚠ Здоровье на исходе — выпейте зелье!' }] },
      { id: 'r2', name: 'Награда за 5-й уровень', enabled: true, event: 'level_up', eventRef: '5', conditions: [], match: 'all', once: true, actions: [{ id: 'a2', kind: 'give_item', ref: '__potion', amount: 3 }] },
    ],
    combat: {
      formula: 'classic', baseCrit: 5, critMultiplier: 1.75, guardReduction: 50, guardMpRegen: 2, fleeChance: 50, minDamage: 1, pace: 650,
      onDefeat: 'respawn', defeatGoldLossPercent: 25, currencyName: 'Золото', currencyIcon: '🪙',
      encounterRate: 0, encounterEnemyIds: ['slime', 'wolf'], battleBackground: 'scene', showDamageNumbers: true,
    },
  };
}

/** Built-in item definitions referenced by the default rules (ids start with "__"). */
const BUILTIN_RULE_ITEMS_RU = [
  { id: '__potion', name: 'Зелье лечения', icon: '🧪', description: 'Восстанавливает 30 HP' },
  { id: '__ether', name: 'Эфир', icon: '🔵', description: 'Восстанавливает 15 MP' },
  { id: '__elixir', name: 'Эликсир', icon: '🌟', description: 'Полное восстановление' },
  { id: '__antidote', name: 'Противоядие', icon: '🌿', description: 'Снимает яд и ожог' },
  { id: '__bomb', name: 'Бомба', icon: '💣', description: 'Огненный урон 35' },
  { id: '__sword', name: 'Стальной меч', icon: '🗡️', description: 'Атака +6' },
  { id: '__armor', name: 'Кольчуга', icon: '🥋', description: 'Защита +5, HP +15' },
  { id: '__key', name: 'Ключ', icon: '🗝️', description: 'Открывает железные сундуки' },
];

export function builtinRuleItems(lang: RulesLang = 'ru') {
  return BUILTIN_RULE_ITEMS_RU.map((i) => ({
    ...i,
    name: rulesText(lang, 'item.' + i.id, i.name),
    description: rulesText(lang, 'item.' + i.id + '.desc', i.description),
  }));
}

/** Fills missing fields (older projects / partial JSON). */
export function normalizeRules(r: Partial<GameRules> | undefined, lang: RulesLang = 'ru'): GameRules {
  const d = defaultGameRules(lang);
  if (!r) return d;
  const merged: GameRules = {
    ...d,
    ...r,
    leveling: { ...d.leveling, ...(r.leveling || {}) },
    combat: { ...d.combat, ...(r.combat || {}) },
    stats: r.stats || d.stats,
    xpRules: r.xpRules || [],
    statuses: r.statuses || [],
    skills: r.skills || [],
    enemies: r.enemies || [],
    lootTables: r.lootTables || [],
    chests: r.chests || [],
    shops: r.shops || [],
    items: r.items || [],
    characters: r.characters || [],
    rules: r.rules || [],
  };
  return relocalizeRules(merged, lang, baseRulesRu());
}
