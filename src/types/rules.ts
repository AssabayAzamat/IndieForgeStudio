/**
 * Game logic ("backend") data model: stats, levels, XP, skills, buffs/debuffs, enemies, loot,
 * chests, shops and event rules. Everything here is plain JSON, shared by the editor, the in-app
 * playtest and exported games (same runtime: src/logic/engine.ts).
 */

export type Element = 'physical' | 'fire' | 'ice' | 'lightning' | 'holy' | 'dark' | 'poison';
export const ELEMENTS: Element[] = ['physical', 'fire', 'ice', 'lightning', 'holy', 'dark', 'poison'];

/** Built-in stat keys. Custom stats may be added with any id. */
export type CoreStat = 'maxHp' | 'maxMp' | 'atk' | 'def' | 'mag' | 'res' | 'spd' | 'luck';

export interface StatDef {
  id: string; // CoreStat or custom id
  name: string;
  icon: string;
  /** Value at level 1 for the player (characters may override). */
  base: number;
  /** Added every level-up. */
  perLevel: number;
  max?: number;
  color?: string;
  showInHud?: boolean;
}

export type XpCurve = 'linear' | 'quadratic' | 'exponential' | 'custom';

export interface LevelReward {
  id: string;
  level: number;
  statBonus?: Record<string, number>;
  skillIds?: string[];
  itemIds?: string[];
  gold?: number;
  setVarId?: string;
  setVarValue?: string;
  message?: string;
}

export interface LevelingConfig {
  maxLevel: number;
  curve: XpCurve;
  /** XP needed for level 2. */
  baseXp: number;
  /** Growth factor for quadratic / exponential curves. */
  growth: number;
  /** Total XP needed for each level (index 0 = level 2) when curve = custom. */
  customTable?: number[];
  fullHealOnLevelUp: boolean;
  /** Free stat points granted per level (spent in the in-game status window). */
  statPointsPerLevel: number;
  rewards: LevelReward[];
}

export type XpEvent =
  | 'enemy_defeated'
  | 'battle_won'
  | 'chest_opened'
  | 'trigger_fired'
  | 'scene_entered'
  | 'dialogue_choice'
  | 'item_used'
  | 'npc_talked'
  | 'ending_reached';

export interface XpRule {
  id: string;
  event: XpEvent;
  /** Optional filter (enemy id, chest type id, scene id, trigger id …). Empty = any. */
  targetId?: string;
  xp: number;
  gold?: number;
  /** Only the first time this exact source happens. */
  once?: boolean;
  note?: string;
}

export interface StatModifier {
  stat: string;
  op: 'add' | 'mul';
  value: number;
}

export interface StatusEffect {
  id: string;
  name: string;
  icon: string;
  kind: 'buff' | 'debuff';
  /** Turns in battle; steps on the map (×5). 0 = until cured. */
  duration: number;
  modifiers: StatModifier[];
  /** Damage (negative = heal) per turn, as flat value. */
  tickFlat?: number;
  /** Damage (negative = heal) per turn, % of max HP. */
  tickPercent?: number;
  stun?: boolean; // skip turns
  silence?: boolean; // no skills
  taunt?: boolean;
  /** Reflect a share of incoming damage back to the attacker. */
  reflectPercent?: number;
  /** Absorb up to this much damage (shield). */
  shield?: number;
  stackable?: boolean;
  /** Removed when the bearer takes damage (e.g. sleep). */
  breaksOnHit?: boolean;
  color?: string;
}

export type SkillKind = 'attack' | 'magic' | 'defend' | 'heal' | 'buff' | 'debuff' | 'drain' | 'revive';
export type SkillTarget = 'enemy' | 'all_enemies' | 'self' | 'ally' | 'all_allies' | 'random_enemy';

export interface SkillStatusApply {
  statusId: string;
  chance: number; // 0..100
  target: 'target' | 'self';
}

export interface Skill {
  id: string;
  name: string;
  icon: string;
  description?: string;
  kind: SkillKind;
  target: SkillTarget;
  element: Element;
  mpCost: number;
  hpCost?: number;
  /** Stat that drives the power (atk for physical, mag for magic). */
  scaleStat: string;
  /** Multiplier applied to the scale stat. */
  power: number;
  flat: number;
  /** Random spread in % (10 = ±10%). */
  variance: number;
  accuracy: number; // 0..100
  critBonus: number; // added to crit chance %
  hits: number;
  /** Ignore this % of target defense. */
  pierce?: number;
  /** For defend: damage reduction while guarding (%). */
  guardPercent?: number;
  /** For drain: % of damage returned as HP. */
  drainPercent?: number;
  statuses: SkillStatusApply[];
  /** Removes these statuses from the target (cleanse / dispel). */
  removeStatusIds?: string[];
  cooldown: number;
  unlockLevel: number;
  /** Characters that know the skill from the start (empty = player). */
  learnedBy?: string[];
  animation?: 'slash' | 'burst' | 'spark' | 'heal' | 'shield' | 'none';
}

export interface EnemySkillUse {
  skillId: string;
  weight: number;
  /** Only when own HP is below this % (0 = always). */
  whenHpBelow?: number;
}

export interface LootEntry {
  id: string;
  kind: 'item' | 'gold' | 'xp' | 'var';
  itemId?: string;
  varId?: string;
  varValue?: string;
  min: number;
  max: number;
  /** Chance in % for chance-based tables, weight for weighted tables. */
  chance: number;
}

export interface LootTable {
  id: string;
  name: string;
  /** 'all' = every entry rolls its own chance; 'weighted' = pick N entries by weight. */
  mode: 'all' | 'weighted';
  rolls: number;
  entries: LootEntry[];
}

export interface EnemyDef {
  id: string;
  name: string;
  icon: string;
  imageDataUrl?: string;
  level: number;
  stats: Record<string, number>; // maxHp, maxMp, atk, def, mag, res, spd, luck
  skills: EnemySkillUse[];
  ai: 'aggressive' | 'defensive' | 'random' | 'smart';
  xp: number;
  gold: number;
  lootTableId?: string;
  /** Damage multipliers per element (1 = normal, 0.5 = resist, 2 = weak, 0 = immune, -1 = absorb). */
  elementMods: Partial<Record<Element, number>>;
  statusImmunities?: string[];
  boss?: boolean;
  canFlee?: boolean;
  color?: string;
}

export interface ChestType {
  id: string;
  name: string;
  look: 'wood' | 'iron' | 'gold' | 'crystal' | 'cursed';
  lootTableId?: string;
  /** Key item needed to open (consumed when keyConsumed). */
  keyItemId?: string;
  keyConsumed?: boolean;
  /** Minimum level to open. */
  minLevel?: number;
  trapChance?: number;
  trapDamage?: number;
  trapStatusId?: string;
  /** Mimic: starts a battle with this enemy instead. */
  mimicEnemyId?: string;
  mimicChance?: number;
  xp?: number;
  /** Re-fills after leaving the scene. */
  respawns?: boolean;
}

export interface ShopEntry {
  id: string;
  itemId: string;
  price: number;
  stock?: number; // undefined = unlimited
}
export interface ShopDef {
  id: string;
  name: string;
  greeting?: string;
  entries: ShopEntry[];
  /** Share of the price paid when the player sells (0..100). */
  sellRate: number;
}

// ── Event rules: "when X, if Y, do Z" ──────────────────────────────────────────────────────
export type RuleEvent =
  | 'game_start'
  | 'scene_entered'
  | 'trigger_fired'
  | 'enemy_defeated'
  | 'battle_won'
  | 'battle_lost'
  | 'battle_start'
  | 'level_up'
  | 'chest_opened'
  | 'item_obtained'
  | 'item_used'
  | 'hp_below'
  | 'var_changed'
  | 'step';

export type RuleConditionKind = 'var' | 'level' | 'has_item' | 'stat' | 'hp_percent' | 'gold' | 'chance' | 'status' | 'scene';
export interface RuleCondition {
  id: string;
  kind: RuleConditionKind;
  /** var id / item id / stat id / status id / scene id */
  ref?: string;
  op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'has' | 'not';
  value: string;
}

export type RuleActionKind =
  | 'give_xp'
  | 'give_gold'
  | 'give_item'
  | 'remove_item'
  | 'set_var'
  | 'add_var'
  | 'heal'
  | 'damage'
  | 'restore_mp'
  | 'apply_status'
  | 'cure_status'
  | 'start_battle'
  | 'open_shop'
  | 'learn_skill'
  | 'stat_bonus'
  | 'message'
  | 'goto_node'
  | 'teleport'
  | 'game_over';
export interface RuleAction {
  id: string;
  kind: RuleActionKind;
  ref?: string; // var / item / status / skill / enemy ids (comma separated for battles) / shop / node / scene / stat
  value?: string;
  amount?: number;
}

export interface LogicRule {
  id: string;
  name: string;
  enabled: boolean;
  event: RuleEvent;
  /** Filter for the event (enemy id, scene id, trigger id, item id, var id, hp %). */
  eventRef?: string;
  conditions: RuleCondition[];
  /** 'all' = AND, 'any' = OR */
  match: 'all' | 'any';
  actions: RuleAction[];
  once?: boolean;
}

export interface CombatConfig {
  /** classic: atk*power - def/2 ; ratio: atk*power*(100/(100+def)) ; flat: atk*power - def */
  formula: 'classic' | 'ratio' | 'flat';
  baseCrit: number; // %
  critMultiplier: number;
  /** Damage taken while guarding (%). */
  guardReduction: number;
  /** MP restored when guarding. */
  guardMpRegen: number;
  fleeChance: number; // %
  minDamage: number;
  /** Battle speed (ms between actions). */
  pace: number;
  onDefeat: 'game_over' | 'respawn' | 'lose_gold';
  defeatGoldLossPercent: number;
  currencyName: string;
  currencyIcon: string;
  /** Random encounters while walking on grass (chance per step %, 0 = off). */
  encounterRate: number;
  encounterEnemyIds: string[];
  battleBackground: 'scene' | 'dark' | 'forest' | 'castle';
  showDamageNumbers: boolean;
}

/** Per-item gameplay data (attached to project.items by id). */
export interface ItemRules {
  itemId: string;
  kind: 'consumable' | 'equipment' | 'key' | 'material';
  price: number;
  /** Consumable effects */
  healHp?: number;
  healHpPercent?: number;
  healMp?: number;
  applyStatusId?: string;
  cureStatusIds?: string[];
  damage?: number; // throwable
  element?: Element;
  usableInBattle?: boolean;
  usableOnMap?: boolean;
  /** Equipment */
  slot?: 'weapon' | 'shield' | 'head' | 'body' | 'accessory';
  statMods?: StatModifier[];
  elementMods?: Partial<Record<Element, number>>;
  grantSkillIds?: string[];
  stackMax?: number;
}

export interface CharacterRules {
  characterId: string;
  level: number;
  statOverrides: Record<string, number>;
  growthOverrides?: Record<string, number>;
  skillIds: string[];
  equipment?: Partial<Record<'weapon' | 'shield' | 'head' | 'body' | 'accessory', string>>;
  /** Joins the battle party. */
  inParty?: boolean;
}

export interface GameRules {
  enabled: boolean;
  stats: StatDef[];
  leveling: LevelingConfig;
  xpRules: XpRule[];
  statuses: StatusEffect[];
  skills: Skill[];
  enemies: EnemyDef[];
  lootTables: LootTable[];
  chests: ChestType[];
  shops: ShopDef[];
  items: ItemRules[];
  characters: CharacterRules[];
  rules: LogicRule[];
  combat: CombatConfig;
  startGold: number;
}
