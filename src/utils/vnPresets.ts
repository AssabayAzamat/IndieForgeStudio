import type { GameUISettings, LanguageCode } from '../types/game';

export interface VnPreset {
  id: string;
  name: { en: string; ru: string };
  /** small swatch for the gallery card */
  swatch: string;
  patch: Partial<GameUISettings>;
  /** project-level dialogue box colour (lives outside uiSettings) */
  boxColor?: string;
}

/** Title-screen themes: each is only a starting point — every field stays editable. */
export const TITLE_THEMES: VnPreset[] = [
  {
    id: 'sakura',
    name: { en: 'Sakura Romance', ru: 'Сакура' },
    swatch: 'linear-gradient(180deg,#ffd1e3,#ffa8c9 60%,#f7d9ff)',
    patch: {
      titleTheme: 'sakura', titleBg: 'theme', titleBgColors: ['#ffe3ef', '#ffb3cf', '#f3c6ff'], titleDecor: 'clouds',
      titleFx: 'petals', titleFont: 'rounded', titleSize: 10, titleEffect: 'outline', titleAccent: '#ff5c9a',
      titleAnim: 'float', menuTitleColor: '#ffffff', subtitleColor: '#8a2c56', menuButtonSkin: 'pill',
      menuButtonColor: '#ff5c9a', menuButtonTextColor: '#ffffff', menuOverlayOpacity: 0, menuLayout: 'left',
      menuButtonDirection: 'column', titleCharSide: 'right',
    },
  },
  {
    id: 'sunset',
    name: { en: 'Golden Sunset', ru: 'Золотой закат' },
    swatch: 'linear-gradient(180deg,#4c1d95,#f97316 70%,#fde68a)',
    patch: {
      titleTheme: 'sunset', titleBg: 'theme', titleBgColors: ['#3b0764', '#f97316', '#1e1b4b'], titleDecor: 'sun',
      titleFx: 'embers', titleFont: 'impact', titleSize: 11, titleEffect: 'gradient', titleAccent: '#fbbf24',
      titleAnim: 'none', menuTitleColor: '#fff7ed', subtitleColor: '#ffedd5', menuButtonSkin: 'glass',
      menuButtonColor: '#fbbf24', menuButtonTextColor: '#1f1300', menuOverlayOpacity: 0, menuLayout: 'centered',
      menuButtonDirection: 'row',
    },
  },
  {
    id: 'starry',
    name: { en: 'Starry Night', ru: 'Звёздная ночь' },
    swatch: 'linear-gradient(180deg,#020617,#1e1b4b 60%,#312e81)',
    patch: {
      titleTheme: 'starry', titleBg: 'theme', titleBgColors: ['#020617', '#1e1b4b', '#0b1026'], titleDecor: 'moon',
      titleFx: 'stars', titleFont: 'elegant', titleSize: 10, titleEffect: 'glow', titleAccent: '#a5b4fc',
      titleAnim: 'float', menuTitleColor: '#f8fafc', subtitleColor: '#c7d2fe', menuButtonSkin: 'text',
      menuButtonColor: '#e0e7ff', menuButtonTextColor: '#0f172a', menuOverlayOpacity: 0, menuLayout: 'left',
      menuButtonDirection: 'column',
    },
  },
  {
    id: 'forest',
    name: { en: 'Enchanted Forest', ru: 'Волшебный лес' },
    swatch: 'linear-gradient(180deg,#052e16,#166534 60%,#14532d)',
    patch: {
      titleTheme: 'forest', titleBg: 'theme', titleBgColors: ['#022c22', '#166534', '#052e16'], titleDecor: 'hills',
      titleFx: 'fireflies', titleFont: 'serif', titleSize: 10, titleEffect: 'soft', titleAccent: '#fde047',
      titleAnim: 'none', menuTitleColor: '#fefce8', subtitleColor: '#d9f99d', menuButtonSkin: 'ribbon',
      menuButtonColor: '#facc15', menuButtonTextColor: '#1a2e05', menuOverlayOpacity: 0, menuLayout: 'centered',
      menuButtonDirection: 'column',
    },
  },
  {
    id: 'storybook',
    name: { en: 'Storybook', ru: 'Сказка' },
    swatch: 'linear-gradient(180deg,#fef3c7,#fcd34d 70%,#b45309)',
    patch: {
      titleTheme: 'storybook', titleBg: 'theme', titleBgColors: ['#bae6fd', '#fef3c7', '#65a30d'], titleDecor: 'hills',
      titleFx: 'sparkles', titleFont: 'hand', titleSize: 10, titleEffect: 'outline', titleAccent: '#7c2d12',
      titleAnim: 'swing', menuTitleColor: '#fde68a', subtitleColor: '#7c2d12', menuButtonSkin: 'paper',
      menuButtonColor: '#f59e0b', menuButtonTextColor: '#451a03', menuOverlayOpacity: 0, menuLayout: 'centered',
      menuButtonDirection: 'row',
    },
  },
  {
    id: 'synthwave',
    name: { en: 'Neon Synthwave', ru: 'Неон' },
    swatch: 'linear-gradient(180deg,#0f0221,#3b0a5c 60%,#ff2fd2)',
    patch: {
      titleTheme: 'synthwave', titleBg: 'theme', titleBgColors: ['#0b0120', '#2e0a55', '#0b0120'], titleDecor: 'grid',
      titleFx: 'none', titleFont: 'impact', titleSize: 11, titleEffect: 'glow', titleAccent: '#ff2fd2',
      titleAnim: 'pulse', menuTitleColor: '#fdf4ff', subtitleColor: '#67e8f9', menuButtonSkin: 'neon',
      menuButtonColor: '#22d3ee', menuButtonTextColor: '#0b0120', menuOverlayOpacity: 0, menuLayout: 'centered',
      menuButtonDirection: 'row',
    },
  },
  {
    id: 'retro',
    name: { en: 'Retro Pixel', ru: 'Ретро-пиксель' },
    swatch: 'linear-gradient(180deg,#1a1c2c,#5d275d 60%,#b13e53)',
    patch: {
      titleTheme: 'retro', titleBg: 'theme', titleBgColors: ['#1a1c2c', '#5d275d', '#29366f'], titleDecor: 'scanlines',
      titleFx: 'stars', titleFont: 'pixel', titleSize: 9, titleEffect: 'retro', titleAccent: '#ef7d57',
      titleAnim: 'none', menuTitleColor: '#ffcd75', subtitleColor: '#94b0c2', menuButtonSkin: 'pixel',
      menuButtonColor: '#ffcd75', menuButtonTextColor: '#1a1c2c', menuOverlayOpacity: 0, menuLayout: 'centered',
      menuButtonDirection: 'column',
    },
  },
  {
    id: 'noir',
    name: { en: 'Rainy Noir', ru: 'Дождливый нуар' },
    swatch: 'linear-gradient(180deg,#0a0a0a,#262626 60%,#525252)',
    patch: {
      titleTheme: 'noir', titleBg: 'theme', titleBgColors: ['#050505', '#1f2937', '#0a0a0a'], titleDecor: 'city',
      titleFx: 'rain', titleFont: 'serif', titleSize: 10, titleEffect: 'shadow', titleAccent: '#dc2626',
      titleAnim: 'none', menuTitleColor: '#f5f5f5', subtitleColor: '#a3a3a3', menuButtonSkin: 'text',
      menuButtonColor: '#f5f5f5', menuButtonTextColor: '#0a0a0a', menuOverlayOpacity: 0, menuLayout: 'right',
      menuButtonDirection: 'column',
    },
  },
  {
    id: 'royal',
    name: { en: 'Royal Fantasy', ru: 'Королевское фэнтези' },
    swatch: 'linear-gradient(180deg,#172554,#1e3a8a 60%,#ca8a04)',
    patch: {
      titleTheme: 'royal', titleBg: 'theme', titleBgColors: ['#0b1437', '#1e3a8a', '#0b1437'], titleDecor: 'frame',
      titleFx: 'sparkles', titleFont: 'elegant', titleSize: 10, titleEffect: 'gradient', titleAccent: '#eab308',
      titleAnim: 'none', menuTitleColor: '#fef9c3', subtitleColor: '#fde68a', menuButtonSkin: 'ribbon',
      menuButtonColor: '#eab308', menuButtonTextColor: '#1e1b4b', menuOverlayOpacity: 0, menuLayout: 'centered',
      menuButtonDirection: 'column',
    },
  },
  {
    id: 'scene',
    name: { en: 'Scene Backdrop', ru: 'Фон сцены' },
    swatch: 'linear-gradient(180deg,#38bdf8,#64748b 60%,#15803d)',
    patch: {
      titleTheme: 'scene', titleBg: 'scene', titleDecor: 'none', titleFx: 'none', titleFont: 'sans', titleSize: 9,
      titleEffect: 'shadow', titleAccent: '#2ce8f5', titleAnim: 'none', menuTitleColor: '#ffffff',
      subtitleColor: '#e2e8f0', menuButtonSkin: 'classic', menuOverlayOpacity: 0.55, menuLayout: 'centered',
      menuButtonDirection: 'row',
    },
  },
];

/** Textbox skins for visual-novel dialogue. */
export const TEXTBOX_SKINS: VnPreset[] = [
  {
    id: 'pastel',
    name: { en: 'Pastel Romance', ru: 'Пастель' },
    swatch: 'linear-gradient(180deg,#fff,#ffe4ef)',
    boxColor: '#fff5fa',
    patch: {
      textboxDecor: 'pastel', nameplateStyle: 'tab', nameplateColor: '#ff7eb3', nameplateTextColor: '#ffffff',
      dialogueBorderColor: '#ffb3d1', dialogueBorderWidth: 3, dialogueTextColor: '#4a2335', dialogueOpacity: 0.95,
      dialogueRadius: 22, dialogueFont: 'rounded', choiceStylePreset: 'solid', choiceBgColor: '#ffffff',
      choiceTextColor: '#b0336b', choiceBorderColor: '#ff9cc4', choiceRadius: 40, choiceLayout: 'floating-center',
    } as Partial<GameUISettings>,
  },
  {
    id: 'glass',
    name: { en: 'Modern Glass', ru: 'Стекло' },
    swatch: 'linear-gradient(180deg,rgba(30,41,59,.6),rgba(15,23,42,.9))',
    boxColor: '#0f172a',
    patch: {
      textboxDecor: 'glass', nameplateStyle: 'bubble', nameplateColor: '#38bdf8', nameplateTextColor: '#ffffff',
      dialogueBorderColor: '#ffffff33', dialogueBorderWidth: 1, dialogueTextColor: '#f1f5f9', dialogueOpacity: 0.72,
      dialogueRadius: 20, dialogueFont: 'sans', choiceStylePreset: 'glass', choiceBgColor: undefined,
      choiceTextColor: undefined, choiceBorderColor: undefined, choiceRadius: 14, choiceLayout: 'floating-center',
    } as Partial<GameUISettings>,
  },
  {
    id: 'cinema',
    name: { en: 'Cinematic', ru: 'Кино' },
    swatch: 'linear-gradient(180deg,transparent,#000)',
    boxColor: '#000000',
    patch: {
      textboxDecor: 'cinema', nameplateStyle: 'inline', nameplateColor: '#fbbf24', dialogueBorderColor: '#000000',
      dialogueBorderWidth: 0, dialogueTextColor: '#f5f5f5', dialogueOpacity: 0.9, dialogueRadius: 0,
      dialogueFont: 'serif', choiceStylePreset: 'glass', choiceBgColor: 'rgba(0,0,0,0.55)', choiceTextColor: '#ffffff',
      choiceBorderColor: 'rgba(255,255,255,0.35)', choiceRadius: 4, choiceLayout: 'floating-center',
    } as Partial<GameUISettings>,
  },
  {
    id: 'paper',
    name: { en: 'Old Paper', ru: 'Старая бумага' },
    swatch: 'linear-gradient(180deg,#fdf6e3,#ead8b1)',
    boxColor: '#fbf1d9',
    patch: {
      textboxDecor: 'paper', nameplateStyle: 'ribbon', nameplateColor: '#9a3412', nameplateTextColor: '#fff7ed',
      dialogueBorderColor: '#c08a52', dialogueBorderWidth: 2, dialogueTextColor: '#3b2414', dialogueOpacity: 0.97,
      dialogueRadius: 8, dialogueFont: 'elegant', choiceStylePreset: 'solid', choiceBgColor: '#fff8ea',
      choiceTextColor: '#5b3a29', choiceBorderColor: '#c08a52', choiceRadius: 6, choiceLayout: 'stack',
    } as Partial<GameUISettings>,
  },
  {
    id: 'storybook',
    name: { en: 'Royal Storybook', ru: 'Королевская книга' },
    swatch: 'linear-gradient(180deg,#1e1b4b,#312e81)',
    boxColor: '#1e1b4b',
    patch: {
      textboxDecor: 'storybook', nameplateStyle: 'ribbon', nameplateColor: '#ca8a04', nameplateTextColor: '#1e1b4b',
      dialogueBorderColor: '#eab308', dialogueBorderWidth: 5, dialogueTextColor: '#fef9c3', dialogueOpacity: 0.94,
      dialogueRadius: 10, dialogueFont: 'elegant', choiceStylePreset: 'solid', choiceBgColor: '#312e81',
      choiceTextColor: '#fef08a', choiceBorderColor: '#eab308', choiceRadius: 8, choiceLayout: 'floating-center',
    } as Partial<GameUISettings>,
  },
  {
    id: 'pixel',
    name: { en: 'Pixel RPG', ru: 'Пиксель RPG' },
    swatch: 'linear-gradient(180deg,#1a1c2c,#333c57)',
    boxColor: '#1a1c2c',
    patch: {
      textboxDecor: 'pixel', nameplateStyle: 'tab', nameplateColor: '#b13e53', nameplateTextColor: '#ffffff',
      dialogueBorderColor: '#f4f4f4', dialogueBorderWidth: 2, dialogueTextColor: '#f4f4f4', dialogueOpacity: 1,
      dialogueRadius: 0, dialogueFont: 'pixel', choiceStylePreset: 'pixel', choiceBgColor: undefined,
      choiceTextColor: undefined, choiceBorderColor: undefined, choiceRadius: 0, choiceLayout: 'stack',
    } as Partial<GameUISettings>,
  },
  {
    id: 'neon',
    name: { en: 'Cyber Neon', ru: 'Кибер-неон' },
    swatch: 'linear-gradient(180deg,#020617,#0b1026)',
    boxColor: '#020617',
    patch: {
      textboxDecor: 'neon', nameplateStyle: 'tab', nameplateColor: '#d946ef', nameplateTextColor: '#ffffff',
      dialogueBorderColor: '#22d3ee', dialogueBorderWidth: 2, dialogueTextColor: '#e0f2fe', dialogueOpacity: 0.88,
      dialogueRadius: 6, dialogueFont: 'mono', choiceStylePreset: 'neon', choiceBgColor: undefined,
      choiceTextColor: undefined, choiceBorderColor: undefined, choiceRadius: 4, choiceLayout: 'floating-right',
    } as Partial<GameUISettings>,
  },
  {
    id: 'classic',
    name: { en: 'Studio Classic', ru: 'Классика студии' },
    swatch: 'linear-gradient(180deg,#0b0f17,#090d18)',
    boxColor: '#090d18',
    patch: {
      textboxDecor: 'classic', nameplateStyle: 'inline', nameplateColor: undefined, dialogueBorderColor: '#2ce8f540',
      dialogueBorderWidth: 1, dialogueTextColor: '#e2e8f0', dialogueOpacity: 0.92, dialogueRadius: 16,
      dialogueFont: 'sans', choiceStylePreset: 'amber', choiceBgColor: undefined, choiceTextColor: undefined,
      choiceBorderColor: undefined, choiceRadius: 12, choiceLayout: 'inline',
    } as Partial<GameUISettings>,
  },
];

export const VN_FONT_LABELS: Record<string, { en: string; ru: string }> = {
  sans: { en: 'Clean Sans', ru: 'Чистый' },
  rounded: { en: 'Rounded', ru: 'Округлый' },
  serif: { en: 'Book Serif', ru: 'Книжный' },
  elegant: { en: 'Elegant', ru: 'Элегантный' },
  hand: { en: 'Handwritten', ru: 'Рукописный' },
  mono: { en: 'Terminal', ru: 'Терминал' },
  impact: { en: 'Poster Bold', ru: 'Плакатный' },
  pixel: { en: 'Pixel', ru: 'Пиксельный' },
};

/** In-game VN labels (quick menu, slots, endings) for the game's own language. */
export const VN_GAME_LABELS: Record<
  LanguageCode,
  {
    history: string; auto: string; skip: string; save: string; load: string; settings: string;
    slot: string; empty: string; endings: string; ending: string; again: string; saved: string; next: string; theEnd: string;
  }
> = {
  en: { history: 'History', auto: 'Auto', skip: 'Skip', save: 'Save', load: 'Load', settings: 'Settings', slot: 'Slot', empty: 'Empty slot', endings: 'Endings', ending: 'Ending', again: 'Play again', saved: 'Game saved', next: 'Next', theEnd: 'The End' },
  ru: { history: 'История', auto: 'Авто', skip: 'Пропуск', save: 'Сохранить', load: 'Загрузить', settings: 'Настройки', slot: 'Слот', empty: 'Пустой слот', endings: 'Концовки', ending: 'Концовка', again: 'Играть снова', saved: 'Игра сохранена', next: 'Далее', theEnd: 'Конец' },
  zh: { history: '历史', auto: '自动', skip: '快进', save: '存档', load: '读档', settings: '设置', slot: '存档位', empty: '空', endings: '结局', ending: '结局', again: '再玩一次', saved: '已保存', next: '继续', theEnd: '完' },
  ja: { history: '履歴', auto: 'オート', skip: 'スキップ', save: 'セーブ', load: 'ロード', settings: '設定', slot: 'スロット', empty: '空きスロット', endings: 'エンディング', ending: 'エンディング', again: 'もう一度', saved: 'セーブしました', next: '次へ', theEnd: '終わり' },
  ko: { history: '기록', auto: '자동', skip: '스킵', save: '저장', load: '불러오기', settings: '설정', slot: '슬롯', empty: '빈 슬롯', endings: '엔딩', ending: '엔딩', again: '다시 하기', saved: '저장됨', next: '다음', theEnd: '끝' },
};
