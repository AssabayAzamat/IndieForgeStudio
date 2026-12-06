import { getUiLang, pickLang } from '../i18n/extra';
import type { ScenePropCategory, ScenePropType } from '../types/game';

export interface ScenePropCatalogItem {
  type: Exclude<ScenePropType, 'custom'>;
  category: Exclude<ScenePropCategory, 'custom'>;
  label: string;
  color: string;
  defaultScale: number;
}

export const SCENE_PROP_CATEGORIES: Exclude<ScenePropCategory, 'custom'>[] = [
  'nature',
  'buildings',
  'interior',
  'magic',
  'items',
  'scifi',
];

export const SCENE_PROP_CATALOG: ScenePropCatalogItem[] = [
  // Nature
  { type: 'tree', category: 'nature', label: 'Pine Tree', color: '#22c55e', defaultScale: 1.5 },
  { type: 'oak_tree', category: 'nature', label: 'Oak Tree', color: '#16a34a', defaultScale: 1.6 },
  { type: 'bush', category: 'nature', label: 'Berry Bush', color: '#4ade80', defaultScale: 1.1 },
  { type: 'rock', category: 'nature', label: 'Boulder', color: '#94a3b8', defaultScale: 1.2 },
  { type: 'waterfall', category: 'nature', label: 'Water Spring', color: '#38bdf8', defaultScale: 1.5 },
  { type: 'moon', category: 'nature', label: 'Glowing Moon', color: '#fef08a', defaultScale: 1.4 },

  // Buildings
  { type: 'house', category: 'buildings', label: 'Cottage', color: '#f59e0b', defaultScale: 1.8 },
  { type: 'castle', category: 'buildings', label: 'Castle Tower', color: '#94a3b8', defaultScale: 2.0 },
  { type: 'tavern', category: 'buildings', label: 'Tavern / Shop', color: '#fb923c', defaultScale: 1.8 },
  { type: 'bridge', category: 'buildings', label: 'Stone Bridge', color: '#cbd5e1', defaultScale: 1.7 },
  { type: 'fence', category: 'buildings', label: 'Wooden Fence', color: '#b45309', defaultScale: 1.3 },
  { type: 'ruins_arch', category: 'buildings', label: 'Ruined Arch', color: '#94a3b8', defaultScale: 1.7 },

  // Interior
  { type: 'table', category: 'interior', label: 'Wooden Table', color: '#d97706', defaultScale: 1.3 },
  { type: 'chair', category: 'interior', label: 'Armchair / Throne', color: '#ef4444', defaultScale: 1.2 },
  { type: 'bed', category: 'interior', label: 'Cozy Bed', color: '#f87171', defaultScale: 1.5 },
  { type: 'bookshelf', category: 'interior', label: 'Bookshelf', color: '#b45309', defaultScale: 1.6 },
  { type: 'window_frame', category: 'interior', label: 'Window', color: '#38bdf8', defaultScale: 1.3 },
  { type: 'carpet', category: 'interior', label: 'Ornate Rug', color: '#e11d48', defaultScale: 1.6 },

  // Lights & Magic
  { type: 'campfire', category: 'magic', label: 'Campfire', color: '#fb923c', defaultScale: 1.2 },
  { type: 'lantern', category: 'magic', label: 'Lantern Post', color: '#fde047', defaultScale: 1.4 },
  { type: 'torch', category: 'magic', label: 'Wall Torch', color: '#f97316', defaultScale: 1.1 },
  { type: 'portal', category: 'magic', label: 'Magic Portal', color: '#a855f7', defaultScale: 1.7 },
  { type: 'crystal', category: 'magic', label: 'Star Crystal', color: '#38bdf8', defaultScale: 1.3 },
  { type: 'altar', category: 'magic', label: 'Runic Altar', color: '#c084fc', defaultScale: 1.5 },

  // Items & Props
  { type: 'chest', category: 'items', label: 'Treasure Chest', color: '#eab308', defaultScale: 1.1 },
  { type: 'pillar', category: 'items', label: 'Ancient Pillar', color: '#cbd5e1', defaultScale: 1.6 },
  { type: 'barrel', category: 'items', label: 'Oak Barrel', color: '#b45309', defaultScale: 1.1 },
  { type: 'crate', category: 'items', label: 'Supply Crate', color: '#d97706', defaultScale: 1.1 },
  { type: 'signpost', category: 'items', label: 'Signpost', color: '#fbbf24', defaultScale: 1.2 },
  { type: 'potion_bottle', category: 'items', label: 'Elixir Flask', color: '#ec4899', defaultScale: 1.0 },

  // Sci-Fi / Modern
  { type: 'holo_screen', category: 'scifi', label: 'Holo Terminal', color: '#22d3ee', defaultScale: 1.5 },
  { type: 'neon_sign', category: 'scifi', label: 'Neon Sign', color: '#f472b6', defaultScale: 1.5 },
  { type: 'capsule', category: 'scifi', label: 'Stasis Pod', color: '#38bdf8', defaultScale: 1.7 },
  { type: 'street_lamp', category: 'scifi', label: 'Cyber Lamp', color: '#2ce8f5', defaultScale: 1.6 },
  { type: 'crate_metal', category: 'scifi', label: 'Tech Container', color: '#64748b', defaultScale: 1.3 },
];

export const SCENE_PROP_SVG_MAP: Record<Exclude<ScenePropType, 'custom'>, string> = {
  tree: '<rect x="27" y="44" width="10" height="16" rx="2" fill="#78350f"/><polygon points="32,6 12,32 52,32" fill="#15803d"/><polygon points="32,16 10,46 54,46" fill="#166534"/>',
  oak_tree: '<rect x="27" y="38" width="10" height="22" rx="3" fill="#78350f"/><circle cx="32" cy="24" r="18" fill="#16a34a"/><circle cx="20" cy="28" r="11" fill="#22c55e"/><circle cx="44" cy="28" r="11" fill="#15803d"/>',
  bush: '<circle cx="22" cy="40" r="12" fill="#16a34a"/><circle cx="42" cy="40" r="12" fill="#15803d"/><circle cx="32" cy="34" r="14" fill="#22c55e"/><circle cx="26" cy="34" r="2.2" fill="#f43f5e"/><circle cx="38" cy="37" r="2.2" fill="#f43f5e"/><circle cx="31" cy="42" r="2.2" fill="#f43f5e"/>',
  rock: '<polygon points="12,50 18,26 36,18 52,32 54,50" fill="#64748b"/><polygon points="18,26 36,18 39,34 20,40" fill="#94a3b8"/>',
  waterfall: '<rect x="18" y="10" width="28" height="44" rx="6" fill="#0ea5e9" opacity="0.85"/><path d="M24 10 L24 52 M34 10 L34 52 M42 10 L42 52" stroke="#bae6fd" stroke-width="3" stroke-linecap="round"/><ellipse cx="32" cy="54" rx="22" ry="6" fill="#7dd3fc" opacity="0.7"/>',
  moon: '<circle cx="32" cy="32" r="18" fill="#fef08a" opacity="0.92"/><circle cx="39" cy="27" r="14" fill="#0f172a" opacity="0.35"/>',

  house: '<polygon points="32,8 8,28 56,28" fill="#b91c1c"/><rect x="13" y="28" width="38" height="28" rx="2" fill="#fde68a"/><rect x="27" y="38" width="10" height="18" rx="1" fill="#78350f"/><rect x="17" y="34" width="7" height="7" fill="#38bdf8"/><rect x="40" y="34" width="7" height="7" fill="#38bdf8"/>',
  castle: '<rect x="14" y="20" width="36" height="38" fill="#475569"/><rect x="12" y="14" width="8" height="8" fill="#64748b"/><rect x="28" y="14" width="8" height="8" fill="#64748b"/><rect x="44" y="14" width="8" height="8" fill="#64748b"/><path d="M25 58 L25 40 Q32 33 39 40 L39 58 Z" fill="#1e293b"/>',
  tavern: '<polygon points="32,8 6,25 58,25" fill="#9a3412"/><rect x="10" y="25" width="44" height="31" rx="2" fill="#fed7aa"/><rect x="14" y="25" width="36" height="6" fill="#7c2d12"/><rect x="26" y="40" width="12" height="16" fill="#78350f"/><rect x="14" y="35" width="9" height="9" fill="#fde047"/><rect x="41" y="35" width="9" height="9" fill="#fde047"/>',
  bridge: '<path d="M4 44 Q32 22 60 44 L60 54 L46 54 Q32 42 18 54 L4 54 Z" fill="#94a3b8"/><path d="M6 36 Q32 16 58 36" fill="none" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/><rect x="10" y="34" width="4" height="10" fill="#64748b"/><rect x="50" y="34" width="4" height="10" fill="#64748b"/>',
  fence: '<rect x="10" y="24" width="7" height="30" rx="2" fill="#92400e"/><rect x="28" y="22" width="8" height="32" rx="2" fill="#92400e"/><rect x="47" y="24" width="7" height="30" rx="2" fill="#92400e"/><rect x="6" y="30" width="52" height="5" rx="1" fill="#b45309"/><rect x="6" y="42" width="52" height="5" rx="1" fill="#b45309"/>',
  ruins_arch: '<rect x="12" y="24" width="10" height="34" fill="#64748b"/><rect x="42" y="24" width="10" height="34" fill="#64748b"/><path d="M10 24 Q32 6 54 24" fill="none" stroke="#94a3b8" stroke-width="9"/><rect x="22" y="10" width="14" height="8" fill="#475569"/>',

  table: '<rect x="8" y="26" width="48" height="8" rx="3" fill="#b45309"/><rect x="14" y="34" width="7" height="22" rx="2" fill="#78350f"/><rect x="43" y="34" width="7" height="22" rx="2" fill="#78350f"/><rect x="10" y="26" width="44" height="3" fill="#d97706"/>',
  chair: '<rect x="18" y="12" width="28" height="24" rx="4" fill="#991b1b" stroke="#fbbf24" stroke-width="2"/><rect x="16" y="34" width="32" height="8" rx="2" fill="#b91c1c"/><rect x="19" y="42" width="6" height="14" fill="#78350f"/><rect x="39" y="42" width="6" height="14" fill="#78350f"/>',
  bed: '<rect x="8" y="28" width="48" height="22" rx="4" fill="#78350f"/><rect x="12" y="20" width="14" height="10" rx="3" fill="#f8fafc"/><rect x="10" y="28" width="44" height="14" rx="3" fill="#dc2626"/><rect x="8" y="18" width="6" height="36" rx="2" fill="#92400e"/>',
  bookshelf: '<rect x="12" y="8" width="40" height="48" rx="3" fill="#78350f" stroke="#451a03" stroke-width="2"/><rect x="16" y="14" width="32" height="11" fill="#451a03"/><rect x="18" y="15" width="5" height="9" fill="#ef4444"/><rect x="24" y="16" width="5" height="8" fill="#3b82f6"/><rect x="31" y="14" width="5" height="10" fill="#22c55e"/><rect x="16" y="30" width="32" height="11" fill="#451a03"/><rect x="20" y="31" width="6" height="9" fill="#eab308"/><rect x="28" y="31" width="6" height="9" fill="#a855f7"/>',
  window_frame: '<rect x="12" y="10" width="40" height="44" rx="4" fill="#0284c7" stroke="#92400e" stroke-width="4"/><line x1="32" y1="10" x2="32" y2="54" stroke="#92400e" stroke-width="3"/><line x1="12" y1="32" x2="52" y2="32" stroke="#92400e" stroke-width="3"/>',
  carpet: '<rect x="8" y="20" width="48" height="28" rx="4" fill="#9f1239" stroke="#fbbf24" stroke-width="3"/><rect x="16" y="26" width="32" height="16" rx="2" fill="#be123c" stroke="#fde047" stroke-width="1.5"/>',

  campfire: '<rect x="16" y="46" width="32" height="7" rx="3" fill="#78350f" transform="rotate(12 32 49)"/><rect x="16" y="46" width="32" height="7" rx="3" fill="#92400e" transform="rotate(-12 32 49)"/><path d="M32 14 Q46 30 40 46 L24 46 Q18 30 32 14 Z" fill="#f97316"/><path d="M32 24 Q40 34 36 46 L28 46 Q24 34 32 24 Z" fill="#fde047"/>',
  lantern: '<rect x="30" y="20" width="4" height="38" fill="#334155"/><rect x="23" y="12" width="18" height="16" rx="4" fill="#fde047" stroke="#f59e0b" stroke-width="2.5"/><circle cx="32" cy="20" r="14" fill="#fde047" opacity="0.22"/>',
  torch: '<rect x="29" y="28" width="6" height="26" rx="2" fill="#78350f"/><path d="M32 10 Q42 20 36 30 L28 30 Q22 20 32 10 Z" fill="#f97316"/><circle cx="32" cy="22" r="10" fill="#fde047" opacity="0.3"/>',
  portal: '<ellipse cx="32" cy="34" rx="18" ry="24" fill="#6d28d9" opacity="0.8" stroke="#c4b5fd" stroke-width="3"/><ellipse cx="32" cy="34" rx="10" ry="16" fill="#38bdf8" opacity="0.7"/>',
  crystal: '<polygon points="32,6 48,26 40,56 24,56 16,26" fill="#0ea5e9" stroke="#bae6fd" stroke-width="2"/><polygon points="32,6 40,26 32,56" fill="#38bdf8" opacity="0.6"/>',
  altar: '<rect x="14" y="34" width="36" height="20" rx="3" fill="#475569"/><rect x="10" y="28" width="44" height="8" rx="2" fill="#64748b"/><circle cx="32" cy="18" r="7" fill="#c084fc" opacity="0.85"/>',

  chest: '<rect x="12" y="24" width="40" height="28" rx="5" fill="#b45309" stroke="#fbbf24" stroke-width="2.5"/><line x1="12" y1="35" x2="52" y2="35" stroke="#fbbf24" stroke-width="3"/><rect x="28" y="31" width="8" height="9" rx="2" fill="#fde047"/>',
  pillar: '<rect x="16" y="10" width="32" height="7" rx="2" fill="#94a3b8"/><rect x="21" y="17" width="22" height="34" fill="#cbd5e1"/><rect x="16" y="50" width="32" height="8" rx="2" fill="#94a3b8"/>',
  barrel: '<ellipse cx="32" cy="34" rx="16" ry="20" fill="#92400e" stroke="#451a03" stroke-width="2"/><rect x="16" y="24" width="32" height="4" fill="#64748b"/><rect x="16" y="40" width="32" height="4" fill="#64748b"/>',
  crate: '<rect x="14" y="16" width="36" height="36" rx="3" fill="#b45309" stroke="#78350f" stroke-width="3"/><line x1="14" y1="16" x2="50" y2="52" stroke="#78350f" stroke-width="3"/><line x1="50" y1="16" x2="14" y2="52" stroke="#78350f" stroke-width="3"/>',
  signpost: '<rect x="29" y="28" width="6" height="28" fill="#78350f"/><polygon points="12,14 48,14 54,22 48,30 12,30" fill="#d97706" stroke="#78350f" stroke-width="2"/>',
  potion_bottle: '<rect x="27" y="12" width="10" height="10" rx="2" fill="#cbd5e1"/><rect x="25" y="9" width="14" height="4" rx="1" fill="#92400e"/><circle cx="32" cy="38" r="15" fill="#ec4899" stroke="#fbcfe8" stroke-width="2"/><circle cx="27" cy="33" r="4" fill="#ffffff" opacity="0.45"/>',

  holo_screen: '<rect x="10" y="12" width="44" height="28" rx="4" fill="#083344" stroke="#22d3ee" stroke-width="2.5"/><rect x="16" y="18" width="20" height="4" fill="#22d3ee"/><rect x="16" y="26" width="30" height="3" fill="#67e8f9" opacity="0.7"/><rect x="26" y="40" width="12" height="14" fill="#334155"/><rect x="18" y="52" width="28" height="4" rx="2" fill="#475569"/>',
  neon_sign: '<rect x="8" y="16" width="48" height="24" rx="6" fill="#1e1b4b" stroke="#f472b6" stroke-width="3"/><path d="M18 28 L26 22 L32 34 L40 22 L46 28" fill="none" stroke="#22d3ee" stroke-width="3" stroke-linecap="round"/>',
  capsule: '<rect x="18" y="10" width="28" height="44" rx="12" fill="#0c4a6e" stroke="#38bdf8" stroke-width="3"/><rect x="22" y="16" width="20" height="32" rx="8" fill="#22d3ee" opacity="0.35"/><rect x="14" y="48" width="36" height="8" rx="2" fill="#334155"/>',
  street_lamp: '<rect x="28" y="16" width="5" height="42" fill="#334155"/><rect x="28" y="14" width="22" height="5" rx="2" fill="#475569"/><ellipse cx="46" cy="21" rx="8" ry="4" fill="#2ce8f5"/>',
  crate_metal: '<rect x="12" y="16" width="40" height="36" rx="4" fill="#334155" stroke="#2ce8f5" stroke-width="2"/><rect x="18" y="22" width="28" height="6" fill="#0f172a"/><circle cx="22" cy="40" r="3" fill="#2ce8f5"/><circle cx="42" cy="40" r="3" fill="#2ce8f5"/>',
};

/** Russian display names for the built-in 2D props (stored labels stay English for old projects). */
export const PROP_LABELS_RU: Record<string, string> = {
  tree: 'Ель',
  oak_tree: 'Дуб',
  bush: 'Ягодный куст',
  rock: 'Валун',
  waterfall: 'Родник',
  moon: 'Луна',
  house: 'Домик',
  castle: 'Башня замка',
  tavern: 'Таверна / лавка',
  bridge: 'Каменный мост',
  fence: 'Деревянный забор',
  ruins_arch: 'Руины арки',
  table: 'Деревянный стол',
  chair: 'Кресло / трон',
  bed: 'Кровать',
  bookshelf: 'Книжный шкаф',
  window_frame: 'Окно',
  carpet: 'Узорный ковёр',
  campfire: 'Костёр',
  lantern: 'Фонарный столб',
  torch: 'Настенный факел',
  portal: 'Магический портал',
  crystal: 'Звёздный кристалл',
  altar: 'Рунный алтарь',
  chest: 'Сундук с сокровищами',
  pillar: 'Древняя колонна',
  barrel: 'Бочка',
  crate: 'Ящик с припасами',
  signpost: 'Указатель',
  potion_bottle: 'Флакон зелья',
  holo_screen: 'Голотерминал',
  neon_sign: 'Неоновая вывеска',
  capsule: 'Стазис-капсула',
  street_lamp: 'Кибер-фонарь',
  crate_metal: 'Техно-контейнер',
};

export function propDisplayName(type: string | undefined, label: string): string {
  const lang = getUiLang();
  if (lang === 'en' || !type) return label;
  const def = SCENE_PROP_CATALOG.find((x) => x.type === type)?.label;
  // Only translate untouched built-in names; user-renamed props keep their name.
  if (def && def !== label) return label;
  return pickLang(lang, PROP_LABELS_RU[type] || label, def || label);
}
