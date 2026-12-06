/**
 * IndieForge game-logic runtime. Pure TypeScript + DOM (no React) so the very same code runs in the
 * editor's battle simulator, the in-app playtest and exported games (bundled as window.IFLogic).
 *
 * Owns: party stats, levels/XP, gold, consumable inventory, equipment, status effects, turn-based
 * battles, chests & loot, shops, the hero menu, and the "when / if / then" event rules.
 */
import type {
  ChestType,
  EnemyDef,
  GameRules,
  ItemRules,
  LogicRule,
  LootTable,
  RuleAction,
  RuleCondition,
  RuleEvent,
  Skill,

  XpEvent,
} from '../types/rules';

// ─────────────────────────────────────── host contract ───────────────────────────────────────
export interface LogicItemInfo {
  id: string;
  name: string;
  icon: string;
  description?: string;
  linkedFlagId?: string;
}
export interface LogicCharInfo {
  id: string;
  name: string;
  color?: string;
  /** Portrait / battler image (data URL). */
  image?: string;
  isPlayer?: boolean;
}

export interface LogicHost {
  container: () => HTMLElement | null;
  items: () => LogicItemInfo[];
  characters: () => LogicCharInfo[];
  getVar: (id: string) => string | undefined;
  setVar: (id: string, op: 'set' | 'add' | 'sub' | 'toggle', value: string) => void;
  /** Mirror of key items in the host (flags / existing item list). */
  onItemOwned?: (id: string, owned: boolean) => void;
  toast: (msg: string) => void;
  gotoNode?: (nodeId: string) => void;
  teleport?: (sceneId: string) => void;
  gameOver?: () => void;
  respawn?: () => void;
  currentSceneId?: () => string;
  /** CSS background for battles (scene look). */
  battleBackground?: () => string;
  onChange?: () => void;
  lang?: 'ru' | 'en' | 'zh' | 'ja' | 'ko';
  sfx?: (kind: 'hit' | 'crit' | 'heal' | 'miss' | 'level' | 'coin' | 'open' | 'win' | 'lose') => void;
  /** Observe every logic event (gameplay objectives use it). */
  onEvent?: (event: string, ref: string) => void;
}

export interface ActiveStatus {
  id: string;
  turns: number; // remaining; 0 = permanent
  shield?: number;
  stacks?: number;
}

export interface MemberState {
  charId: string;
  hp: number;
  mp: number;
  statuses: ActiveStatus[];
  skills: string[];
  equip: Partial<Record<string, string>>;
}

export interface LogicState {
  level: number;
  xp: number;
  gold: number;
  statPoints: number;
  bonus: Record<string, number>;
  members: MemberState[];
  bag: Record<string, number>;
  once: Record<string, true>;
  chests: Record<string, true>;
  stock: Record<string, number>;
  steps: number;
  kills: Record<string, number>;
}

export type BattleResult = 'win' | 'lose' | 'fled';
export interface BattleOptions {
  winNodeId?: string;
  loseNodeId?: string;
  canFlee?: boolean;
  /** 'ambush' = enemies get a free first round; 'preemptive' = the party does. */
  initiative?: 'normal' | 'ambush' | 'preemptive';
  /** Editor simulator: no defeat consequences, no rewards persisted beyond the sandbox. */
  simulate?: boolean;
}

const T = {
  ru: {
    attack: 'Атака', skills: 'Навыки', guard: 'Защита', items: 'Предметы', flee: 'Бежать', back: 'Назад',
    level: 'Ур.', xp: 'Опыт', gold: 'Золото', victory: 'Победа!', defeat: 'Поражение…', fled: 'Вы сбежали',
    fleeFail: 'Сбежать не удалось!', miss: 'Промах', crit: 'КРИТ!', levelUp: 'Новый уровень', gotXp: 'Опыт', gotGold: 'Золото',
    loot: 'Добыча', ok: 'Продолжить', noMp: 'Не хватает MP', target: 'Выберите цель', guards: 'защищается', uses: 'применяет',
    chest: 'Сундук', locked: 'Заперто', needKey: 'Нужен ключ', needLevel: 'Нужен уровень', trap: 'Ловушка!', empty: 'Пусто',
    mimic: 'Это мимик!', shop: 'Магазин', buy: 'Купить', sell: 'Продать', price: 'Цена', notEnough: 'Не хватает золота',
    bought: 'Куплено', sold: 'Продано', menu: 'Герой', status: 'Статус', equip: 'Снаряжение', inventory: 'Сумка', close: 'Закрыть',
    use: 'Исп.', none: '—', points: 'Очки характеристик', learned: 'Новый навык', stunned: 'не может действовать',
    resist: 'Сопротивление', weak: 'Уязвимость!', immune: 'Иммунитет', absorb: 'Поглощение', healed: 'восстановлено',
    turn: 'Ход', party: 'Отряд', outOfStock: 'Нет в наличии', unequip: 'Снять', silenced: 'Немота — навыки недоступны',
    slotWeapon: 'Оружие', slotShield: 'Щит', slotHead: 'Голова', slotBody: 'Тело', slotAccessory: 'Аксессуар', ambush: '⚠ Засада! Враги атакуют первыми', surprise: '⚡ Внезапная атака — вы ходите первыми!', requires: 'Нужно', restored: 'Силы восстановлены',
  },
  en: {
    attack: 'Attack', skills: 'Skills', guard: 'Guard', items: 'Items', flee: 'Flee', back: 'Back',
    level: 'Lv', xp: 'XP', gold: 'Gold', victory: 'Victory!', defeat: 'Defeat…', fled: 'You escaped',
    fleeFail: "Couldn't escape!", miss: 'Miss', crit: 'CRIT!', levelUp: 'Level up', gotXp: 'XP', gotGold: 'Gold',
    loot: 'Loot', ok: 'Continue', noMp: 'Not enough MP', target: 'Choose a target', guards: 'guards', uses: 'uses',
    chest: 'Chest', locked: 'Locked', needKey: 'Needs a key', needLevel: 'Requires level', trap: 'Trap!', empty: 'Empty',
    mimic: "It's a mimic!", shop: 'Shop', buy: 'Buy', sell: 'Sell', price: 'Price', notEnough: 'Not enough gold',
    bought: 'Bought', sold: 'Sold', menu: 'Hero', status: 'Status', equip: 'Equipment', inventory: 'Bag', close: 'Close',
    use: 'Use', none: '—', points: 'Stat points', learned: 'New skill', stunned: "can't act",
    resist: 'Resist', weak: 'Weak!', immune: 'Immune', absorb: 'Absorb', healed: 'restored',
    turn: 'Turn', party: 'Party', outOfStock: 'Out of stock', unequip: 'Unequip', silenced: 'Silenced — no skills',
    slotWeapon: 'Weapon', slotShield: 'Shield', slotHead: 'Head', slotBody: 'Body', slotAccessory: 'Accessory', ambush: '⚠ Ambush! Enemies strike first', surprise: '⚡ Surprise attack!', requires: 'Requires', restored: 'Restored',
  },
  zh: {
    attack: '攻击', skills: '技能', guard: '防御', items: '道具', flee: '逃跑', back: '返回',
    level: 'Lv', xp: '经验', gold: '金币', victory: '胜利！', defeat: '战败…', fled: '你逃走了',
    fleeFail: '逃跑失败！', miss: '未命中', crit: '暴击！', levelUp: '升级', gotXp: '经验', gotGold: '金币',
    loot: '战利品', ok: '继续', noMp: 'MP 不足', target: '选择目标', guards: '进行防御', uses: '使用了',
    chest: '宝箱', locked: '已上锁', needKey: '需要钥匙', needLevel: '需要等级', trap: '陷阱！', empty: '空的',
    mimic: '是宝箱怪！', shop: '商店', buy: '购买', sell: '出售', price: '价格', notEnough: '金币不足',
    bought: '已购买', sold: '已出售', menu: '英雄', status: '状态', equip: '装备', inventory: '背包', close: '关闭',
    use: '使用', none: '—', points: '属性点', learned: '习得新技能', stunned: '无法行动',
    resist: '抵抗', weak: '弱点！', immune: '免疫', absorb: '吸收', healed: '已恢复',
    turn: '回合', party: '队伍', outOfStock: '已售罄', unequip: '卸下', silenced: '沉默——无法使用技能',
    slotWeapon: '武器', slotShield: '盾牌', slotHead: '头部', slotBody: '身体', slotAccessory: '饰品', ambush: '⚠ 遭到伏击！敌人先攻', surprise: '⚡ 突袭！你先行动', requires: '需要', restored: '体力已恢复',
  },
  ja: {
    attack: 'こうげき', skills: 'スキル', guard: 'ぼうぎょ', items: 'アイテム', flee: 'にげる', back: 'もどる',
    level: 'Lv', xp: 'EXP', gold: 'ゴールド', victory: '勝利！', defeat: '敗北…', fled: 'うまく逃げきれた',
    fleeFail: '逃げられなかった！', miss: 'ミス', crit: '会心！', levelUp: 'レベルアップ', gotXp: 'EXP', gotGold: 'ゴールド',
    loot: '戦利品', ok: '続ける', noMp: 'MP が足りない', target: '対象を選択', guards: 'は身を守っている', uses: 'の',
    chest: '宝箱', locked: '鍵がかかっている', needKey: '鍵が必要', needLevel: '必要レベル', trap: 'ワナだ！', empty: '空っぽだ',
    mimic: 'ミミックだ！', shop: 'ショップ', buy: '買う', sell: '売る', price: '価格', notEnough: 'ゴールドが足りない',
    bought: '購入しました', sold: '売却しました', menu: '主人公', status: 'ステータス', equip: '装備', inventory: 'バッグ', close: '閉じる',
    use: '使う', none: '—', points: 'ステータスポイント', learned: '新しいスキル', stunned: 'は動けない',
    resist: '耐性', weak: '弱点！', immune: '無効', absorb: '吸収', healed: '回復した',
    turn: 'ターン', party: 'パーティー', outOfStock: '売り切れ', unequip: '外す', silenced: '沈黙 — スキル使用不可',
    slotWeapon: '武器', slotShield: '盾', slotHead: '頭', slotBody: '体', slotAccessory: '装飾品', ambush: '⚠ 不意打ちだ！敵が先に攻撃してくる', surprise: '⚡ 先制攻撃！', requires: '必要', restored: '体力が回復した',
  },
  ko: {
    attack: '공격', skills: '스킬', guard: '방어', items: '아이템', flee: '도망', back: '뒤로',
    level: 'Lv', xp: '경험치', gold: '골드', victory: '승리!', defeat: '패배…', fled: '무사히 도망쳤다',
    fleeFail: '도망칠 수 없었다!', miss: '빗나감', crit: '치명타!', levelUp: '레벨 업', gotXp: '경험치', gotGold: '골드',
    loot: '전리품', ok: '계속', noMp: 'MP가 부족합니다', target: '대상을 선택', guards: '방어 중', uses: '사용:',
    chest: '상자', locked: '잠겨 있음', needKey: '열쇠가 필요합니다', needLevel: '필요 레벨', trap: '함정이다!', empty: '비어 있음',
    mimic: '미믹이다!', shop: '상점', buy: '구매', sell: '판매', price: '가격', notEnough: '골드가 부족합니다',
    bought: '구매함', sold: '판매함', menu: '주인공', status: '상태', equip: '장비', inventory: '가방', close: '닫기',
    use: '사용', none: '—', points: '능력치 포인트', learned: '새 스킬', stunned: '행동 불가',
    resist: '저항', weak: '약점!', immune: '면역', absorb: '흡수', healed: '회복됨',
    turn: '턴', party: '파티', outOfStock: '품절', unequip: '해제', silenced: '침묵 — 스킬 사용 불가',
    slotWeapon: '무기', slotShield: '방패', slotHead: '머리', slotBody: '몸', slotAccessory: '장신구', ambush: '⚠ 기습이다! 적이 먼저 공격한다', surprise: '⚡ 선제공격!', requires: '필요', restored: '체력이 회복되었다',
  },
};

const CSS = `
.ifl-layer{position:absolute;inset:0;pointer-events:none;z-index:60;font-family:inherit}
.ifl-layer *{box-sizing:border-box}
.ifl-hud{position:absolute;left:10px;bottom:10px;pointer-events:auto;display:flex;gap:8px;align-items:center;background:rgba(10,14,24,.78);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:6px 10px;color:#e2e8f0;font-size:11px;backdrop-filter:blur(6px)}
.ifl-hud b{color:#fde68a}
.ifl-bar{position:relative;height:7px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden;min-width:70px}
.ifl-bar>i{position:absolute;inset:0 auto 0 0;border-radius:99px;transition:width .35s}
.ifl-hp>i{background:linear-gradient(90deg,#ef4444,#f97316)}.ifl-mp>i{background:linear-gradient(90deg,#3b82f6,#22d3ee)}.ifl-xpb>i{background:linear-gradient(90deg,#a855f7,#f0abfc)}
.ifl-btn{pointer-events:auto;cursor:pointer;border:1px solid rgba(255,255,255,.18);background:rgba(30,41,59,.9);color:#f1f5f9;border-radius:9px;padding:6px 12px;font-size:12px;font-weight:600;transition:transform .08s,background .15s}
.ifl-btn:hover{background:#334155;transform:translateY(-1px)}.ifl-btn:disabled{opacity:.4;cursor:default;transform:none}
.ifl-btn.pri{background:linear-gradient(180deg,#f59e0b,#d97706);border-color:#fbbf24;color:#1c1103}
.ifl-modal{position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:rgba(3,6,12,.6);backdrop-filter:blur(3px);animation:ifl-fade .2s}
.ifl-card{background:linear-gradient(180deg,#151c2b,#0d121c);border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:16px;color:#e2e8f0;min-width:300px;max-width:min(560px,92%);max-height:88%;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.ifl-card h3{margin:0 0 10px;font-size:15px;color:#fde68a}
.ifl-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:12px}
.ifl-battle{position:absolute;inset:0;pointer-events:auto;display:flex;flex-direction:column;color:#f1f5f9;animation:ifl-fade .3s;overflow:hidden}
.ifl-bbg{position:absolute;inset:0;background-size:cover;background-position:center;filter:saturate(1.1) brightness(.7)}
.ifl-bbg::after{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,transparent 30%,rgba(0,0,0,.65))}
.ifl-enemies{position:relative;flex:1;display:flex;align-items:center;justify-content:center;gap:4%;padding:4% 4% 0}
.ifl-enemy{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:default;transition:transform .2s,filter .3s;min-width:90px}
.ifl-enemy.tgt{cursor:pointer}.ifl-enemy.tgt:hover .ifl-epic{filter:drop-shadow(0 0 10px #fde047) brightness(1.15)}
.ifl-enemy.dead{opacity:0;transform:scale(.6) translateY(20px);transition:all .6s}
.ifl-epic{font-size:64px;line-height:1;filter:drop-shadow(0 8px 10px rgba(0,0,0,.6));animation:ifl-bob 2.4s ease-in-out infinite}
.ifl-epic img{height:min(22vh,150px);image-rendering:pixelated}
.ifl-ename{font-size:12px;font-weight:700;text-shadow:0 1px 3px #000}
.ifl-enemy .ifl-bar{width:110px}
.ifl-sts{display:flex;gap:2px;min-height:16px;font-size:13px}
.ifl-sts span{background:rgba(0,0,0,.5);border-radius:5px;padding:0 3px;font-size:11px}
.ifl-bottom{position:relative;display:flex;gap:10px;padding:10px;background:linear-gradient(0deg,rgba(5,8,15,.95),rgba(5,8,15,.75));border-top:1px solid rgba(255,255,255,.12)}
.ifl-party{flex:1;display:flex;flex-direction:column;gap:6px}
.ifl-member{display:grid;grid-template-columns:34px 1fr 1fr 1fr;align-items:center;gap:8px;padding:5px 8px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid transparent;font-size:12px}
.ifl-member.act{border-color:#fbbf24;background:rgba(251,191,36,.1)}
.ifl-member.ko{opacity:.45}
.ifl-face{width:34px;height:34px;border-radius:8px;object-fit:cover;background:#1e293b}
.ifl-cmds{width:min(300px,42%);display:grid;grid-template-columns:1fr 1fr;gap:6px;align-content:start}
.ifl-cmds .wide{grid-column:span 2}
.ifl-log{position:absolute;left:50%;top:10px;transform:translateX(-50%);background:rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:5px 14px;font-size:13px;max-width:80%;text-align:center;pointer-events:none}
.ifl-num{position:absolute;font-weight:900;font-size:22px;pointer-events:none;text-shadow:0 2px 0 #000,0 0 8px rgba(0,0,0,.8);animation:ifl-num 1s ease-out forwards;white-space:nowrap}
.ifl-shake{animation:ifl-shake .35s}
.ifl-flash{position:absolute;inset:0;pointer-events:none;animation:ifl-flash .35s forwards}
@keyframes ifl-fade{from{opacity:0}to{opacity:1}}
@keyframes ifl-bob{50%{transform:translateY(-6px)}}
@keyframes ifl-num{0%{transform:translate(-50%,0) scale(.6);opacity:0}15%{transform:translate(-50%,-14px) scale(1.25);opacity:1}100%{transform:translate(-50%,-54px) scale(1);opacity:0}}
@keyframes ifl-shake{20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
@keyframes ifl-flash{from{opacity:.75}to{opacity:0}}
.ifl-tabs{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
.ifl-tabs .ifl-btn.on{background:#0e7490;border-color:#22d3ee}
.ifl-grid2{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px}
.ifl-muted{color:#94a3b8;font-size:11px}
`;

let cssDone = false;
function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  cssDone = true;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pct = (chance: number) => Math.random() * 100 < chance;

// ─────────────────────────────────────── combatants ───────────────────────────────────────
interface Fighter {
  key: string;
  side: 'party' | 'enemy';
  name: string;
  icon: string;
  image?: string;
  color?: string;
  base: Record<string, number>; // stats before statuses
  hp: number;
  mp: number;
  statuses: ActiveStatus[];
  skills: string[];
  guarding: boolean;
  cooldowns: Record<string, number>;
  enemy?: EnemyDef;
  member?: MemberState;
  elementMods: Partial<Record<string, number>>;
  immunities: string[];
}

// ─────────────────────────────────────── the runtime ───────────────────────────────────────
export class LogicRuntime {
  rules: GameRules;
  host: LogicHost;
  state: LogicState;
  private layer: HTMLDivElement | null = null;
  private hudEl: HTMLDivElement | null = null;
  private modalEl: HTMLDivElement | null = null;
  private battleEl: HTMLDivElement | null = null;
  busy = false;
  readonly t: (typeof T)['ru'];

  constructor(rules: GameRules, host: LogicHost, saved?: LogicState | null) {
    this.rules = rules;
    this.host = host;
    this.t = T[host.lang && host.lang in T ? host.lang : 'en'];
    this.state = saved && saved.members ? saved : this.freshState();
    ensureCss();
  }

  // ── setup & persistence ───────────────────────────────────────────────────────────────
  freshState(): LogicState {
    const chars = this.host.characters();
    const player = chars.find((c) => c.isPlayer) || chars.find((c) => c.id === 'char_hero') || chars[0];
    const partyIds = [player?.id, ...this.rules.characters.filter((c) => c.inParty && c.characterId !== player?.id).map((c) => c.characterId)].filter(Boolean) as string[];
    const level = Math.max(1, this.rules.characters.find((c) => c.characterId === player?.id)?.level || 1);
    const s: LogicState = {
      level,
      xp: this.xpForLevel(level),
      gold: this.rules.startGold || 0,
      statPoints: 0,
      bonus: {},
      members: [],
      bag: {},
      once: {},
      chests: {},
      stock: {},
      steps: 0,
      kills: {},
    };
    this.state = s;
    for (const id of partyIds) {
      const cr = this.rules.characters.find((c) => c.characterId === id);
      const learned = this.rules.skills.filter((sk) => (sk.learnedBy?.length ? sk.learnedBy.includes(id) : id === player?.id) && sk.unlockLevel <= level).map((sk) => sk.id);
      const m: MemberState = { charId: id, hp: 1, mp: 0, statuses: [], skills: Array.from(new Set([...(cr?.skillIds || []), ...learned])), equip: { ...(cr?.equipment || {}) } };
      s.members.push(m);
      m.hp = this.stat(m, 'maxHp');
      m.mp = this.stat(m, 'maxMp');
    }
    return s;
  }

  serialize(): LogicState {
    return JSON.parse(JSON.stringify(this.state));
  }

  reset() {
    this.state = this.freshState();
    this.renderHud();
  }

  get player(): MemberState | undefined {
    return this.state.members[0];
  }

  // ── stats ──────────────────────────────────────────────────────────────────────────────
  itemRules(id: string): ItemRules | undefined {
    return this.rules.items.find((i) => i.itemId === id);
  }

  baseStat(m: MemberState, id: string): number {
    const def = this.rules.stats.find((s) => s.id === id);
    const cr = this.rules.characters.find((c) => c.characterId === m.charId);
    const base = cr?.statOverrides?.[id] ?? def?.base ?? 0;
    const growth = cr?.growthOverrides?.[id] ?? def?.perLevel ?? 0;
    let v = base + growth * (this.state.level - 1) + (this.state.bonus[id] || 0);
    // level-reward bonuses already folded into state.bonus; equipment:
    let mul = 1;
    for (const itemId of Object.values(m.equip)) {
      if (!itemId) continue;
      for (const mod of this.itemRules(itemId)?.statMods || []) {
        if (mod.stat !== id) continue;
        if (mod.op === 'add') v += mod.value;
        else mul *= mod.value;
      }
    }
    v *= mul;
    if (def?.max) v = Math.min(def.max, v);
    return Math.max(0, Math.round(v));
  }

  stat(m: MemberState, id: string): number {
    return this.withStatuses(this.baseStat(m, id), id, m.statuses);
  }

  private withStatuses(v: number, id: string, statuses: ActiveStatus[]): number {
    let add = 0;
    let mul = 1;
    for (const a of statuses) {
      const def = this.rules.statuses.find((s) => s.id === a.id);
      if (!def) continue;
      for (const mod of def.modifiers) {
        if (mod.stat !== id) continue;
        const n = a.stacks || 1;
        if (mod.op === 'add') add += mod.value * n;
        else mul *= Math.pow(mod.value, n);
      }
    }
    return Math.max(0, Math.round((v + add) * mul));
  }

  // ── XP & levels ───────────────────────────────────────────────────────────────────────
  /** Total XP needed to be at `level`. */
  xpForLevel(level: number): number {
    const L = this.rules.leveling;
    if (level <= 1) return 0;
    const n = level - 1;
    switch (L.curve) {
      case 'linear':
        return Math.round(L.baseXp * n);
      case 'exponential': {
        const g = Math.max(1.01, L.growth);
        return Math.round((L.baseXp * (Math.pow(g, n) - 1)) / (g - 1));
      }
      case 'custom': {
        const tbl = L.customTable || [];
        return tbl[n - 1] ?? Math.round((tbl[tbl.length - 1] || L.baseXp) * (1 + (n - tbl.length) * 0.25));
      }
      default:
        return Math.round(L.baseXp * (n + (L.growth * n * (n - 1)) / 2));
    }
  }

  gainXp(amount: number, reason?: string) {
    if (!amount) return;
    const s = this.state;
    s.xp = Math.max(0, s.xp + Math.round(amount));
    if (reason) this.host.toast(`+${Math.round(amount)} ${this.t.gotXp}${reason ? ' · ' + reason : ''}`);
    while (s.level < this.rules.leveling.maxLevel && s.xp >= this.xpForLevel(s.level + 1)) this.levelUp();
    this.changed();
  }

  private levelUp() {
    const s = this.state;
    const before = this.player ? this.rules.stats.map((d) => [d.id, this.baseStat(this.player!, d.id)] as const) : [];
    s.level++;
    s.statPoints += this.rules.leveling.statPointsPerLevel || 0;
    const msgs: string[] = [];
    for (const rw of this.rules.leveling.rewards.filter((r) => r.level === s.level)) {
      for (const [k, v] of Object.entries(rw.statBonus || {})) s.bonus[k] = (s.bonus[k] || 0) + v;
      for (const sk of rw.skillIds || []) this.learnSkill(sk, true);
      for (const it of rw.itemIds || []) this.addItem(it, 1, true);
      if (rw.gold) s.gold += rw.gold;
      if (rw.setVarId) this.host.setVar(rw.setVarId, 'set', rw.setVarValue ?? 'true');
      if (rw.message) msgs.push(rw.message);
    }
    // auto-learn skills by level
    for (const sk of this.rules.skills) {
      if (sk.unlockLevel !== s.level) continue;
      for (const m of s.members) {
        const learner = sk.learnedBy?.length ? sk.learnedBy.includes(m.charId) : m === this.player;
        if (learner && !m.skills.includes(sk.id)) {
          m.skills.push(sk.id);
          msgs.push(`${this.t.learned}: ${sk.icon} ${sk.name}`);
        }
      }
    }
    if (this.rules.leveling.fullHealOnLevelUp) for (const m of s.members) {
      m.hp = this.stat(m, 'maxHp');
      m.mp = this.stat(m, 'maxMp');
    }
    const gains = before
      .map(([id, v]) => {
        const nv = this.baseStat(this.player!, id);
        const d = this.rules.stats.find((x) => x.id === id);
        return nv > v ? `${d?.icon || ''}${d?.name || id} +${nv - v}` : '';
      })
      .filter(Boolean);
    this.host.sfx?.('level');
    this.host.toast(`⭐ ${this.t.levelUp}: ${s.level}! ${gains.slice(0, 4).join(' · ')}${msgs.length ? ' — ' + msgs.join(' · ') : ''}`);
    this.emit('level_up', String(s.level));
  }

  learnSkill(id: string, quiet = false) {
    const sk = this.rules.skills.find((x) => x.id === id);
    const p = this.player;
    if (!sk || !p || p.skills.includes(id)) return;
    p.skills.push(id);
    if (!quiet) this.host.toast(`${this.t.learned}: ${sk.icon} ${sk.name}`);
  }

  addGold(n: number, quiet = false) {
    if (!n) return;
    this.state.gold = Math.max(0, this.state.gold + Math.round(n));
    if (!quiet) this.host.toast(`${n > 0 ? '+' : ''}${Math.round(n)} ${this.rules.combat.currencyIcon || '🪙'}`);
    this.host.sfx?.('coin');
    this.changed();
  }

  // ── inventory ─────────────────────────────────────────────────────────────────────────
  itemInfo(id: string): LogicItemInfo {
    return this.host.items().find((i) => i.id === id) || { id, name: id, icon: '📦' };
  }
  count(id: string): number {
    return this.state.bag[id] || 0;
  }
  addItem(id: string, qty = 1, quiet = false) {
    const ir = this.itemRules(id);
    const max = ir?.stackMax || 99;
    this.state.bag[id] = clamp(this.count(id) + qty, 0, max);
    this.host.onItemOwned?.(id, this.state.bag[id] > 0);
    const info = this.itemInfo(id);
    if (info.linkedFlagId && qty > 0) this.host.setVar(info.linkedFlagId, 'set', 'true');
    if (!quiet && qty > 0) this.host.toast(`+${qty} ${info.icon} ${info.name}`);
    this.emit(qty > 0 ? 'item_obtained' : 'item_used', id);
    this.changed();
  }
  removeItem(id: string, qty = 1) {
    this.state.bag[id] = Math.max(0, this.count(id) - qty);
    if (!this.state.bag[id]) {
      delete this.state.bag[id];
      this.host.onItemOwned?.(id, false);
    }
    this.changed();
  }

  /** Use a consumable on a party member outside battle. */
  useItem(id: string, m: MemberState | undefined = this.player): boolean {
    const ir = this.itemRules(id);
    if (!ir || ir.kind !== 'consumable' || !m || this.count(id) <= 0) return false;
    const maxHp = this.stat(m, 'maxHp');
    const maxMp = this.stat(m, 'maxMp');
    const heal = (ir.healHp || 0) + Math.round((maxHp * (ir.healHpPercent || 0)) / 100);
    m.hp = clamp(m.hp + heal, 0, maxHp);
    m.mp = clamp(m.mp + (ir.healMp || 0), 0, maxMp);
    if (ir.cureStatusIds?.length) m.statuses = m.statuses.filter((a) => !ir.cureStatusIds!.includes(a.id));
    if (ir.applyStatusId) this.applyStatusTo(m.statuses, ir.applyStatusId);
    this.removeItem(id, 1);
    this.host.sfx?.('heal');
    this.emit('item_used', id);
    this.changed();
    return true;
  }

  equip(m: MemberState, itemId: string) {
    const ir = this.itemRules(itemId);
    if (!ir || ir.kind !== 'equipment' || !ir.slot || this.count(itemId) <= 0) return;
    const prev = m.equip[ir.slot];
    if (prev) this.addItem(prev, 1, true);
    m.equip[ir.slot] = itemId;
    this.removeItem(itemId, 1);
    for (const sk of ir.grantSkillIds || []) if (!m.skills.includes(sk)) m.skills.push(sk);
    this.clampVitals(m);
    this.changed();
  }
  unequip(m: MemberState, slot: string) {
    const id = m.equip[slot];
    if (!id) return;
    delete m.equip[slot];
    this.addItem(id, 1, true);
    this.clampVitals(m);
    this.changed();
  }
  private clampVitals(m: MemberState) {
    m.hp = Math.min(m.hp, this.stat(m, 'maxHp'));
    m.mp = Math.min(m.mp, this.stat(m, 'maxMp'));
  }

  healAll(full = true, amount = 0) {
    for (const m of this.state.members) {
      const maxHp = this.stat(m, 'maxHp');
      m.hp = full ? maxHp : clamp(m.hp + amount, 0, maxHp);
      if (full) {
        m.mp = this.stat(m, 'maxMp');
        m.statuses = m.statuses.filter((a) => this.rules.statuses.find((s) => s.id === a.id)?.kind === 'buff');
      }
    }
    this.host.sfx?.('heal');
    this.changed();
  }

  damageParty(amount: number, statusId?: string, label?: string) {
    for (const m of this.state.members) {
      if (m.hp <= 0) continue;
      m.hp = Math.max(0, m.hp - amount);
      if (statusId) this.applyStatusTo(m.statuses, statusId);
    }
    this.host.toast(`${label || this.t.trap} −${amount} HP`);
    this.host.sfx?.('hit');
    this.flashScreen('#ef4444');
    this.checkPartyAlive();
    this.changed();
  }

  private checkPartyAlive() {
    if (this.state.members.every((m) => m.hp <= 0)) this.defeat();
  }

  private defeat() {
    const c = this.rules.combat;
    this.emit('battle_lost', '');
    if (c.onDefeat === 'game_over') {
      this.host.gameOver?.();
      return;
    }
    if (c.onDefeat === 'lose_gold') this.state.gold = Math.round(this.state.gold * (1 - (c.defeatGoldLossPercent || 0) / 100));
    for (const m of this.state.members) {
      m.hp = Math.max(1, Math.round(this.stat(m, 'maxHp') * 0.5));
      m.statuses = [];
    }
    this.host.respawn?.();
    this.changed();
  }

  applyStatusTo(list: ActiveStatus[], id: string) {
    const def = this.rules.statuses.find((s) => s.id === id);
    if (!def) return;
    const ex = list.find((a) => a.id === id);
    if (ex) {
      ex.turns = def.duration;
      if (def.stackable) ex.stacks = Math.min(5, (ex.stacks || 1) + 1);
      if (def.shield) ex.shield = def.shield;
    } else list.push({ id, turns: def.duration, shield: def.shield || undefined, stacks: 1 });
  }

  // ── map steps (poison etc. tick on the map, random encounters) ─────────────────────────────
  onStep(tile?: string) {
    const s = this.state;
    s.steps++;
    this.emit('step', tile || '');
    if (s.steps % 5 === 0) {
      for (const m of s.members) {
        for (const a of [...m.statuses]) {
          const def = this.rules.statuses.find((x) => x.id === a.id);
          if (!def) continue;
          const tick = (def.tickFlat || 0) + Math.round(((def.tickPercent || 0) * this.stat(m, 'maxHp')) / 100);
          if (tick && m.hp > 0) m.hp = clamp(m.hp - tick, 1, this.stat(m, 'maxHp'));
          if (a.turns > 0 && --a.turns <= 0) m.statuses = m.statuses.filter((x) => x !== a);
        }
      }
      this.changed();
    }
    const c = this.rules.combat;
    if (!this.busy && c.encounterRate > 0 && c.encounterEnemyIds.length && (tile === 'grass' || tile === 'flower') && pct(c.encounterRate)) {
      const pool = c.encounterEnemyIds;
      const n = rnd(1, Math.min(3, 1 + Math.floor(s.level / 3)));
      void this.startBattle(Array.from({ length: n }, () => pool[rnd(0, pool.length - 1)]));
    }
  }

  // ── events & rules ────────────────────────────────────────────────────────────────────
  private ruleDepth = 0;
  emit(event: RuleEvent | XpEvent, ref = '', _ctx?: unknown) {
    try {
      this.host.onEvent?.(event, ref);
    } catch {
      /* host observer errors never break the game */
    }
    if (!this.rules.enabled) return;
    // XP rules
    for (const xr of this.rules.xpRules) {
      if (xr.event !== event || (xr.targetId && xr.targetId !== ref)) continue;
      const key = `xp:${xr.id}:${ref}`;
      if (xr.once && this.state.once[key]) continue;
      if (xr.once) this.state.once[key] = true;
      if (xr.gold) this.addGold(xr.gold, true);
      if (xr.xp) this.gainXp(xr.xp, xr.note || undefined);
    }
    if (this.ruleDepth > 6) return; // guard against rule loops
    this.ruleDepth++;
    try {
      for (const r of this.rules.rules) {
        if (!r.enabled || r.event !== event) continue;
        if (r.eventRef && r.event !== 'hp_below' && r.eventRef !== ref) continue;
        if (r.event === 'hp_below') {
          // fires once when HP crosses below the threshold (ref = HP % before the change)
          const thr = Number(r.eventRef || 30);
          const now = this.player ? (this.player.hp / Math.max(1, this.stat(this.player, 'maxHp'))) * 100 : 100;
          if (now >= thr || Number(ref) < thr) continue;
        }
        const onceKey = `rule:${r.id}`;
        if (r.once && this.state.once[onceKey]) continue;
        if (!this.checkConditions(r)) continue;
        if (r.once) this.state.once[onceKey] = true;
        for (const a of r.actions) this.runAction(a);
      }
    } finally {
      this.ruleDepth--;
    }
  }

  checkConditions(r: Pick<LogicRule, 'conditions' | 'match'>): boolean {
    if (!r.conditions.length) return true;
    const results = r.conditions.map((c) => this.checkCondition(c));
    return r.match === 'any' ? results.some(Boolean) : results.every(Boolean);
  }

  checkCondition(c: RuleCondition): boolean {
    const cmp = (a: number | string, b: string) => {
      const na = Number(a);
      const nb = Number(b);
      const num = !Number.isNaN(na) && !Number.isNaN(nb) && b !== '';
      switch (c.op) {
        case 'eq':
          return String(a) === b || (num && na === nb);
        case 'neq':
          return !(String(a) === b || (num && na === nb));
        case 'gt':
          return num && na > nb;
        case 'gte':
          return num && na >= nb;
        case 'lt':
          return num && na < nb;
        case 'lte':
          return num && na <= nb;
        default:
          return Boolean(a);
      }
    };
    const p = this.player;
    switch (c.kind) {
      case 'var':
        return cmp(this.host.getVar(c.ref || '') ?? '', c.value);
      case 'level':
        return cmp(this.state.level, c.value);
      case 'gold':
        return cmp(this.state.gold, c.value);
      case 'has_item':
        return c.op === 'not' ? this.count(c.ref || '') <= 0 : this.count(c.ref || '') >= Math.max(1, Number(c.value) || 1);
      case 'stat':
        return p ? cmp(this.stat(p, c.ref || ''), c.value) : false;
      case 'hp_percent':
        return p ? cmp(Math.round((p.hp / Math.max(1, this.stat(p, 'maxHp'))) * 100), c.value) : false;
      case 'chance':
        return pct(Number(c.value) || 0);
      case 'status': {
        const has = Boolean(p?.statuses.some((a) => a.id === c.ref));
        return c.op === 'not' ? !has : has;
      }
      case 'scene':
        return c.op === 'neq' ? this.host.currentSceneId?.() !== c.ref : this.host.currentSceneId?.() === c.ref;
      default:
        return true;
    }
  }

  runAction(a: RuleAction) {
    const amount = a.amount ?? (Number(a.value) || 0);
    const p = this.player;
    switch (a.kind) {
      case 'give_xp':
        this.gainXp(amount, '');
        break;
      case 'give_gold':
        this.addGold(amount);
        break;
      case 'give_item':
        if (a.ref) this.addItem(a.ref, Math.max(1, amount || 1));
        break;
      case 'remove_item':
        if (a.ref) this.removeItem(a.ref, Math.max(1, amount || 1));
        break;
      case 'set_var':
        if (a.ref) this.host.setVar(a.ref, 'set', a.value ?? '');
        break;
      case 'add_var':
        if (a.ref) this.host.setVar(a.ref, 'add', String(amount));
        break;
      case 'heal':
        if (amount > 0) this.healAll(false, amount);
        else this.healAll(true);
        break;
      case 'damage':
        this.damageParty(Math.max(1, amount));
        break;
      case 'restore_mp':
        for (const m of this.state.members) m.mp = clamp(m.mp + (amount || 9999), 0, this.stat(m, 'maxMp'));
        this.changed();
        break;
      case 'apply_status':
        if (a.ref && p) this.applyStatusTo(p.statuses, a.ref);
        this.changed();
        break;
      case 'cure_status':
        for (const m of this.state.members) m.statuses = a.ref ? m.statuses.filter((x) => x.id !== a.ref) : [];
        this.changed();
        break;
      case 'start_battle':
        if (a.ref) void this.startBattle(a.ref.split(',').map((x) => x.trim()).filter(Boolean), { winNodeId: a.value });
        break;
      case 'open_shop':
        if (a.ref) this.openShop(a.ref);
        break;
      case 'learn_skill':
        if (a.ref) this.learnSkill(a.ref);
        break;
      case 'stat_bonus':
        if (a.ref) {
          this.state.bonus[a.ref] = (this.state.bonus[a.ref] || 0) + amount;
          this.changed();
        }
        break;
      case 'message':
        this.host.toast(a.value || '');
        break;
      case 'goto_node':
        if (a.ref) this.host.gotoNode?.(a.ref);
        break;
      case 'teleport':
        if (a.ref) this.host.teleport?.(a.ref);
        break;
      case 'game_over':
        this.host.gameOver?.();
        break;
    }
  }

  // ── loot & chests ─────────────────────────────────────────────────────────────────────
  rollLoot(tableId?: string): { items: Record<string, number>; gold: number; xp: number } {
    const out = { items: {} as Record<string, number>, gold: 0, xp: 0 };
    const tbl: LootTable | undefined = this.rules.lootTables.find((l) => l.id === tableId);
    if (!tbl) return out;
    const give = (e: LootTable['entries'][number]) => {
      const n = rnd(Math.min(e.min, e.max), Math.max(e.min, e.max));
      if (n <= 0) return;
      if (e.kind === 'gold') out.gold += n;
      else if (e.kind === 'xp') out.xp += n;
      else if (e.kind === 'item' && e.itemId) out.items[e.itemId] = (out.items[e.itemId] || 0) + n;
      else if (e.kind === 'var' && e.varId) this.host.setVar(e.varId, e.varValue ? 'set' : 'add', e.varValue || String(n));
    };
    const luck = this.player ? this.stat(this.player, 'luck') : 0;
    if (tbl.mode === 'weighted') {
      const total = tbl.entries.reduce((s, e) => s + Math.max(0, e.chance), 0);
      for (let r = 0; r < Math.max(1, tbl.rolls); r++) {
        let x = Math.random() * total;
        for (const e of tbl.entries) {
          x -= Math.max(0, e.chance);
          if (x <= 0) {
            give(e);
            break;
          }
        }
      }
    } else {
      for (let r = 0; r < Math.max(1, tbl.rolls); r++) for (const e of tbl.entries) if (pct(e.chance + luck * 0.2)) give(e);
    }
    return out;
  }

  private grantLoot(l: { items: Record<string, number>; gold: number; xp: number }) {
    if (l.gold) this.state.gold += l.gold;
    for (const [id, n] of Object.entries(l.items)) this.addItem(id, n, true);
    if (l.xp) this.gainXp(l.xp);
    this.changed();
  }

  private lootLines(l: { items: Record<string, number>; gold: number; xp: number }): string[] {
    const c = this.rules.combat;
    return [
      ...(l.xp ? [`✨ +${l.xp} ${this.t.xp}`] : []),
      ...(l.gold ? [`${c.currencyIcon || '🪙'} +${l.gold} ${c.currencyName || this.t.gold}`] : []),
      ...Object.entries(l.items).map(([id, n]) => {
        const it = this.itemInfo(id);
        return `${it.icon} ${esc(it.name)} ×${n}`;
      }),
    ];
  }

  /** Opens a chest of the given type. `instanceKey` identifies this particular chest on the map. */
  async openChest(typeId: string, instanceKey: string): Promise<boolean> {
    const ch: ChestType | undefined = this.rules.chests.find((c) => c.id === typeId);
    if (!ch) return false;
    if (this.state.chests[instanceKey] && !ch.respawns) {
      this.host.toast(`${this.t.chest}: ${this.t.empty}`);
      return false;
    }
    if (ch.minLevel && this.state.level < ch.minLevel) {
      this.host.toast(`🔒 ${this.t.needLevel} ${ch.minLevel}`);
      return false;
    }
    if (ch.keyItemId && this.count(ch.keyItemId) <= 0) {
      const k = this.itemInfo(ch.keyItemId);
      this.host.toast(`🔒 ${this.t.needKey}: ${k.icon} ${k.name}`);
      return false;
    }
    if (ch.keyItemId && ch.keyConsumed) this.removeItem(ch.keyItemId, 1);
    this.state.chests[instanceKey] = true;
    this.host.sfx?.('open');
    if (ch.mimicEnemyId && pct(ch.mimicChance ?? 100)) {
      this.host.toast(`😱 ${this.t.mimic}`);
      const res = await this.startBattle([ch.mimicEnemyId]);
      if (res !== 'win') return true;
    }
    if (ch.trapChance && pct(ch.trapChance)) this.damageParty(ch.trapDamage || 5, ch.trapStatusId, `💥 ${this.t.trap}`);
    const loot = this.rollLoot(ch.lootTableId);
    loot.xp += ch.xp || 0;
    this.grantLoot(loot);
    const icon = { wood: '📦', iron: '🧰', gold: '💰', crystal: '💎', cursed: '☠️' }[ch.look] || '📦';
    const lines = this.lootLines(loot);
    await this.modal(`${icon} ${esc(ch.name)}`, lines.length ? lines.map((l) => `<div class="ifl-row">${l}</div>`).join('') : `<div class="ifl-muted">${this.t.empty}</div>`);
    this.emit('chest_opened', ch.id);
    return true;
  }

  // ── UI plumbing ────────────────────────────────────────────────────────────────────────
  private ensureLayer(): HTMLDivElement | null {
    const host = this.host.container();
    if (!host) return null;
    if (!this.layer || !this.layer.isConnected || this.layer.parentElement !== host) {
      this.layer?.remove();
      this.layer = document.createElement('div');
      this.layer.className = 'ifl-layer';
      host.appendChild(this.layer);
      this.hudEl = null;
    }
    return this.layer;
  }

  private lastHpPct = 100;
  private changed() {
    const p = this.player;
    if (p) {
      const now = (p.hp / Math.max(1, this.stat(p, 'maxHp'))) * 100;
      const prev = this.lastHpPct;
      this.lastHpPct = now;
      if (now < prev) this.emit('hp_below', String(prev));
    }
    this.renderHud();
    this.host.onChange?.();
  }

  private flashScreen(color: string) {
    const layer = this.ensureLayer();
    if (!layer) return;
    const f = document.createElement('div');
    f.className = 'ifl-flash';
    f.style.background = color;
    layer.appendChild(f);
    setTimeout(() => f.remove(), 400);
  }

  hudVisible = true;
  renderHud() {
    if (!this.rules.enabled) return;
    const layer = this.ensureLayer();
    const p = this.player;
    if (!layer || !p) return;
    if (!this.hudEl || !this.hudEl.isConnected) {
      this.hudEl = document.createElement('div');
      this.hudEl.className = 'ifl-hud';
      this.hudEl.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-ifl-menu]')) this.openMenu();
      });
      layer.appendChild(this.hudEl);
    }
    this.hudEl.style.display = this.hudVisible && !this.battleEl ? 'flex' : 'none';
    const s = this.state;
    const maxHp = this.stat(p, 'maxHp');
    const maxMp = this.stat(p, 'maxMp');
    const cur = this.xpForLevel(s.level);
    const next = this.xpForLevel(s.level + 1);
    const xpPct = s.level >= this.rules.leveling.maxLevel ? 100 : ((s.xp - cur) / Math.max(1, next - cur)) * 100;
    const sts = p.statuses.map((a) => this.rules.statuses.find((x) => x.id === a.id)?.icon || '').join('');
    this.hudEl.innerHTML = `<b>${this.t.level} ${s.level}</b>
      <div title="HP ${p.hp}/${maxHp}"><div class="ifl-muted">HP ${p.hp}/${maxHp}</div><div class="ifl-bar ifl-hp"><i style="width:${(p.hp / Math.max(1, maxHp)) * 100}%"></i></div></div>
      ${maxMp > 0 ? `<div><div class="ifl-muted">MP ${p.mp}/${maxMp}</div><div class="ifl-bar ifl-mp"><i style="width:${(p.mp / Math.max(1, maxMp)) * 100}%"></i></div></div>` : ''}
      <div><div class="ifl-muted">${this.t.xp} ${s.xp}${s.level < this.rules.leveling.maxLevel ? '/' + next : ''}</div><div class="ifl-bar ifl-xpb"><i style="width:${clamp(xpPct, 0, 100)}%"></i></div></div>
      <span>${this.rules.combat.currencyIcon || '🪙'} ${s.gold}</span>${sts ? `<span>${sts}</span>` : ''}
      <button class="ifl-btn" data-ifl-menu style="padding:3px 9px">☰ ${this.t.menu}${s.statPoints ? ' •' : ''}</button>`;
  }

  /** Generic modal with an OK button. */
  modal(title: string, bodyHtml: string, buttons: { label: string; value: string; primary?: boolean }[] = [{ label: this.t.ok, value: 'ok', primary: true }]): Promise<string> {
    return new Promise((resolve) => {
      const layer = this.ensureLayer();
      if (!layer) return resolve('ok');
      const m = document.createElement('div');
      m.className = 'ifl-modal';
      m.innerHTML = `<div class="ifl-card"><h3>${title}</h3>${bodyHtml}<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">${buttons
        .map((b) => `<button class="ifl-btn ${b.primary ? 'pri' : ''}" data-v="${esc(b.value)}">${esc(b.label)}</button>`)
        .join('')}</div></div>`;
      m.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest('[data-v]') as HTMLElement | null;
        if (!b) return;
        m.remove();
        this.busy = false;
        resolve(b.dataset.v || 'ok');
      });
      this.busy = true;
      layer.appendChild(m);
      (m.querySelector('.pri') as HTMLElement | null)?.focus();
    });
  }

  // ── shop ───────────────────────────────────────────────────────────────────────────────
  openShop(shopId: string) {
    const shop = this.rules.shops.find((s) => s.id === shopId);
    const layer = this.ensureLayer();
    if (!shop || !layer) return;
    this.closeModal();
    let tab: 'buy' | 'sell' = 'buy';
    const m = document.createElement('div');
    m.className = 'ifl-modal';
    this.modalEl = m;
    this.busy = true;
    const cur = this.rules.combat.currencyIcon || '🪙';
    const draw = () => {
      const rows =
        tab === 'buy'
          ? shop.entries
              .map((e) => {
                const it = this.itemInfo(e.itemId);
                const left = e.stock === undefined ? Infinity : (this.state.stock[`${shop.id}:${e.id}`] ?? e.stock);
                const ir = this.itemRules(e.itemId);
                return `<div class="ifl-row"><span>${it.icon} ${esc(it.name)} <span class="ifl-muted">${esc(this.describeItem(ir))}${left !== Infinity ? ` · ${left}` : ''}</span></span>
                <span>${cur} ${e.price} <button class="ifl-btn" data-buy="${e.id}" ${left <= 0 || this.state.gold < e.price ? 'disabled' : ''}>${this.t.buy}</button></span></div>`;
              })
              .join('')
          : Object.entries(this.state.bag)
              .filter(([id]) => this.itemRules(id)?.kind !== 'key')
              .map(([id, n]) => {
                const it = this.itemInfo(id);
                const price = Math.floor(((this.itemRules(id)?.price || 0) * (shop.sellRate ?? 50)) / 100);
                return `<div class="ifl-row"><span>${it.icon} ${esc(it.name)} ×${n}</span><span>${cur} ${price} <button class="ifl-btn" data-sell="${id}" ${price <= 0 ? 'disabled' : ''}>${this.t.sell}</button></span></div>`;
              })
              .join('') || `<div class="ifl-muted">${this.t.empty}</div>`;
      m.innerHTML = `<div class="ifl-card"><h3>🏪 ${esc(shop.name)} <span style="float:right;color:#e2e8f0">${cur} ${this.state.gold}</span></h3>
        ${shop.greeting ? `<div class="ifl-muted" style="margin-bottom:8px">${esc(shop.greeting)}</div>` : ''}
        <div class="ifl-tabs"><button class="ifl-btn ${tab === 'buy' ? 'on' : ''}" data-tab="buy">${this.t.buy}</button><button class="ifl-btn ${tab === 'sell' ? 'on' : ''}" data-tab="sell">${this.t.sell}</button></div>
        ${rows}<div style="text-align:right;margin-top:12px"><button class="ifl-btn pri" data-close>${this.t.close}</button></div></div>`;
    };
    m.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const tb = el.closest('[data-tab]') as HTMLElement | null;
      if (tb) {
        tab = tb.dataset.tab as 'buy' | 'sell';
        draw();
        return;
      }
      const buy = el.closest('[data-buy]') as HTMLElement | null;
      if (buy) {
        const en = shop.entries.find((x) => x.id === buy.dataset.buy);
        if (!en) return;
        const key = `${shop.id}:${en.id}`;
        const left = en.stock === undefined ? Infinity : (this.state.stock[key] ?? en.stock);
        if (left <= 0) return this.host.toast(this.t.outOfStock);
        if (this.state.gold < en.price) return this.host.toast(this.t.notEnough);
        this.state.gold -= en.price;
        if (en.stock !== undefined) this.state.stock[key] = left - 1;
        this.addItem(en.itemId, 1, true);
        this.host.sfx?.('coin');
        draw();
        return;
      }
      const sell = el.closest('[data-sell]') as HTMLElement | null;
      if (sell) {
        const id = sell.dataset.sell!;
        const price = Math.floor(((this.itemRules(id)?.price || 0) * (shop.sellRate ?? 50)) / 100);
        this.removeItem(id, 1);
        this.addGold(price, true);
        draw();
        return;
      }
      if (el.closest('[data-close]')) this.closeModal();
    });
    draw();
    layer.appendChild(m);
  }

  private closeModal() {
    this.modalEl?.remove();
    this.modalEl = null;
    this.busy = false;
    this.changed();
  }

  describeItem(ir?: ItemRules): string {
    if (!ir) return '';
    const parts: string[] = [];
    if (ir.healHp) parts.push(`+${ir.healHp} HP`);
    if (ir.healHpPercent) parts.push(`+${ir.healHpPercent}% HP`);
    if (ir.healMp) parts.push(`+${ir.healMp} MP`);
    if (ir.damage) parts.push(`${ir.damage} dmg`);
    if (ir.cureStatusIds?.length) parts.push(ir.cureStatusIds.map((id) => this.rules.statuses.find((s) => s.id === id)?.icon || '').join('') + ' ✓');
    for (const m of ir.statMods || []) {
      const d = this.rules.stats.find((s) => s.id === m.stat);
      parts.push(`${d?.name || m.stat} ${m.op === 'add' ? (m.value >= 0 ? '+' : '') + m.value : '×' + m.value}`);
    }
    return parts.join(', ');
  }

  // ── hero menu (status / equipment / bag / skills) ───────────────────────────────────────
  openMenu() {
    const layer = this.ensureLayer();
    if (!layer || this.battleEl) return;
    this.closeModal();
    let tab: 'status' | 'equip' | 'bag' | 'skills' = 'status';
    let who = 0;
    const m = document.createElement('div');
    m.className = 'ifl-modal';
    this.modalEl = m;
    this.busy = true;
    const chars = this.host.characters();
    const draw = () => {
      const s = this.state;
      const mem = s.members[who];
      if (!mem) return;
      const ch = chars.find((c) => c.id === mem.charId);
      const tabs = (['status', 'equip', 'bag', 'skills'] as const)
        .map((k) => `<button class="ifl-btn ${tab === k ? 'on' : ''}" data-tab="${k}">${{ status: this.t.status, equip: this.t.equip, bag: this.t.inventory, skills: this.t.skills }[k]}</button>`)
        .join('');
      const party = s.members.length > 1 ? `<div class="ifl-tabs">${s.members.map((mm, i) => `<button class="ifl-btn ${i === who ? 'on' : ''}" data-who="${i}">${esc(chars.find((c) => c.id === mm.charId)?.name || '?')}</button>`).join('')}</div>` : '';
      let body = '';
      if (tab === 'status') {
        body = `<div class="ifl-row"><span>${this.t.level} <b>${s.level}</b></span><span>${this.t.xp} ${s.xp} / ${s.level < this.rules.leveling.maxLevel ? this.xpForLevel(s.level + 1) : 'MAX'}</span></div>
        <div class="ifl-row"><span>HP ${mem.hp}/${this.stat(mem, 'maxHp')}</span><span>MP ${mem.mp}/${this.stat(mem, 'maxMp')}</span></div>
        ${s.statPoints ? `<div class="ifl-muted" style="margin:6px 0">${this.t.points}: <b style="color:#fde68a">${s.statPoints}</b></div>` : ''}
        <div class="ifl-grid2">${this.rules.stats
          .filter((d) => d.id !== 'maxHp' && d.id !== 'maxMp')
          .map((d) => `<div class="ifl-row"><span>${d.icon} ${esc(d.name)}</span><span><b>${this.stat(mem, d.id)}</b>${s.statPoints ? ` <button class="ifl-btn" style="padding:1px 7px" data-pt="${d.id}">+</button>` : ''}</span></div>`)
          .join('')}</div>
        ${mem.statuses.length ? `<div style="margin-top:8px">${mem.statuses.map((a) => { const d = this.rules.statuses.find((x) => x.id === a.id); return d ? `<span class="ifl-muted">${d.icon} ${esc(d.name)}${a.turns ? ' (' + a.turns + ')' : ''}</span>` : ''; }).join(' · ')}</div>` : ''}`;
      } else if (tab === 'equip') {
        const slots = ['weapon', 'shield', 'head', 'body', 'accessory'];
        const names: Record<string, string> = { weapon: this.t.slotWeapon, shield: this.t.slotShield, head: this.t.slotHead, body: this.t.slotBody, accessory: this.t.slotAccessory };
        body = slots
          .map((sl) => {
            const cur = mem.equip[sl];
            const it = cur ? this.itemInfo(cur) : null;
            const options = Object.keys(s.bag).filter((id) => this.itemRules(id)?.kind === 'equipment' && this.itemRules(id)?.slot === sl);
            return `<div class="ifl-row"><span>${names[sl]}: <b>${it ? it.icon + ' ' + esc(it.name) : this.t.none}</b> <span class="ifl-muted">${cur ? esc(this.describeItem(this.itemRules(cur))) : ''}</span></span>
            <span>${cur ? `<button class="ifl-btn" data-uneq="${sl}">${this.t.unequip}</button>` : ''}${options.map((id) => `<button class="ifl-btn" data-eq="${id}" title="${esc(this.describeItem(this.itemRules(id)))}">${this.itemInfo(id).icon}</button>`).join('')}</span></div>`;
          })
          .join('');
      } else if (tab === 'bag') {
        body =
          Object.entries(s.bag)
            .map(([id, n]) => {
              const it = this.itemInfo(id);
              const ir = this.itemRules(id);
              const usable = ir?.kind === 'consumable' && ir.usableOnMap !== false;
              return `<div class="ifl-row"><span>${it.icon} ${esc(it.name)} ×${n} <span class="ifl-muted">${esc(this.describeItem(ir) || it.description || '')}</span></span>${usable ? `<button class="ifl-btn" data-use="${id}">${this.t.use}</button>` : ir?.kind === 'equipment' ? `<button class="ifl-btn" data-eq="${id}">${this.t.equip}</button>` : ''}</div>`;
            })
            .join('') || `<div class="ifl-muted">${this.t.empty}</div>`;
      } else {
        body =
          mem.skills
            .map((id) => this.rules.skills.find((k) => k.id === id))
            .filter(Boolean)
            .map((k) => `<div class="ifl-row"><span>${k!.icon} <b>${esc(k!.name)}</b> <span class="ifl-muted">${esc(k!.description || '')}</span></span><span class="ifl-muted">${k!.mpCost ? k!.mpCost + ' MP' : ''}</span></div>`)
            .join('') || `<div class="ifl-muted">${this.t.none}</div>`;
      }
      m.innerHTML = `<div class="ifl-card" style="min-width:min(460px,92%)"><h3>${ch?.image ? `<img src="${ch.image}" style="width:28px;height:28px;border-radius:6px;object-fit:cover;vertical-align:middle;margin-right:6px">` : ''}${esc(ch?.name || '')} <span style="float:right;color:#e2e8f0">${this.rules.combat.currencyIcon || '🪙'} ${s.gold}</span></h3>${party}<div class="ifl-tabs">${tabs}</div>${body}<div style="text-align:right;margin-top:12px"><button class="ifl-btn pri" data-close>${this.t.close}</button></div></div>`;
    };
    m.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const mem = this.state.members[who];
      const q = (a: string) => (el.closest(`[${a}]`) as HTMLElement | null)?.getAttribute(a);
      if (q('data-tab')) tab = q('data-tab') as typeof tab;
      else if (q('data-who')) who = Number(q('data-who'));
      else if (q('data-pt') && this.state.statPoints > 0) {
        const id = q('data-pt')!;
        const d = this.rules.stats.find((x) => x.id === id);
        this.state.bonus[id] = (this.state.bonus[id] || 0) + Math.max(1, Math.round((d?.perLevel || 1) * 0.5));
        this.state.statPoints--;
        this.changed();
      } else if (q('data-use')) this.useItem(q('data-use')!, mem);
      else if (q('data-eq')) this.equip(mem, q('data-eq')!);
      else if (q('data-uneq')) this.unequip(mem, q('data-uneq')!);
      else if (el.closest('[data-close]')) return this.closeModal();
      else return;
      draw();
    });
    draw();
    layer.appendChild(m);
  }

  // ─────────────────────────────────────── battle ───────────────────────────────────────
  battleResolve: ((r: BattleResult) => void) | null = null;

  startBattle(enemyIds: string[], opts: BattleOptions = {}): Promise<BattleResult> {
    const layer = this.ensureLayer();
    const defs = enemyIds.map((id) => this.rules.enemies.find((e) => e.id === id)).filter(Boolean) as EnemyDef[];
    if (!layer || !defs.length || this.battleEl) return Promise.resolve('win');
    this.closeModal();
    this.busy = true;
    return new Promise<BattleResult>((resolve) => {
      this.battleResolve = resolve;
      new Battle(this, layer, defs, opts, (res) => {
        this.battleEl = null;
        this.busy = false;
        this.battleResolve = null;
        this.changed();
        if (res === 'win' && opts.winNodeId) this.host.gotoNode?.(opts.winNodeId);
        if (res === 'lose') {
          if (opts.loseNodeId) {
            for (const m of this.state.members) m.hp = Math.max(1, m.hp);
            this.host.gotoNode?.(opts.loseNodeId);
          } else if (!opts.simulate) this.defeat();
        }
        resolve(res);
      }).start((el) => {
        this.battleEl = el;
        this.renderHud();
      });
    });
  }

  get lang() {
    return this.t;
  }

  buildFighters(defs: EnemyDef[]): { party: Fighter[]; enemies: Fighter[] } {
    const chars = this.host.characters();
    const party = this.state.members.map((m, i) => {
      const ch = chars.find((c) => c.id === m.charId);
      const base: Record<string, number> = {};
      for (const d of this.rules.stats) base[d.id] = this.baseStat(m, d.id);
      const elementMods: Partial<Record<string, number>> = {};
      for (const it of Object.values(m.equip)) for (const [el, v] of Object.entries(it ? this.itemRules(it)?.elementMods || {} : {})) elementMods[el] = (elementMods[el] ?? 1) * (v as number);
      return { key: 'p' + i, side: 'party', name: ch?.name || '?', icon: '🙂', image: ch?.image, color: ch?.color, base, hp: m.hp, mp: m.mp, statuses: m.statuses.map((a) => ({ ...a })), skills: [...m.skills], guarding: false, cooldowns: {}, member: m, elementMods, immunities: [] } as Fighter;
    });
    const seen: Record<string, number> = {};
    const enemies = defs.map((d, i) => {
      seen[d.id] = (seen[d.id] || 0) + 1;
      const dup = defs.filter((x) => x.id === d.id).length > 1;
      const base = { maxHp: 10, maxMp: 0, atk: 5, def: 3, mag: 3, res: 3, spd: 5, luck: 3, ...d.stats };
      return { key: 'e' + i, side: 'enemy', name: d.name + (dup ? ' ' + String.fromCharCode(64 + seen[d.id]) : ''), icon: d.icon, image: d.imageDataUrl, color: d.color, base, hp: base.maxHp, mp: base.maxMp, statuses: [], skills: d.skills.map((s) => s.skillId), guarding: false, cooldowns: {}, enemy: d, elementMods: d.elementMods || {}, immunities: d.statusImmunities || [] } as Fighter;
    });
    return { party, enemies };
  }

  fstat(f: Fighter, id: string): number {
    return this.withStatuses(f.base[id] ?? 0, id, f.statuses);
  }

  /** Damage calculation shared by battles and the editor's preview. */
  computeDamage(att: Fighter, def: Fighter, sk: Skill): { dmg: number; crit: boolean; miss: boolean; mult: number } {
    const c = this.rules.combat;
    const acc = sk.accuracy ?? 95;
    const evade = Math.max(0, (this.fstat(def, 'spd') - this.fstat(att, 'spd')) * 0.4 + this.fstat(def, 'luck') * 0.1);
    if (!pct(acc - evade)) return { dmg: 0, crit: false, miss: true, mult: 1 };
    const scale = this.fstat(att, sk.scaleStat || 'atk');
    const magical = sk.kind === 'magic' || sk.scaleStat === 'mag';
    let defense = this.fstat(def, magical ? 'res' : 'def') * (1 - (sk.pierce || 0) / 100);
    let raw = scale * (sk.power || 1) + (sk.flat || 0);
    let dmg: number;
    if (c.formula === 'ratio') dmg = raw * (100 / (100 + defense * 3));
    else if (c.formula === 'flat') dmg = raw - defense;
    else dmg = raw - defense / 2;
    const v = (sk.variance || 0) / 100;
    dmg *= 1 + (Math.random() * 2 - 1) * v;
    const crit = pct(c.baseCrit + (sk.critBonus || 0) + this.fstat(att, 'luck') * 0.25);
    if (crit) dmg *= c.critMultiplier || 1.5;
    const mult = def.elementMods[sk.element] ?? 1;
    dmg *= mult;
    if (def.guarding) dmg *= (c.guardReduction ?? 50) / 100;
    defense = 0;
    raw = 0;
    return { dmg: mult < 0 ? Math.round(dmg) : Math.max(c.minDamage ?? 1, Math.round(dmg)), crit, miss: false, mult };
  }
}

// ─────────────────────────────────────── battle controller ───────────────────────────────────────
class Battle {
  private rt: LogicRuntime;
  private layer: HTMLElement;
  private opts: BattleOptions;
  private done: (r: BattleResult) => void;
  private el!: HTMLDivElement;
  private party: Fighter[];
  private enemies: Fighter[];
  private queue: Fighter[] = [];
  private actor: Fighter | null = null;
  private menu: 'main' | 'skills' | 'items' | 'target' = 'main';
  private pending: { skill?: Skill; itemId?: string } | null = null;
  log = '';
  private turn = 0;
  private over = false;
  private defs: EnemyDef[];

  constructor(rt: LogicRuntime, layer: HTMLElement, defs: EnemyDef[], opts: BattleOptions, done: (r: BattleResult) => void) {
    this.rt = rt;
    this.layer = layer;
    this.opts = opts;
    this.done = done;
    this.defs = defs;
    const f = rt.buildFighters(defs);
    this.party = f.party;
    this.enemies = f.enemies;
  }

  private get t() {
    return this.rt.lang;
  }

  start(onMount: (el: HTMLDivElement) => void) {
    this.el = document.createElement('div');
    this.el.className = 'ifl-battle';
    const bg = this.rt.host.battleBackground?.() || '';
    const preset: Record<string, string> = {
      dark: 'radial-gradient(ellipse at 50% 30%,#2b2140,#07060d)',
      forest: 'linear-gradient(180deg,#2f5d3a 0%,#1b3a24 55%,#3b2a1a 56%,#24180e)',
      castle: 'linear-gradient(180deg,#3a3550 0%,#1e1b2b 60%,#4a4038 61%,#2a241f)',
    };
    const look = this.rt.rules.combat.battleBackground;
    this.el.innerHTML = `<div class="ifl-bbg" style="background:${look === 'scene' && bg ? bg : preset[look] || preset.dark}"></div><div class="ifl-enemies"></div><div class="ifl-log"></div><div class="ifl-bottom"><div class="ifl-party"></div><div class="ifl-cmds"></div></div>`;
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.layer.appendChild(this.el);
    onMount(this.el);
    this.rt.emit('battle_start', this.defs.map((d) => d.id).join(','));
    this.say(this.defs.length > 1 ? `⚔ ${this.defs.map((d) => d.name).join(', ')}` : `⚔ ${this.defs[0].name}`);
    this.draw();
    setTimeout(() => this.nextRound(), 500);
  }

  private alive(list: Fighter[]) {
    return list.filter((f) => f.hp > 0);
  }

  private say(msg: string) {
    this.log = msg;
    const l = this.el.querySelector('.ifl-log') as HTMLElement | null;
    if (l) l.textContent = msg;
  }

  private sts(f: Fighter) {
    return f.statuses
      .map((a) => {
        const d = this.rt.rules.statuses.find((x) => x.id === a.id);
        return d ? `<span title="${esc(d.name)}">${d.icon}${a.turns ? a.turns : ''}${a.stacks && a.stacks > 1 ? '×' + a.stacks : ''}</span>` : '';
      })
      .join('');
  }

  private draw() {
    const targeting = this.menu === 'target';
    const tgtSide = this.pending?.skill ? this.targetSide(this.pending.skill) : 'enemy';
    this.el.querySelector('.ifl-enemies')!.innerHTML = this.enemies
      .map((f) => {
        const maxHp = this.rt.fstat(f, 'maxHp');
        return `<div class="ifl-enemy ${f.hp <= 0 ? 'dead' : ''} ${targeting && tgtSide === 'enemy' && f.hp > 0 ? 'tgt' : ''}" data-f="${f.key}">
          <div class="ifl-sts">${this.sts(f)}</div>
          <div class="ifl-epic">${f.image ? `<img src="${f.image}">` : esc(f.icon)}</div>
          <div class="ifl-ename" style="color:${f.enemy?.boss ? '#fca5a5' : '#fff'}">${esc(f.name)} <span class="ifl-muted">${this.t.level}${f.enemy?.level || 1}</span></div>
          <div class="ifl-bar ifl-hp"><i style="width:${(f.hp / Math.max(1, maxHp)) * 100}%"></i></div></div>`;
      })
      .join('');
    this.el.querySelector('.ifl-party')!.innerHTML = this.party
      .map((f) => {
        const maxHp = this.rt.fstat(f, 'maxHp');
        const maxMp = this.rt.fstat(f, 'maxMp');
        return `<div class="ifl-member ${f === this.actor ? 'act' : ''} ${f.hp <= 0 ? 'ko' : ''} ${targeting && tgtSide === 'party' ? 'tgt' : ''}" data-f="${f.key}" style="${targeting && tgtSide === 'party' ? 'cursor:pointer' : ''}">
          ${f.image ? `<img class="ifl-face" src="${f.image}">` : `<div class="ifl-face" style="display:flex;align-items:center;justify-content:center">🙂</div>`}
          <div><b>${esc(f.name)}</b> <span class="ifl-sts" style="display:inline-flex">${this.sts(f)}${f.guarding ? '🛡' : ''}</span></div>
          <div><div class="ifl-muted">HP ${f.hp}/${maxHp}</div><div class="ifl-bar ifl-hp"><i style="width:${(f.hp / Math.max(1, maxHp)) * 100}%"></i></div></div>
          <div>${maxMp ? `<div class="ifl-muted">MP ${f.mp}/${maxMp}</div><div class="ifl-bar ifl-mp"><i style="width:${(f.mp / Math.max(1, maxMp)) * 100}%"></i></div>` : ''}</div></div>`;
      })
      .join('');
    this.drawCmds();
  }

  private drawCmds() {
    const box = this.el.querySelector('.ifl-cmds') as HTMLElement;
    const a = this.actor;
    if (!a || a.side !== 'party' || this.over) {
      box.innerHTML = '';
      return;
    }
    const silenced = a.statuses.some((s) => this.rt.rules.statuses.find((d) => d.id === s.id)?.silence);
    if (this.menu === 'main') {
      const fleeOk = this.opts.canFlee !== false && !this.defs.some((d) => d.boss || d.canFlee === false);
      const hasItems = Object.keys(this.rt.state.bag).some((id) => this.rt.itemRules(id)?.kind === 'consumable' && this.rt.itemRules(id)?.usableInBattle !== false);
      box.innerHTML = `<button class="ifl-btn pri" data-cmd="attack">⚔ ${this.t.attack}</button>
        <button class="ifl-btn" data-cmd="skills" ${silenced || !a.skills.length ? 'disabled' : ''} title="${silenced ? this.t.silenced : ''}">✨ ${this.t.skills}</button>
        <button class="ifl-btn" data-cmd="guard">🛡 ${this.t.guard}</button>
        <button class="ifl-btn" data-cmd="items" ${hasItems ? '' : 'disabled'}>🎒 ${this.t.items}</button>
        <button class="ifl-btn wide" data-cmd="flee" ${fleeOk ? '' : 'disabled'}>🏃 ${this.t.flee}</button>`;
    } else if (this.menu === 'skills') {
      box.innerHTML =
        a.skills
          .map((id) => this.rt.rules.skills.find((s) => s.id === id))
          .filter((s): s is Skill => Boolean(s))
          .map((s) => {
            const cd = a.cooldowns[s.id] || 0;
            const ok = a.mp >= s.mpCost && a.hp > (s.hpCost || 0) && !cd;
            return `<button class="ifl-btn" data-skill="${s.id}" ${ok ? '' : 'disabled'} title="${esc(s.description || '')}">${s.icon} ${esc(s.name)}<br><span class="ifl-muted">${s.mpCost ? s.mpCost + ' MP' : ''}${cd ? ' ⏳' + cd : ''}</span></button>`;
          })
          .join('') + `<button class="ifl-btn wide" data-cmd="back">↩ ${this.t.back}</button>`;
    } else if (this.menu === 'items') {
      box.innerHTML =
        Object.entries(this.rt.state.bag)
          .filter(([id]) => this.rt.itemRules(id)?.kind === 'consumable' && this.rt.itemRules(id)?.usableInBattle !== false)
          .map(([id, n]) => {
            const it = this.rt.itemInfo(id);
            return `<button class="ifl-btn" data-item="${id}">${it.icon} ${esc(it.name)} ×${n}</button>`;
          })
          .join('') + `<button class="ifl-btn wide" data-cmd="back">↩ ${this.t.back}</button>`;
    } else {
      box.innerHTML = `<div class="ifl-muted wide" style="padding:6px">🎯 ${this.t.target}</div><button class="ifl-btn wide" data-cmd="back">↩ ${this.t.back}</button>`;
    }
  }

  private targetSide(sk: Skill): 'enemy' | 'party' {
    return sk.target === 'self' || sk.target === 'ally' || sk.target === 'all_allies' ? 'party' : 'enemy';
  }

  private onClick(e: Event) {
    const el = e.target as HTMLElement;
    const a = this.actor;
    if (!a || a.side !== 'party' || this.over) return;
    const cmd = (el.closest('[data-cmd]') as HTMLElement | null)?.dataset.cmd;
    const skillId = (el.closest('[data-skill]') as HTMLElement | null)?.dataset.skill;
    const itemId = (el.closest('[data-item]') as HTMLElement | null)?.dataset.item;
    const fKey = (el.closest('[data-f]') as HTMLElement | null)?.dataset.f;
    if (cmd === 'back') {
      this.menu = 'main';
      this.pending = null;
      return this.draw();
    }
    if (cmd === 'attack') {
      this.pending = { skill: this.basicAttack() };
      this.menu = 'target';
      if (this.alive(this.enemies).length === 1) return this.commit(this.alive(this.enemies)[0]);
      return this.draw();
    }
    if (cmd === 'skills') {
      this.menu = 'skills';
      return this.drawCmds();
    }
    if (cmd === 'items') {
      this.menu = 'items';
      return this.drawCmds();
    }
    if (cmd === 'guard') return this.doGuard(a);
    if (cmd === 'flee') return this.doFlee();
    if (skillId) {
      const sk = this.rt.rules.skills.find((s) => s.id === skillId)!;
      this.pending = { skill: sk };
      if (sk.kind === 'defend') return this.doGuard(a, sk);
      if (sk.target === 'self') return this.commit(a);
      if (sk.target === 'all_enemies' || sk.target === 'all_allies' || sk.target === 'random_enemy') return this.commit(null);
      const side = this.targetSide(sk);
      const pool = this.alive(side === 'enemy' ? this.enemies : this.party);
      if (pool.length === 1 && side === 'enemy') return this.commit(pool[0]);
      this.menu = 'target';
      return this.draw();
    }
    if (itemId) {
      const ir = this.rt.itemRules(itemId);
      this.pending = { itemId };
      if (ir?.damage) {
        this.menu = 'target';
        return this.draw();
      }
      return this.commit(this.party.length > 1 ? null : a);
    }
    if (fKey && this.menu === 'target' && this.pending) {
      const f = [...this.enemies, ...this.party].find((x) => x.key === fKey);
      if (f && (f.hp > 0 || this.pending.skill?.kind === 'revive')) return this.commit(f);
    }
  }

  private basicAttack(): Skill {
    return (
      this.rt.rules.skills.find((s) => s.id === 'attack') || {
        id: 'attack', name: this.t.attack, icon: '⚔', kind: 'attack', target: 'enemy', element: 'physical', mpCost: 0, scaleStat: 'atk', power: 1, flat: 0, variance: 10, accuracy: 95, critBonus: 0, hits: 1, statuses: [], cooldown: 0, unlockLevel: 1, animation: 'slash',
      }
    );
  }

  private commit(target: Fighter | null) {
    const a = this.actor!;
    const p = this.pending;
    this.menu = 'main';
    this.pending = null;
    this.actor = null;
    this.drawCmds();
    if (p?.itemId) void this.useItem(a, p.itemId, target).then(() => this.next());
    else if (p?.skill) void this.perform(a, p.skill, target).then(() => this.next());
  }

  private wait(ms: number) {
    return new Promise((r) => setTimeout(r, ms * ((this.rt.rules.combat.pace || 650) / 650)));
  }

  private float(f: Fighter, text: string, color: string) {
    if (this.rt.rules.combat.showDamageNumbers === false) return;
    const node = this.el.querySelector(`[data-f="${f.key}"]`) as HTMLElement | null;
    if (!node) return;
    const r = node.getBoundingClientRect();
    const br = this.el.getBoundingClientRect();
    const n = document.createElement('div');
    n.className = 'ifl-num';
    n.textContent = text;
    n.style.color = color;
    n.style.left = `${r.left - br.left + r.width / 2 + (Math.random() * 30 - 15)}px`;
    n.style.top = `${r.top - br.top + r.height * 0.3}px`;
    this.el.appendChild(n);
    setTimeout(() => n.remove(), 1000);
  }

  private shake(f: Fighter) {
    const node = this.el.querySelector(`[data-f="${f.key}"]`) as HTMLElement | null;
    if (!node) return;
    node.classList.remove('ifl-shake');
    void node.offsetWidth;
    node.classList.add('ifl-shake');
  }

  // ── turn loop ─────────────────────────────────────────────────────────────────────────
  private nextRound() {
    if (this.checkEnd()) return;
    this.turn++;
    let all = [...this.alive(this.party), ...this.alive(this.enemies)];
    if (this.turn === 1 && this.opts.initiative === 'ambush') {
      all = this.alive(this.enemies);
      this.say(this.t.ambush);
    } else if (this.turn === 1 && this.opts.initiative === 'preemptive') {
      all = this.alive(this.party);
      this.say(this.t.surprise);
    }
    this.queue = all.sort((x, y) => this.rt.fstat(y, 'spd') + Math.random() * 3 - (this.rt.fstat(x, 'spd') + Math.random() * 3));
    void this.next();
  }

  private async next(): Promise<void> {
    if (this.checkEnd()) return;
    const f = this.queue.shift();
    if (!f) return this.nextRound();
    if (f.hp <= 0) return this.next();
    f.guarding = false;
    for (const k of Object.keys(f.cooldowns)) if (f.cooldowns[k] > 0) f.cooldowns[k]--;
    // start-of-turn status ticks
    const stunned = await this.tickStatuses(f);
    this.draw();
    if (f.hp <= 0) {
      await this.wait(400);
      return this.next();
    }
    if (stunned) {
      this.say(`${f.name} ${this.t.stunned}`);
      await this.wait(700);
      return this.next();
    }
    if (f.side === 'party') {
      this.actor = f;
      this.menu = 'main';
      this.say(`${this.t.turn}: ${f.name}`);
      this.draw();
      return;
    }
    await this.wait(450);
    await this.enemyAct(f);
    this.next();
  }

  private async tickStatuses(f: Fighter): Promise<boolean> {
    let stunned = false;
    for (const a of [...f.statuses]) {
      const d = this.rt.rules.statuses.find((x) => x.id === a.id);
      if (!d) continue;
      if (d.stun) stunned = true;
      const n = a.stacks || 1;
      const tick = ((d.tickFlat || 0) + Math.round(((d.tickPercent || 0) * this.rt.fstat(f, 'maxHp')) / 100)) * n;
      if (tick) {
        const maxHp = this.rt.fstat(f, 'maxHp');
        f.hp = clamp(f.hp - tick, 0, maxHp);
        this.draw();
        this.float(f, tick > 0 ? `${d.icon}-${tick}` : `${d.icon}+${-tick}`, tick > 0 ? '#c084fc' : '#4ade80');
        await this.wait(350);
      }
      if (a.turns > 0 && --a.turns <= 0) f.statuses = f.statuses.filter((x) => x !== a);
    }
    return stunned;
  }

  private async enemyAct(f: Fighter) {
    const d = f.enemy!;
    const hpPct = (f.hp / Math.max(1, this.rt.fstat(f, 'maxHp'))) * 100;
    const usable = d.skills
      .map((u) => ({ u, sk: this.rt.rules.skills.find((s) => s.id === u.skillId) }))
      .filter((x): x is { u: (typeof d.skills)[number]; sk: Skill } => Boolean(x.sk))
      .filter(({ u, sk }) => f.mp >= sk.mpCost && !(f.cooldowns[sk.id] > 0) && (!u.whenHpBelow || hpPct < u.whenHpBelow));
    let choice: Skill = this.basicAttack();
    if (d.ai === 'defensive' && hpPct < 35 && pct(45)) {
      const heal = usable.find((x) => x.sk.kind === 'heal');
      if (heal) choice = heal.sk;
      else return this.doGuard(f);
    } else if (d.ai === 'smart') {
      const heal = usable.find((x) => x.sk.kind === 'heal');
      if (heal && hpPct < 40) choice = heal.sk;
      else if (usable.length) choice = usable.sort((x, y) => y.sk.power * (y.u.weight || 1) - x.sk.power * (x.u.weight || 1))[0].sk;
    } else if (usable.length) {
      const total = usable.reduce((s, x) => s + (x.u.weight || 1), 0) + (d.ai === 'aggressive' ? total0(usable) * 0.2 : total0(usable) * 0.6);
      let r = Math.random() * total;
      for (const x of usable) {
        r -= x.u.weight || 1;
        if (r <= 0) {
          choice = x.sk;
          break;
        }
      }
    }
    if (choice.kind === 'defend') return this.doGuard(f, choice);
    const side = this.targetSide(choice);
    let target: Fighter | null = null;
    if (choice.target === 'enemy') {
      const pool = this.alive(this.party);
      const taunt = pool.find((p) => p.statuses.some((s) => this.rt.rules.statuses.find((x) => x.id === s.id)?.taunt));
      target = taunt || (d.ai === 'smart' ? pool.sort((x, y) => x.hp - y.hp)[0] : pool[rnd(0, pool.length - 1)]);
    } else if (choice.target === 'self' || side === 'party') target = f;
    await this.perform(f, choice, target);
  }

  private async doGuard(f: Fighter, sk?: Skill) {
    f.guarding = true;
    const c = this.rt.rules.combat;
    if (sk?.mpCost) f.mp -= sk.mpCost;
    f.mp = Math.min(this.rt.fstat(f, 'maxMp'), f.mp + (c.guardMpRegen || 0));
    if (sk) for (const st of sk.statuses) if (pct(st.chance)) this.rt.applyStatusTo(f.statuses, st.statusId);
    this.say(`🛡 ${f.name} ${this.t.guards}${sk ? ' — ' + sk.name : ''}`);
    this.actor = null;
    this.draw();
    await this.wait(550);
    if (f.side === 'party') this.next();
  }

  private async doFlee() {
    this.actor = null;
    const c = this.rt.rules.combat;
    const spdP = Math.max(...this.alive(this.party).map((f) => this.rt.fstat(f, 'spd')));
    const spdE = Math.max(...this.alive(this.enemies).map((f) => this.rt.fstat(f, 'spd')));
    if (pct((c.fleeChance || 50) + (spdP - spdE) * 2)) {
      this.say(`🏃 ${this.t.fled}`);
      await this.wait(600);
      return this.finish('fled');
    }
    this.say(this.t.fleeFail);
    this.draw();
    await this.wait(600);
    this.next();
  }

  private async useItem(user: Fighter, itemId: string, target: Fighter | null) {
    const ir = this.rt.itemRules(itemId);
    const it = this.rt.itemInfo(itemId);
    if (!ir) return;
    this.rt.removeItem(itemId, 1);
    this.say(`${user.name} ${this.t.uses} ${it.icon} ${it.name}`);
    if (ir.damage && target) {
      const mult = target.elementMods[ir.element || 'physical'] ?? 1;
      const dmg = Math.max(1, Math.round(ir.damage * mult));
      this.hurt(target, dmg, false, user);
    } else {
      const tgts = target ? [target] : this.alive(this.party);
      for (const t of tgts) {
        const maxHp = this.rt.fstat(t, 'maxHp');
        const heal = (ir.healHp || 0) + Math.round((maxHp * (ir.healHpPercent || 0)) / 100);
        if (heal) {
          t.hp = clamp(t.hp + heal, 0, maxHp);
          this.float(t, `+${heal}`, '#4ade80');
        }
        if (ir.healMp) {
          t.mp = clamp(t.mp + ir.healMp, 0, this.rt.fstat(t, 'maxMp'));
          this.float(t, `+${ir.healMp} MP`, '#60a5fa');
        }
        if (ir.cureStatusIds?.length) t.statuses = t.statuses.filter((a) => !ir.cureStatusIds!.includes(a.id));
        if (ir.applyStatusId) this.rt.applyStatusTo(t.statuses, ir.applyStatusId);
        if (!target) break; // potions affect one member when used by a single-member party
      }
      this.rt.host.sfx?.('heal');
    }
    this.draw();
    await this.wait(650);
  }

  private hurt(t: Fighter, dmg: number, crit: boolean, from: Fighter | null) {
    // shields absorb first
    for (const a of t.statuses) {
      if (!a.shield || dmg <= 0) continue;
      const used = Math.min(a.shield, dmg);
      a.shield -= used;
      dmg -= used;
      if (a.shield <= 0) t.statuses = t.statuses.filter((x) => x !== a);
    }
    if (dmg < 0) {
      // absorb element
      const maxHp = this.rt.fstat(t, 'maxHp');
      t.hp = clamp(t.hp - dmg, 0, maxHp);
      this.float(t, `+${-dmg}`, '#4ade80');
      return;
    }
    t.hp = Math.max(0, t.hp - dmg);
    this.float(t, `${crit ? '💥' : ''}${dmg}`, crit ? '#fde047' : '#fff');
    this.shake(t);
    this.rt.host.sfx?.(crit ? 'crit' : 'hit');
    // wake up / reflect
    t.statuses = t.statuses.filter((a) => !this.rt.rules.statuses.find((d) => d.id === a.id)?.breaksOnHit);
    const refl = t.statuses.reduce((s, a) => s + (this.rt.rules.statuses.find((d) => d.id === a.id)?.reflectPercent || 0), 0);
    if (refl && from && from !== t) {
      const back = Math.round((dmg * refl) / 100);
      if (back > 0) {
        from.hp = Math.max(0, from.hp - back);
        this.float(from, `↩${back}`, '#f0abfc');
      }
    }
  }

  private async perform(a: Fighter, sk: Skill, target: Fighter | null) {
    a.mp = Math.max(0, a.mp - (sk.mpCost || 0));
    if (sk.hpCost) a.hp = Math.max(1, a.hp - sk.hpCost);
    if (sk.cooldown) a.cooldowns[sk.id] = sk.cooldown + 1;
    const foes = a.side === 'party' ? this.enemies : this.party;
    const friends = a.side === 'party' ? this.party : this.enemies;
    let targets: Fighter[];
    switch (sk.target) {
      case 'all_enemies':
        targets = this.alive(foes);
        break;
      case 'all_allies':
        targets = sk.kind === 'revive' ? friends : this.alive(friends);
        break;
      case 'random_enemy': {
        const pool = this.alive(foes);
        targets = Array.from({ length: Math.max(1, sk.hits) }, () => pool[rnd(0, pool.length - 1)]).filter(Boolean);
        break;
      }
      case 'self':
        targets = [a];
        break;
      default:
        targets = target ? [target] : this.alive(sk.target === 'ally' ? friends : foes).slice(0, 1);
    }
    this.say(`${sk.icon} ${a.name} ${this.t.uses} ${sk.name}`);
    this.draw();
    await this.wait(380);
    const hits = sk.target === 'random_enemy' ? 1 : Math.max(1, sk.hits || 1);
    for (const t of targets) {
      for (let h = 0; h < hits; h++) {
        if (t.hp <= 0 && sk.kind !== 'revive') break;
        if (sk.kind === 'heal' || sk.kind === 'revive') {
          if (sk.kind === 'revive' && t.hp > 0) continue;
          const maxHp = this.rt.fstat(t, 'maxHp');
          const amount = Math.max(1, Math.round(this.rt.fstat(a, sk.scaleStat || 'mag') * (sk.power || 1) + (sk.flat || 0)));
          t.hp = clamp(t.hp + amount, 0, maxHp);
          this.float(t, `+${amount}`, '#4ade80');
          this.rt.host.sfx?.('heal');
        } else if (sk.kind === 'attack' || sk.kind === 'magic' || sk.kind === 'drain') {
          const r = this.rt.computeDamage(a, t, sk);
          if (r.miss) {
            this.float(t, this.t.miss, '#94a3b8');
            this.rt.host.sfx?.('miss');
          } else {
            if (r.mult === 0) this.float(t, this.t.immune, '#94a3b8');
            else {
              if (r.mult >= 1.5) this.float(t, this.t.weak, '#f97316');
              this.hurt(t, r.dmg, r.crit, a);
              if (sk.kind === 'drain' && r.dmg > 0) {
                const back = Math.round((r.dmg * (sk.drainPercent || 50)) / 100);
                a.hp = Math.min(this.rt.fstat(a, 'maxHp'), a.hp + back);
                this.float(a, `+${back}`, '#4ade80');
              }
            }
          }
        }
        this.draw();
        await this.wait(260);
      }
      // statuses
      for (const st of sk.statuses) {
        const who = st.target === 'self' ? a : t;
        if (who.hp <= 0 || who.immunities.includes(st.statusId)) continue;
        if (pct(st.chance)) {
          this.rt.applyStatusTo(who.statuses, st.statusId);
          const d = this.rt.rules.statuses.find((x) => x.id === st.statusId);
          if (d) this.float(who, `${d.icon} ${d.name}`, d.kind === 'buff' ? '#86efac' : '#fca5a5');
        }
      }
      if (sk.removeStatusIds?.length) t.statuses = t.statuses.filter((x) => !sk.removeStatusIds!.includes(x.id));
    }
    this.draw();
    await this.wait(420);
  }

  private checkEnd(): boolean {
    if (this.over) return true;
    if (!this.alive(this.enemies).length) {
      void this.victory();
      return true;
    }
    if (!this.alive(this.party).length) {
      void this.lose();
      return true;
    }
    return false;
  }

  private syncBack() {
    this.party.forEach((f) => {
      if (!f.member) return;
      f.member.hp = f.hp;
      f.member.mp = f.mp;
      // keep only lasting statuses after battle
      f.member.statuses = f.statuses.filter((a) => a.turns === 0 || this.rt.rules.statuses.find((d) => d.id === a.id)?.tickFlat || this.rt.rules.statuses.find((d) => d.id === a.id)?.tickPercent);
    });
  }

  private async victory() {
    this.over = true;
    this.actor = null;
    this.syncBack();
    this.draw();
    this.rt.host.sfx?.('win');
    let xp = 0;
    let gold = 0;
    const items: Record<string, number> = {};
    for (const e of this.enemies) {
      const d = e.enemy!;
      xp += d.xp || 0;
      gold += d.gold || 0;
      const l = this.rt.rollLoot(d.lootTableId);
      xp += l.xp;
      gold += l.gold;
      for (const [k, v] of Object.entries(l.items)) items[k] = (items[k] || 0) + v;
      this.rt.state.kills[d.id] = (this.rt.state.kills[d.id] || 0) + 1;
    }
    await this.wait(500);
    const lvlBefore = this.rt.state.level;
    const lines = (this.rt as unknown as { lootLines: (l: unknown) => string[] }).lootLines({ items, gold, xp });
    this.rt.state.gold += gold;
    for (const [id, n] of Object.entries(items)) this.rt.addItem(id, n, true);
    for (const e of this.enemies) this.rt.emit('enemy_defeated', e.enemy!.id);
    this.rt.gainXp(xp);
    this.rt.emit('battle_won', this.defs.map((d) => d.id).join(','));
    const lvl = this.rt.state.level > lvlBefore ? `<div class="ifl-row" style="color:#fde68a">⭐ ${this.t.levelUp}: ${this.rt.state.level}</div>` : '';
    this.el.querySelector('.ifl-cmds')!.innerHTML = '';
    await this.rt.modal(`🏆 ${this.t.victory}`, lines.map((l) => `<div class="ifl-row">${l}</div>`).join('') + lvl);
    this.finish('win');
  }

  private async lose() {
    this.over = true;
    this.actor = null;
    this.syncBack();
    this.draw();
    this.rt.host.sfx?.('lose');
    await this.wait(500);
    await this.rt.modal(`💀 ${this.t.defeat}`, '');
    this.finish('lose');
  }

  private finish(r: BattleResult) {
    this.over = true;
    if (r !== 'win' && r !== 'lose') this.syncBack();
    this.el.remove();
    this.done(r);
  }
}

function total0(list: { u: { weight: number } }[]): number {
  return list.reduce((s, x) => s + (x.u.weight || 1), 0);
}

export function createLogic(rules: GameRules, host: LogicHost, saved?: LogicState | null): LogicRuntime {
  return new LogicRuntime(rules, host, saved);
}
