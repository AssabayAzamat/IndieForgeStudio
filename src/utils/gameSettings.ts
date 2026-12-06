/**
 * Player settings of an exported game ("Settings" screen): one schema shared by the exported runtime,
 * the editor (author defaults / visibility) and the playtest. Labels for every game language are kept
 * here so the settings screen follows the game's language.
 */
export type GSLang = 'ru' | 'en' | 'zh' | 'ja' | 'ko';
export type L5 = Record<GSLang, string>;
export type GSTab = 'graphics' | 'audio' | 'text' | 'controls' | 'language';

export interface GSDef {
  key: string;
  tab: GSTab;
  kind: 'slider' | 'toggle' | 'select' | 'key';
  /** key: the built-in key that always works for this action, shown next to the bindable one */
  fixed?: string;
  label: L5;
  /** slider: 0..100 style range */
  min?: number;
  max?: number;
  step?: number;
  options?: { v: string; label: L5 }[];
  def: number | boolean | string;
}

const l = (ru: string, en: string, zh: string, ja: string, ko: string): L5 => ({ ru, en, zh, ja, ko });

export const GS_TABS: { id: GSTab; label: L5 }[] = [
  { id: 'graphics', label: l('Графика', 'Graphics', '画面', 'グラフィック', '그래픽') },
  { id: 'audio', label: l('Звук', 'Audio', '声音', 'サウンド', '사운드') },
  { id: 'text', label: l('Текст и катсцены', 'Text & cutscenes', '文本与过场', 'テキストとムービー', '텍스트 및 컷신') },
  { id: 'controls', label: l('Управление', 'Controls', '操作', '操作', '조작') },
  { id: 'language', label: l('Язык', 'Language', '语言', '言語', '언어') },
];

export const GS_WORDS = {
  title: l('Настройки', 'Settings', '设置', '設定', '설정'),
  on: l('Вкл', 'On', '开', 'オン', '켜기'),
  off: l('Выкл', 'Off', '关', 'オフ', '끄기'),
  reset: l('Сбросить', 'Reset', '恢复默认', 'リセット', '초기화'),
  close: l('Готово', 'Done', '完成', '完了', '완료'),
  skipCutscene: l('Пропустить', 'Skip', '跳过', 'スキップ', '건너뛰기'),
  continueGame: l('Продолжить', 'Continue', '继续游戏', 'つづきから', '이어하기'),
  cancel: l('Отмена', 'Cancel', '取消', 'キャンセル', '취소'),
  newGameAsk: l('Начать новую игру? Автосохранение будет заменено. Сохранения в слотах останутся.', 'Start a new game? The autosave will be replaced. Slot saves are kept.', '开始新游戏？自动存档将被替换，存档位中的存档会保留。', '新しくゲームを始めますか？オートセーブは上書きされます。スロットのセーブは残ります。', '새 게임을 시작할까요? 자동 저장은 교체되며 슬롯 저장은 유지됩니다.'),
  newGameYes: l('Начать заново', 'Start new game', '开始新游戏', 'はじめから', '새로 시작'),
  overwriteAsk: l('Перезаписать слот {0}?', 'Overwrite slot {0}?', '覆盖存档位 {0}？', 'スロット {0} に上書きしますか？', '슬롯 {0}을(를) 덮어쓸까요?'),
  overwriteYes: l('Перезаписать', 'Overwrite', '覆盖', '上書き', '덮어쓰기'),
  loadAsk: l('Загрузить сохранение? Текущий прогресс после последнего сохранения будет потерян.', 'Load this save? Progress since your last save will be lost.', '读取存档？上次存档后的进度将丢失。', 'ロードしますか？最後のセーブ以降の進行は失われます。', '불러올까요? 마지막 저장 이후의 진행은 사라집니다.'),
  menuAsk: l('Выйти в главное меню? Прогресс сохранён автоматически.', 'Return to the main menu? Your progress is autosaved.', '返回主菜单？进度已自动保存。', 'メインメニューに戻りますか？進行状況はオートセーブ済みです。', '메인 메뉴로 돌아갈까요? 진행 상황은 자동 저장되었습니다.'),
  quickSaved: l('Быстрое сохранение (F5)', 'Quick save (F5)', '快速存档 (F5)', 'クイックセーブ (F5)', '빠른 저장 (F5)'),
  quickLoaded: l('Быстрая загрузка (F9)', 'Quick load (F9)', '快速读档 (F9)', 'クイックロード (F9)', '빠른 불러오기 (F9)'),
  noQuick: l('Быстрого сохранения пока нет — нажмите F5', 'No quick save yet — press F5', '还没有快速存档 — 按 F5', 'クイックセーブがありません — F5 で保存', '빠른 저장이 없습니다 — F5를 누르세요'),
  crashText: l('Программа не отвечает. Если закрыть программу, несохранённые данные могут быть потеряны.', 'The program is not responding. If you close the program, unsaved data may be lost.', '程序没有响应。如果关闭程序，未保存的数据可能会丢失。', 'プログラムは応答していません。プログラムを閉じると、保存されていないデータが失われる可能性があります。', '프로그램이 응답하지 않습니다. 프로그램을 닫으면 저장되지 않은 데이터가 손실될 수 있습니다.'),
  crashBtn: l('Закрыть программу', 'Close the program', '关闭程序', 'プログラムを閉じる', '프로그램 닫기'),
  rotateTitle: l('Поверните телефон', 'Turn your phone sideways', '请横屏游玩', 'スマホを横向きにしてください', '휴대폰을 가로로 돌려 주세요'),
  rotateBtn: l('Играть на весь экран', 'Play full screen', '全屏游玩', '全画面でプレイ', '전체 화면으로 플레이'),
  rotateSkip: l('Играть так', 'Play like this', '就这样玩', 'このまま遊ぶ', '이대로 플레이'),
  saveMoved: l('Это место изменилось в обновлении игры — продолжаем с ближайшей точки', 'This part changed in a game update — continuing from the nearest point', '此处在游戏更新中有变动 — 从最近的位置继续', 'アップデートで内容が変わったため、近い地点から再開します', '업데이트로 내용이 바뀌어 가까운 지점부터 이어갑니다'),
  pressKey: l('Нажмите клавишу…', 'Press a key…', '请按键…', 'キーを押してください…', '키를 누르세요…'),
  keyHint: l('Esc — отмена, Backspace — убрать клавишу', 'Esc cancels, Backspace clears', 'Esc 取消，Backspace 清除', 'Esc でキャンセル、Backspace で解除', 'Esc 취소, Backspace 지우기'),
  skipStopped: l('Дальше непрочитанный текст — пропуск остановлен', 'Unread text — skipping stopped', '未读文本 — 已停止快进', '未読テキスト — スキップを停止', '읽지 않은 텍스트 — 스킵 중지'),
};

export const GAME_SETTINGS_SCHEMA: GSDef[] = [
  // ── graphics ──
  { key: 'fullscreen', tab: 'graphics', kind: 'toggle', def: false, label: l('Полный экран', 'Fullscreen', '全屏', 'フルスクリーン', '전체 화면') },
  {
    key: 'quality', tab: 'graphics', kind: 'select', def: 'high',
    label: l('Качество 3D', '3D quality', '3D 画质', '3D 画質', '3D 품질'),
    options: [
      { v: 'low', label: l('Быстрое', 'Performance', '流畅', 'パフォーマンス', '성능') },
      { v: 'high', label: l('Высокое', 'High', '高', '高', '높음') },
    ],
  },
  { key: 'brightness', tab: 'graphics', kind: 'slider', min: 50, max: 150, step: 10, def: 100, label: l('Яркость', 'Brightness', '亮度', '明るさ', '밝기') },
  // ── audio ──
  { key: 'master', tab: 'audio', kind: 'slider', min: 0, max: 100, step: 10, def: 80, label: l('Общая громкость', 'Master volume', '总音量', 'マスター音量', '전체 볼륨') },
  { key: 'music', tab: 'audio', kind: 'slider', min: 0, max: 100, step: 10, def: 70, label: l('Музыка', 'Music', '音乐', 'BGM', '음악') },
  { key: 'sfx', tab: 'audio', kind: 'slider', min: 0, max: 100, step: 10, def: 80, label: l('Эффекты и реплики', 'Effects & text blips', '音效', '効果音', '효과음') },
  { key: 'voice', tab: 'audio', kind: 'slider', min: 0, max: 100, step: 10, def: 100, label: l('Голоса', 'Voices', '语音', 'ボイス', '음성') },
  { key: 'muteUnfocused', tab: 'audio', kind: 'toggle', def: true, label: l('Тишина, когда окно свёрнуто', 'Mute when in background', '后台时静音', 'バックグラウンドで消音', '백그라운드에서 음소거') },
  // ── text & cutscenes ──
  {
    key: 'textSpeed', tab: 'text', kind: 'select', def: 'normal',
    label: l('Скорость текста', 'Text speed', '文字速度', '文字速度', '텍스트 속도'),
    options: [
      { v: 'slow', label: l('Медленно', 'Slow', '慢', '遅い', '느림') },
      { v: 'normal', label: l('Обычно', 'Normal', '普通', '普通', '보통') },
      { v: 'fast', label: l('Быстро', 'Fast', '快', '速い', '빠름') },
      { v: 'instant', label: l('Сразу', 'Instant', '立即', '瞬間', '즉시') },
    ],
  },
  {
    key: 'autoDelay', tab: 'text', kind: 'select', def: 'normal',
    label: l('Пауза в авто-режиме', 'Auto mode delay', '自动模式间隔', 'オート待ち時間', '자동 모드 대기'),
    options: [
      { v: 'long', label: l('Долгая', 'Long', '长', '長い', '길게') },
      { v: 'normal', label: l('Обычная', 'Normal', '普通', '普通', '보통') },
      { v: 'short', label: l('Короткая', 'Short', '短', '短い', '짧게') },
    ],
  },
  { key: 'skipUnread', tab: 'text', kind: 'toggle', def: false, label: l('Пропуск и непрочитанного текста', 'Skip unread text too', '快进未读文本', '未読もスキップ', '읽지 않은 텍스트도 스킵') },
  {
    key: 'fontScale', tab: 'text', kind: 'select', def: '1',
    label: l('Размер текста', 'Text size', '文字大小', '文字サイズ', '글자 크기'),
    options: [
      { v: '0.9', label: l('Мелкий', 'Small', '小', '小', '작게') },
      { v: '1', label: l('Обычный', 'Normal', '标准', '標準', '보통') },
      { v: '1.15', label: l('Крупный', 'Large', '大', '大', '크게') },
      { v: '1.3', label: l('Очень крупный', 'Extra large', '特大', '特大', '아주 크게') },
    ],
  },
  { key: 'boxOpacity', tab: 'text', kind: 'slider', min: 40, max: 100, step: 10, def: 100, label: l('Непрозрачность окна диалога', 'Dialogue box opacity', '对话框不透明度', 'メッセージ枠の不透明度', '대화창 불투명도') },
  { key: 'cutsceneAuto', tab: 'text', kind: 'toggle', def: true, label: l('Катсцены листаются сами', 'Cutscenes play automatically', '过场自动播放', 'ムービー自動再生', '컷신 자동 재생') },
  // ── controls: one bindable key per action (physical key code); the fixed key always works too ──
  { key: 'key_up', tab: 'controls', kind: 'key', fixed: 'ArrowUp', def: 'KeyW', label: l('Вверх', 'Up', '上', '上', '위') },
  { key: 'key_down', tab: 'controls', kind: 'key', fixed: 'ArrowDown', def: 'KeyS', label: l('Вниз', 'Down', '下', '下', '아래') },
  { key: 'key_left', tab: 'controls', kind: 'key', fixed: 'ArrowLeft', def: 'KeyA', label: l('Влево', 'Left', '左', '左', '왼쪽') },
  { key: 'key_right', tab: 'controls', kind: 'key', fixed: 'ArrowRight', def: 'KeyD', label: l('Вправо', 'Right', '右', '右', '오른쪽') },
  { key: 'key_advance', tab: 'controls', kind: 'key', fixed: 'Enter', def: 'Space', label: l('Далее / действие', 'Next / action', '继续 / 行动', '次へ / 決定', '다음 / 행동') },
  { key: 'key_skip', tab: 'controls', kind: 'key', fixed: 'Control', def: '', label: l('Пропуск текста', 'Skip text', '快进文本', 'テキストスキップ', '텍스트 스킵') },
  { key: 'key_inventory', tab: 'controls', kind: 'key', fixed: 'i', def: 'KeyI', label: l('Инвентарь', 'Inventory', '背包', 'インベントリ', '인벤토리') },
  { key: 'key_pause', tab: 'controls', kind: 'key', fixed: 'Escape', def: 'KeyP', label: l('Пауза', 'Pause', '暂停', 'ポーズ', '일시정지') },
];

export const LANG_NATIVE: Record<GSLang, string> = { ru: 'Русский', en: 'English', zh: '中文', ja: '日本語', ko: '한국어' };

/** The settings this particular game shows: no 3D quality without 3D maps, no voice volume without voice lines,
 *  a language picker only when the game ships more than one language. */
export function gameSettingsSchemaFor(
  project: { genre?: string; gameRules?: { enabled?: boolean }; scenes: { mapDimension?: string }[]; plotNodes: { voiceDataUrl?: string; type?: string }[] },
  langs: string[],
): GSDef[] {
  const has3d = project.scenes.some((s) => s.mapDimension === '3d');
  const hasVoice = project.plotNodes.some((n) => !!n.voiceDataUrl);
  const hasMap = project.genre === 'topdown-rpg' || project.plotNodes.some((n) => n.type === 'gameplay');
  const mapKeys = ['key_up', 'key_down', 'key_left', 'key_right', 'key_inventory'];
  const list = GAME_SETTINGS_SCHEMA.filter(
    (d) => (d.key !== 'quality' || has3d) && (d.key !== 'voice' || hasVoice) && (hasMap || !mapKeys.includes(d.key)) && (d.key !== 'key_inventory' || !!project.gameRules?.enabled),
  );
  if (langs.length > 1) {
    list.push({
      key: 'lang', tab: 'language', kind: 'select', def: langs[0],
      label: l('Язык игры', 'Game language', '游戏语言', 'ゲーム言語', '게임 언어'),
      options: langs.map((c) => ({ v: c, label: l(LANG_NATIVE[c as GSLang] || c, LANG_NATIVE[c as GSLang] || c, LANG_NATIVE[c as GSLang] || c, LANG_NATIVE[c as GSLang] || c, LANG_NATIVE[c as GSLang] || c) })),
    });
  }
  return list;
}

/** Languages shipped with the game: the base language plus the author's choice (or every translated one). */
export function gameLanguagesFor(
  project: { gameLanguages?: string[]; gameTranslations?: Record<string, Partial<Record<string, string>>> },
  base: string,
): string[] {
  const all = ['ru', 'en', 'zh', 'ja', 'ko'];
  const out = new Set<string>([base]);
  if (project.gameLanguages && project.gameLanguages.length) project.gameLanguages.forEach((c) => all.includes(c) && out.add(c));
  else
    for (const v of Object.values(project.gameTranslations || {}))
      for (const [k, s] of Object.entries(v || {})) if (s && String(s).trim() && all.includes(k)) out.add(k);
  return [...out];
}

export type GameSettingsValues = Record<string, number | boolean | string>;

export function gameSettingsDefaults(project: { textSpeed?: string; gameSettingsDefaults?: GameSettingsValues }): GameSettingsValues {
  const out: GameSettingsValues = {};
  for (const d of GAME_SETTINGS_SCHEMA) out[d.key] = d.def;
  if (project.textSpeed) out.textSpeed = project.textSpeed;
  return { ...out, ...(project.gameSettingsDefaults || {}) };
}

/** Styles of the Settings screen (exported game, editor preview and playtest use the same markup). */
export const GS_CSS = `
.gs-ov { position: absolute; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; background: rgba(2,6,23,0.8); backdrop-filter: blur(6px); font-family: system-ui, sans-serif; }
.gs-card { width: min(640px, 94%); max-height: 90%; display: flex; flex-direction: column; border-radius: 18px; border: 1px solid rgba(255,255,255,0.14); background: #121722; color: #e2e8f0; overflow: hidden; text-align: left; }
.gs-card button { border: 0; border-radius: 10px; padding: 9px 15px; font-weight: 600; font-size: 13px; cursor: pointer; background: #0099db; color: #fff; font-family: inherit; }
.gs-card button.alt { background: rgba(255,255,255,0.12); color: #f8fafc; }
.gs-card button:hover { filter: brightness(1.1); }
.gs-head { padding: 16px 20px 6px; font-size: 18px; letter-spacing: 0.06em; }
.gs-tabs { display: flex; gap: 6px; padding: 8px 16px; border-bottom: 1px solid rgba(255,255,255,0.08); flex-wrap: wrap; }
.gs-card .gs-tabs button { background: transparent; color: #94a3b8; padding: 7px 12px; }
.gs-card .gs-tabs button.sel { background: rgba(255,255,255,0.1); color: #fff; }
.gs-rows { padding: 8px 20px; overflow-y: auto; }
.gs-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 9px 0; border-bottom: 1px solid rgba(255,255,255,0.05); font-size: 13px; }
.gs-row > span { flex: 1; min-width: 120px; }
.gs-seg { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.gs-card .gs-seg button { background: rgba(255,255,255,0.07); color: #cbd5e1; padding: 6px 10px; font-size: 12px; }
.gs-card .gs-seg button.sel { background: #0099db; color: #fff; }
.gs-card .gs-tg { min-width: 70px; background: rgba(255,255,255,0.08); color: #94a3b8; }
.gs-card .gs-tg.on { background: #0099db; color: #fff; }
.gs-sl { display: flex; align-items: center; gap: 8px; }
.gs-card .gs-sl button { width: 30px; padding: 5px 0; background: rgba(255,255,255,0.08); }
.gs-sl b { width: 42px; text-align: right; font-size: 12px; color: #cbd5e1; }
.gs-bar { position: relative; width: 150px; height: 8px; border-radius: 99px; background: rgba(255,255,255,0.12); cursor: pointer; }
.gs-bar i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 99px; background: #2ce8f5; }
.gs-keys { display: flex; align-items: center; gap: 8px; }
.gs-fixed { min-width: 46px; text-align: center; padding: 5px 8px; border-radius: 8px; background: rgba(255,255,255,0.05); color: #64748b; font-size: 12px; }
.gs-card .gs-key { min-width: 110px; background: rgba(255,255,255,0.1); color: #fff; font-family: ui-monospace, monospace; }
.gs-card .gs-key.cap { background: #feae34; color: #181425; }
.gs-note { padding: 10px 0 4px; font-size: 11px; color: #64748b; }
.gs-foot { display: flex; justify-content: space-between; gap: 10px; padding: 12px 20px 16px; }
`;

/**
 * Settings screen markup. Self-contained on purpose: the exported game embeds it via toString(),
 * so it must not reference anything outside its own body.
 */
export function gsPanelHtml(o: {
  schema: GSDef[];
  tabs: { id: string; label: L5 }[];
  words: Record<string, L5>;
  values: Record<string, unknown>;
  lang: string;
  tab?: string | null;
}): string {
  const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const g = (x: Record<string, string> | undefined) => (x && (x[o.lang] || x.en)) || '';
  const tabs = o.tabs.filter((t) => o.schema.some((d) => d.tab === t.id));
  if (!tabs.length) return '';
  const tab = tabs.some((t) => t.id === o.tab) ? o.tab : tabs[0].id;
  const rows = o.schema
    .filter((d) => d.tab === tab)
    .map((d) => {
      const v = o.values[d.key];
      let ctl = '';
      if (d.kind === 'toggle')
        ctl = '<button class="gs-tg' + (v ? ' on' : '') + '" data-action="gs-toggle" data-k="' + d.key + '">' + esc(g(v ? o.words.on : o.words.off)) + '</button>';
      else if (d.kind === 'key') {
        const nm = (c: unknown) => {
          const s = String(c || '');
          if (!s) return '—';
          const map: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Control: 'Ctrl', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', ShiftLeft: 'Shift', ShiftRight: 'Shift', AltLeft: 'Alt', AltRight: 'Alt', Space: 'Space', Enter: 'Enter', Backquote: '`', Tab: 'Tab' };
          if (map[s]) return map[s];
          if (/^Key[A-Z]$/.test(s)) return s.slice(3);
          if (/^Digit\d$/.test(s)) return s.slice(5);
          if (/^Numpad/.test(s)) return 'Num ' + s.slice(6);
          return s.length === 1 ? s.toUpperCase() : s;
        };
        const cap = o.values.__capture === d.key;
        ctl = '<div class="gs-keys"><span class="gs-fixed">' + esc(nm(d.fixed)) + '</span><button class="gs-key' + (cap ? ' cap' : '') + '" data-action="gs-key" data-k="' + d.key + '">' + esc(cap ? g(o.words.pressKey) : nm(v)) + '</button></div>';
      } else if (d.kind === 'select')
        ctl = '<div class="gs-seg">' + (d.options || []).map((op) => '<button class="' + (String(v) === op.v ? 'sel' : '') + '" data-action="gs-set" data-k="' + d.key + '" data-v="' + op.v + '">' + esc(g(op.label)) + '</button>').join('') + '</div>';
      else {
        const min = d.min || 0, max = d.max || 100;
        const pct = Math.round(((Number(v) - min) / (max - min)) * 100);
        ctl = '<div class="gs-sl"><button data-action="gs-step" data-k="' + d.key + '" data-d="-1">−</button><span class="gs-bar" data-k="' + d.key + '"><i style="width:' + pct + '%"></i></span>'
          + '<button data-action="gs-step" data-k="' + d.key + '" data-d="1">+</button><b>' + Number(v) + '%</b></div>';
      }
      return '<div class="gs-row" data-gs-row="' + d.key + '"><span>' + esc(g(d.label)) + '</span>' + ctl + '</div>';
    })
    .join('');
  return '<div class="gs-ov"><div class="gs-card" data-gs-panel="1"><div class="gs-head"><strong>' + esc(g(o.words.title)) + '</strong></div>'
    + '<div class="gs-tabs">' + tabs.map((t) => '<button class="' + (t.id === tab ? 'sel' : '') + '" data-action="gs-tab" data-v="' + t.id + '">' + esc(g(t.label)) + '</button>').join('') + '</div>'
    + '<div class="gs-rows">' + rows + (tab === 'controls' ? '<div class="gs-note">' + esc(g(o.words.keyHint)) + '</div>' : '') + '</div>'
    + '<div class="gs-foot"><button class="alt" data-action="gs-reset">' + esc(g(o.words.reset)) + '</button><button data-action="close-settings">' + esc(g(o.words.close)) + '</button></div></div></div>';
}

/** New value after a click on the Settings screen (shared by game, playtest and editor). */
export function gsClickValue(schema: GSDef[], values: Record<string, unknown>, act: string, key: string, data: string): unknown {
  const d = schema.find((x) => x.key === key);
  if (!d) return undefined;
  if (act === 'gs-set') return data;
  if (act === 'gs-toggle') return !values[key];
  if (act === 'gs-step') return Math.max(d.min || 0, Math.min(d.max || 100, Number(values[key]) + (d.step || 10) * Number(data)));
  if (act === 'gs-bar') {
    const min = d.min || 0, max = d.max || 100, step = d.step || 10;
    return Math.max(min, Math.min(max, Math.round((min + Number(data) * (max - min)) / step) * step));
  }
  return undefined;
}
