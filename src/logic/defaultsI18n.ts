import type { GameRules } from '../types/rules';

export type RulesLang = 'ru' | 'en' | 'zh' | 'ja' | 'ko';

/** Translations of the starter rule-set texts: key → [en, zh, ja, ko] (Russian is the source in defaults.ts). */
const TX: Record<string, [string, string, string, string]> = {
  'stat.maxHp': ['Health', '生命', 'HP', '체력'],
  'stat.maxMp': ['Mana', '魔力', 'MP', '마나'],
  'stat.atk': ['Attack', '攻击', '攻撃力', '공격력'],
  'stat.def': ['Defense', '防御', '防御力', '방어력'],
  'stat.mag': ['Magic', '魔法', '魔力', '마법'],
  'stat.res': ['Resistance', '抗性', '魔法防御', '저항'],
  'stat.spd': ['Speed', '速度', '素早さ', '속도'],
  'stat.luck': ['Luck', '幸运', '運', '행운'],
  'reward.lr3': ['You feel tougher!', '你变得更强韧了！', 'たくましくなった！', '더 강인해졌다!'],
  'reward.lr5': ['New skill unlocked: “Shield Wall”', '解锁技能“盾墙”', 'スキル「シールドウォール」を習得', '스킬 “방패의 벽” 해금'],
  'reward.lr10': ['Your mastery grows', '你的技艺更加精湛', '腕前が上がった', '실력이 늘었다'],
  'xp.x1': ['Chest', '宝箱', '宝箱', '상자'],
  'xp.x2': ['New location', '新地点', '新しい場所', '새로운 장소'],
  'xp.x3': ['New acquaintance', '结识新朋友', '出会い', '새로운 만남'],
  'xp.x4': ['Event', '事件', 'イベント', '이벤트'],
  'status.poison': ['Poison', '中毒', '毒', '독'],
  'status.burn': ['Burn', '灼烧', 'やけど', '화상'],
  'status.stun': ['Stun', '眩晕', 'スタン', '기절'],
  'status.sleep': ['Sleep', '睡眠', '睡眠', '수면'],
  'status.weak': ['Weakness', '虚弱', '衰弱', '약화'],
  'status.silence': ['Silence', '沉默', '沈黙', '침묵'],
  'status.rage': ['Rage', '狂怒', '激怒', '분노'],
  'status.guard_up': ['Armor', '护甲', '鉄壁', '철벽'],
  'status.regen': ['Regeneration', '再生', 'リジェネ', '재생'],
  'status.haste': ['Haste', '加速', 'ヘイスト', '가속'],
  'status.barrier': ['Barrier', '屏障', 'バリア', '보호막'],
  'status.thorns': ['Thorns', '荆棘', 'トゲ', '가시'],
  'skill.attack': ['Attack', '攻击', 'こうげき', '공격'],
  'skill.power_strike': ['Power Strike', '强力一击', 'パワーストライク', '강타'],
  'skill.power_strike.desc': ['x1.8 damage, may stun', '1.8 倍伤害，可能眩晕', '1.8倍ダメージ、スタンの可能性', '1.8배 피해, 기절 확률'],
  'skill.fireball': ['Fireball', '火球术', 'ファイアボール', '파이어볼'],
  'skill.fireball.desc': ['Fire magic, sets on fire', '火系魔法，造成灼烧', '炎の魔法、やけどを与える', '불 마법, 화상을 입힘'],
  'skill.heal': ['Heal', '治疗', 'ヒール', '치유'],
  'skill.heal.desc': ['Restores HP', '恢复 HP', 'HP を回復', 'HP 회복'],
  'skill.shield_wall': ['Shield Wall', '盾墙', 'シールドウォール', '방패의 벽'],
  'skill.shield_wall.desc': ['Guard + armor buff, enemies target you', '防御 + 护甲增益，吸引敌人攻击', '防御＋鉄壁、敵の攻撃を引きつける', '방어 + 철벽 버프, 적의 공격을 끌어들임'],
  'skill.chain_lightning': ['Chain Lightning', '连锁闪电', 'チェインライトニング', '연쇄 번개'],
  'skill.chain_lightning.desc': ['Hits all enemies', '攻击所有敌人', '敵全体を攻撃', '모든 적을 공격'],
  'skill.battle_cry': ['Battle Cry', '战吼', 'ウォークライ', '함성'],
  'skill.battle_cry.desc': ['Rage on yourself', '为自己施加狂怒', '自分を激怒状態にする', '자신에게 분노 부여'],
  'skill.bite': ['Venom Bite', '毒咬', '毒の牙', '독니'],
  'skill.dark_bolt': ['Dark Bolt', '暗影箭', 'ダークボルト', '암흑 화살'],
  'skill.drain': ['Drain', '吸血', 'ドレイン', '흡혈'],
  'enemy.slime': ['Slime', '史莱姆', 'スライム', '슬라임'],
  'enemy.wolf': ['Wolf', '狼', 'オオカミ', '늑대'],
  'enemy.skeleton': ['Skeleton', '骷髅', 'スケルトン', '해골'],
  'enemy.mimic': ['Mimic', '宝箱怪', 'ミミック', '미믹'],
  'enemy.lich': ['Lich', '巫妖', 'リッチ', '리치'],
  'loot.lt_common': ['Common loot', '普通战利品', '通常の戦利品', '일반 전리품'],
  'loot.lt_rare': ['Rare loot', '稀有战利品', 'レアな戦利品', '희귀 전리품'],
  'loot.lt_boss': ['Boss treasure', '首领宝藏', 'ボスの財宝', '보스 보물'],
  'chest.chest_wood': ['Wooden chest', '木箱', '木の宝箱', '나무 상자'],
  'chest.chest_iron': ['Iron chest', '铁箱', '鉄の宝箱', '철 상자'],
  'chest.chest_gold': ['Golden chest', '金箱', '金の宝箱', '황금 상자'],
  'chest.chest_cursed': ['Suspicious chest', '可疑的宝箱', '怪しい宝箱', '수상한 상자'],
  'shop.shop_general': ['Merchant’s shop', '商人的店铺', '商人の店', '상인의 가게'],
  'shop.shop_general.greeting': ['Welcome, traveler!', '欢迎你，旅行者！', 'ようこそ、旅の方！', '어서 오세요, 여행자님!'],
  'rule.r1': ['Low HP warning', '低生命警告', 'HP 低下の警告', '체력 부족 경고'],
  'rule.r1.a1': ['⚠ Health is low — drink a potion!', '⚠ 生命值很低——快喝药水！', '⚠ HP が少ない — ポーションを飲もう！', '⚠ 체력이 얼마 남지 않았습니다 — 포션을 마시세요!'],
  'rule.r2': ['Level 5 reward', '5 级奖励', 'レベル5の報酬', '5레벨 보상'],
  currency: ['Gold', '金币', 'ゴールド', '골드'],
  'item.__potion': ['Healing Potion', '治疗药水', 'ポーション', '회복 포션'],
  'item.__potion.desc': ['Restores 30 HP', '恢复 30 HP', 'HP を 30 回復', 'HP 30 회복'],
  'item.__ether': ['Ether', '以太', 'エーテル', '에테르'],
  'item.__ether.desc': ['Restores 15 MP', '恢复 15 MP', 'MP を 15 回復', 'MP 15 회복'],
  'item.__elixir': ['Elixir', '万能药', 'エリクサー', '엘릭서'],
  'item.__elixir.desc': ['Full recovery', '完全恢复', '完全回復', '완전 회복'],
  'item.__antidote': ['Antidote', '解毒剂', '毒消し', '해독제'],
  'item.__antidote.desc': ['Cures poison and burn', '解除中毒和灼烧', '毒とやけどを治す', '독과 화상 치료'],
  'item.__bomb': ['Bomb', '炸弹', '爆弾', '폭탄'],
  'item.__bomb.desc': ['35 fire damage', '35 点火焰伤害', '炎属性 35 ダメージ', '화염 피해 35'],
  'item.__sword': ['Steel Sword', '钢剑', 'はがねの剣', '강철 검'],
  'item.__sword.desc': ['Attack +6', '攻击 +6', '攻撃力 +6', '공격력 +6'],
  'item.__armor': ['Chain Mail', '锁子甲', 'くさりかたびら', '사슬 갑옷'],
  'item.__armor.desc': ['Defense +5, HP +15', '防御 +5，HP +15', '防御力 +5、HP +15', '방어력 +5, HP +15'],
  'item.__key': ['Key', '钥匙', 'カギ', '열쇠'],
  'item.__key.desc': ['Opens iron chests', '可打开铁箱', '鉄の宝箱を開ける', '철 상자를 엽니다'],
};

const IDX: Record<Exclude<RulesLang, 'ru'>, number> = { en: 0, zh: 1, ja: 2, ko: 3 };

/** Text for a starter-rules key in a language; `ru` is the Russian original. */
export function rulesText(lang: RulesLang, key: string, ru: string): string {
  if (lang === 'ru') return ru;
  return TX[key]?.[IDX[lang]] ?? ru;
}

/** Applies `fn(key, text)` to every starter-set text of a rule-set (stats, skills, enemies, chests, …). */
function mapRuleTexts(r: GameRules, fn: (key: string, text: string) => string): GameRules {
  const T = (key: string, v: string | undefined) => (v ? fn(key, v) : v);
  return {
    ...r,
    stats: r.stats.map((s) => ({ ...s, name: T('stat.' + s.id, s.name)! })),
    leveling: { ...r.leveling, rewards: r.leveling.rewards.map((w) => ({ ...w, message: T('reward.' + w.id, w.message) })) },
    xpRules: r.xpRules.map((x) => ({ ...x, note: T('xp.' + x.id, x.note) })),
    statuses: r.statuses.map((s) => ({ ...s, name: T('status.' + s.id, s.name)! })),
    skills: r.skills.map((s) => ({ ...s, name: T('skill.' + s.id, s.name)!, description: T('skill.' + s.id + '.desc', s.description) })),
    enemies: r.enemies.map((e) => ({ ...e, name: T('enemy.' + e.id, e.name)! })),
    lootTables: r.lootTables.map((l) => ({ ...l, name: T('loot.' + l.id, l.name)! })),
    chests: r.chests.map((c) => ({ ...c, name: T('chest.' + c.id, c.name)! })),
    shops: r.shops.map((s) => ({ ...s, name: T('shop.' + s.id, s.name)!, greeting: T('shop.' + s.id + '.greeting', s.greeting) })),
    rules: r.rules.map((x) => ({
      ...x,
      name: T('rule.' + x.id, x.name)!,
      actions: x.actions.map((a) => (typeof a.value === 'string' ? { ...a, value: T('rule.' + x.id + '.' + a.id, a.value)! } : a)),
    })),
    combat: { ...r.combat, currencyName: T('currency', r.combat.currencyName || 'Золото')! },
  };
}

/** Rewrites the Russian starter texts of a freshly built default rule-set into another language. */
export function localizeDefaultRules(r: GameRules, lang: RulesLang): GameRules {
  if (lang === 'ru') return r;
  return mapRuleTexts(r, (key, ru) => rulesText(lang, key, ru));
}

/**
 * Brings untouched starter texts of a saved rule-set into `lang` (e.g. the project was created with
 * Russian defaults but the game language is English). Texts the author renamed are left alone.
 */
export function relocalizeRules(r: GameRules, lang: RulesLang, ruBase: GameRules): GameRules {
  const ru: Record<string, string> = {};
  mapRuleTexts(ruBase, (key, v) => ((ru[key] = v), v));
  return mapRuleTexts(r, (key, v) => {
    const src = ru[key];
    if (src === undefined) return v;
    const known = v === src || (TX[key] || []).includes(v);
    return known ? rulesText(lang, key, src) : v;
  });
}
