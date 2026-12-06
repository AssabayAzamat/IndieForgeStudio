import React from 'react';
import { Palette, Sparkles, Type, Users, Wand2 } from 'lucide-react';
import type { GameProject, GameUISettings } from '../types/game';
import { TEXTBOX_SKINS, TITLE_THEMES, VN_FONT_LABELS, type VnPreset } from '../utils/vnPresets';
import { getUiLang, pickLang, tl, translateEn } from '../i18n/extra';
import { optimizeImportedImageDataUrl } from '../utils/imageOptimizer';

type Lang = 'en' | 'ru';
type Upd = (patch: Partial<GameUISettings>) => void;

const S = {
  en: {
    themes: 'Title themes', themesHint: 'One click = a complete colourful title screen. Everything stays editable below.',
    bg: 'Background', bgTheme: 'Theme art', bgScene: 'Scene', bgImage: 'Image', colors: 'Gradient colours',
    decor: 'Decoration', fx: 'Animated particles', title: 'Title text', font: 'Font', size: 'Size', effect: 'Effect',
    accent: 'Accent colour', anim: 'Animation', subColor: 'Subtitle colour', buttons: 'Button design', skin: 'Style',
    btnColor: 'Button colour', btnText: 'Button text', cast: 'Characters on the title screen', side: 'Side',
    endings: 'Show endings counter (e.g. 2/5)',
    skins: 'Textbox skins', skinsHint: 'Ready-made looks for story games. Fine-tune colours and sizes below.',
    nameplate: 'Name plate', npColor: 'Name plate colour', npText: 'Name text colour', textSize: 'Text size',
    width: 'Box width', height: 'Min. height', stage: 'Characters on stage', single: 'Speaker only',
    castMode: 'Whole cast (up to 5)', dim: 'Dim characters who are not speaking', sprite: 'Character size',
    quick: 'Quick menu (History · Auto · Skip · Save · Load)', caret: 'Blinking ▼ when the line is finished',
    shape: 'Box shape',
  },
  ru: {
    themes: 'Темы титульного экрана', themesHint: 'Один клик — готовый красочный титульник. Всё ниже остаётся настраиваемым.',
    bg: 'Фон', bgTheme: 'Арт темы', bgScene: 'Сцена', bgImage: 'Картинка', colors: 'Цвета градиента',
    decor: 'Декорация', fx: 'Анимированные частицы', title: 'Заголовок', font: 'Шрифт', size: 'Размер', effect: 'Эффект',
    accent: 'Акцентный цвет', anim: 'Анимация', subColor: 'Цвет подзаголовка', buttons: 'Дизайн кнопок', skin: 'Стиль',
    btnColor: 'Цвет кнопок', btnText: 'Текст кнопок', cast: 'Персонажи на титульном экране', side: 'Сторона',
    endings: 'Показывать счётчик концовок (например 2/5)',
    skins: 'Скины текстбокса', skinsHint: 'Готовые стили для сюжетных игр. Цвета и размеры можно донастроить ниже.',
    nameplate: 'Табличка с именем', npColor: 'Цвет таблички', npText: 'Цвет имени', textSize: 'Размер текста',
    width: 'Ширина окна', height: 'Мин. высота', stage: 'Персонажи на сцене', single: 'Только говорящий',
    castMode: 'Все участники (до 5)', dim: 'Затемнять тех, кто молчит', sprite: 'Размер персонажей',
    quick: 'Быстрое меню (История · Авто · Пропуск · Сохранить · Загрузить)', caret: 'Мигающий ▼ в конце реплики',
    shape: 'Форма окна',
  },
};

/** UI strings for the current editor language (zh / ja / ko are translated from English). */
function strings(lang: Lang): (typeof S)['en'] {
  if (lang === 'ru') return S.ru;
  const ui = getUiLang();
  return Object.fromEntries(Object.entries(S.en).map(([k, v]) => [k, translateEn(ui, v)])) as (typeof S)['en'];
}
const nm = (o: { en: string; ru: string } | undefined) => (o ? pickLang(getUiLang(), o.ru, o.en) : '');

const NAMES: Record<string, Record<string, { en: string; ru: string }>> = {
  decor: {
    none: { en: 'None', ru: 'Нет' }, sun: { en: 'Sun & hills', ru: 'Солнце и холмы' }, moon: { en: 'Moon & peaks', ru: 'Луна и горы' },
    hills: { en: 'Hills', ru: 'Холмы' }, city: { en: 'City skyline', ru: 'Город' }, grid: { en: 'Neon grid', ru: 'Неон-сетка' },
    clouds: { en: 'Clouds', ru: 'Облака' }, scanlines: { en: 'CRT scanlines', ru: 'Ретро-экран' }, frame: { en: 'Golden frame', ru: 'Золотая рамка' },
  },
  fx: {
    none: { en: 'None', ru: 'Нет' }, petals: { en: 'Petals', ru: 'Лепестки' }, snow: { en: 'Snow', ru: 'Снег' },
    rain: { en: 'Rain', ru: 'Дождь' }, stars: { en: 'Stars', ru: 'Звёзды' }, sparkles: { en: 'Sparkles', ru: 'Искры' },
    fireflies: { en: 'Fireflies', ru: 'Светлячки' }, bubbles: { en: 'Bubbles', ru: 'Пузыри' }, embers: { en: 'Embers', ru: 'Угольки' },
  },
  effect: {
    shadow: { en: 'Shadow', ru: 'Тень' }, glow: { en: 'Glow', ru: 'Свечение' }, outline: { en: 'Outline', ru: 'Обводка' },
    gradient: { en: 'Gradient', ru: 'Градиент' }, retro: { en: 'Retro', ru: 'Ретро' }, soft: { en: 'Soft', ru: 'Мягкий' },
  },
  anim: {
    none: { en: 'Static', ru: 'Нет' }, float: { en: 'Float', ru: 'Парит' }, pulse: { en: 'Pulse', ru: 'Пульс' }, swing: { en: 'Swing', ru: 'Качание' },
  },
  skin: {
    classic: { en: 'Classic', ru: 'Классика' }, pill: { en: 'Candy pill', ru: 'Конфетка' }, glass: { en: 'Glass', ru: 'Стекло' },
    paper: { en: 'Paper', ru: 'Бумага' }, pixel: { en: 'Pixel', ru: 'Пиксель' }, neon: { en: 'Neon', ru: 'Неон' },
    ribbon: { en: 'Ribbon', ru: 'Лента' }, text: { en: 'Text list', ru: 'Текстом' },
  },
  side: { left: { en: 'Left', ru: 'Слева' }, center: { en: 'Centre', ru: 'Центр' }, right: { en: 'Right', ru: 'Справа' } },
  nameplate: {
    inline: { en: 'In box', ru: 'В окне' }, tab: { en: 'Tab', ru: 'Вкладка' }, ribbon: { en: 'Ribbon', ru: 'Лента' },
    bubble: { en: 'Bubble', ru: 'Пузырь' }, none: { en: 'Hidden', ru: 'Скрыть' },
  },
  shape: {
    classic: { en: 'Classic', ru: 'Классика' }, glass: { en: 'Glass', ru: 'Стекло' }, pastel: { en: 'Pastel', ru: 'Пастель' },
    paper: { en: 'Paper', ru: 'Бумага' }, pixel: { en: 'Pixel', ru: 'Пиксель' }, neon: { en: 'Neon', ru: 'Неон' },
    cinema: { en: 'Cinema', ru: 'Кино' }, storybook: { en: 'Storybook', ru: 'Книга' },
  },
};

const Section: React.FC<{ icon?: React.ReactNode; title: string; children: React.ReactNode }> = ({ icon, title, children }) => (
  <div className="space-y-2 rounded-xl border border-[#242d3d] bg-[#0f141f] p-3">
    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
      {icon}
      {title}
    </div>
    {children}
  </div>
);

function Seg<T extends string>({
  value, options, onChange, names, cols = 4,
}: { value: T | undefined; options: T[]; onChange: (v: T) => void; names: Record<string, { en: string; ru: string }>; lang: Lang; cols?: number }) {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          className={`rounded-lg border px-1 py-1.5 text-[10.5px] cursor-pointer truncate ${
            value === o ? 'border-[#2ce8f5] bg-[#0099db]/25 font-semibold text-white' : 'border-[#242d3d] bg-[#181f2e] text-slate-300 hover:border-slate-500'
          }`}
        >
          {nm(names[o]) || o}
        </button>
      ))}
    </div>
  );
}

const Color: React.FC<{ label: string; value?: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <label className="flex items-center justify-between gap-2 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-[11px] text-slate-300">
    <span className="truncate">{label}</span>
    <input
      type="color"
      value={/^#[0-9a-fA-F]{6}$/.test(value || '') ? value : '#ffffff'}
      onChange={(e) => onChange(e.target.value)}
      className="h-6 w-9 shrink-0 cursor-pointer rounded border-0 bg-transparent"
    />
  </label>
);

const Range: React.FC<{ label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (v: number) => void }> = ({
  label, value, min, max, step = 1, suffix = '', onChange,
}) => (
  <label className="block space-y-1 text-[11px] text-slate-300">
    <span className="flex justify-between">
      <span>{label}</span>
      <span className="text-[#2ce8f5]">
        {value}
        {suffix}
      </span>
    </span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#2ce8f5]" />
  </label>
);

const Check: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-slate-300">
    <span>{label}</span>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

const Gallery: React.FC<{ items: VnPreset[]; active?: string; lang: Lang; onPick: (p: VnPreset) => void }> = ({ items, active, onPick }) => (
  <div className="grid grid-cols-3 gap-1.5">
    {items.map((p) => (
      <button
        key={p.id}
        onClick={() => onPick(p)}
        className={`group overflow-hidden rounded-xl border text-left cursor-pointer transition ${
          active === p.id ? 'border-[#2ce8f5] ring-2 ring-[#2ce8f5]/40' : 'border-[#242d3d] hover:border-slate-400'
        }`}
      >
        <div className="h-11 w-full transition group-hover:scale-105" style={{ background: p.swatch }} />
        <div className="truncate bg-[#181f2e] px-1.5 py-1 text-[10px] font-semibold text-slate-200">{nm(p.name)}</div>
      </button>
    ))}
  </div>
);

const FONT_KEYS = Object.keys(VN_FONT_LABELS) as NonNullable<GameUISettings['titleFont']>[];
type FontKey = NonNullable<GameUISettings['titleFont']>;
/** Built-in fonts + the author's uploaded ones. */
const fontOptions = (ui: GameUISettings): FontKey[] => [...FONT_KEYS, ...(ui.customFonts || []).map((f) => `cf_${f.id}` as FontKey)];
const fontNames = (ui: GameUISettings) => ({
  ...VN_FONT_LABELS,
  ...Object.fromEntries((ui.customFonts || []).map((f) => [`cf_${f.id}`, { en: '★ ' + f.name, ru: '★ ' + f.name }])),
});
const readAsDataUrl = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result || ''));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

/** Upload TTF / OTF / WOFF files; they become selectable in every font picker (marked ★) and are embedded into the game. */
const CustomFontsBox: React.FC<{ ui: GameUISettings; update: Upd }> = ({ ui, update }) => {
  const ref = React.useRef<HTMLInputElement | null>(null);
  const list = ui.customFonts || [];
  return (
    <div data-custom-fonts="" className="space-y-1.5 rounded-lg border border-dashed border-[#242d3d] p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] text-slate-400">{tl('Свои шрифты (.ttf, .otf, .woff) — появятся в списке со звёздочкой ★', 'Your fonts (.ttf, .otf, .woff) — appear in the list with a ★')}</span>
        <button data-add-font="" onClick={() => ref.current?.click()} className="shrink-0 rounded-lg border border-[#2ce8f5]/40 px-2 py-0.5 text-[10px] text-[#2ce8f5] hover:bg-[#2ce8f5]/10 cursor-pointer">
          + {tl('Загрузить шрифт', 'Upload font')}
        </button>
      </div>
      {list.map((f) => (
        <div key={f.id} className="flex items-center gap-2 rounded-md bg-[#0b0f17] px-2 py-1">
          <span className="flex-1 truncate text-[13px] text-white" style={{ fontFamily: `'cf_${f.id}', sans-serif` }}>
            {f.name} — Аа Bb 123
          </span>
          <button onClick={() => update({ customFonts: list.filter((x) => x.id !== f.id) })} className="text-slate-500 hover:text-rose-400 cursor-pointer">
            ✕
          </button>
        </div>
      ))}
      <input
        ref={ref}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          const add = [];
          for (const f of files) {
            if (f.size > 6 * 1024 * 1024) {
              alert(tl('Шрифт больше 6 МБ — выберите облегчённую версию:', 'The font is over 6 MB — pick a lighter version:') + ' ' + f.name);
              continue;
            }
            add.push({ id: Math.random().toString(36).slice(2, 9), name: f.name.replace(/\.[a-z0-9]+$/i, ''), dataUrl: await readAsDataUrl(f) });
          }
          if (add.length) update({ customFonts: [...list, ...add] });
        }}
      />
    </div>
  );
};

/** One picture slot (upload / replace / clear). */
const ImgPick: React.FC<{ label: string; value?: string; onChange: (v: string | undefined) => void; hint?: string; tag?: string }> = ({ label, value, onChange, hint, tag }) => {
  const ref = React.useRef<HTMLInputElement | null>(null);
  return (
    <div data-img-pick={tag || ''} className="flex items-center gap-2 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1 text-[11px] text-slate-300">
      <div className="h-8 w-14 shrink-0 rounded bg-[repeating-conic-gradient(#1b2232_0%_25%,#141a26_0%_50%)] [background-size:8px_8px] overflow-hidden">
        {value && <img src={value} alt="" className="h-full w-full object-contain" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="truncate">{label}</div>
        {hint && <div className="truncate text-[9.5px] text-slate-500">{hint}</div>}
      </div>
      <button onClick={() => ref.current?.click()} className="rounded border border-[#2ce8f5]/40 px-1.5 py-0.5 text-[10px] text-[#2ce8f5] cursor-pointer">
        {value ? tl('Заменить', 'Replace') : tl('Загрузить', 'Upload')}
      </button>
      {value && (
        <button onClick={() => onChange(undefined)} className="text-slate-500 hover:text-rose-400 cursor-pointer">
          ✕
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const raw = await readAsDataUrl(f);
          const opt = await optimizeImportedImageDataUrl(raw, 1920, 1080);
          onChange(opt.dataUrl);
        }}
      />
    </div>
  );
};

const PATTERN_NAMES: Record<string, { en: string; ru: string }> = {
  none: { en: 'None', ru: 'Нет' }, dots: { en: 'Dots', ru: 'Горошек' }, stripes: { en: 'Stripes', ru: 'Полоски' },
  checker: { en: 'Checker', ru: 'Клетка' }, grid: { en: 'Grid', ru: 'Сетка' }, hearts: { en: 'Hearts', ru: 'Сердечки' }, stars: { en: 'Stars', ru: 'Звёздочки' },
};

export const TitleDesigner: React.FC<{ ui: GameUISettings; update: Upd; project: GameProject; lang: Lang }> = ({ ui, update, project, lang }) => {
  const s = strings(lang);
  const colors = ui.titleBgColors || ['#1e1b4b', '#4c1d95', '#0f172a'];
  const bgMode = ui.titleBg || (ui.titleTheme ? 'theme' : 'scene');
  const castIds = ui.titleCharacters || [];
  return (
    <div className="space-y-3">
      <Section icon={<Wand2 className="h-3.5 w-3.5 text-[#feae34]" />} title={s.themes}>
        <p className="text-[10.5px] leading-snug text-slate-400">{s.themesHint}</p>
        <Gallery items={TITLE_THEMES} active={ui.titleTheme} lang={lang} onPick={(p) => update(p.patch)} />
      </Section>

      <Section icon={<Palette className="h-3.5 w-3.5 text-[#2ce8f5]" />} title={s.bg}>
        <Seg
          value={bgMode}
          options={['theme', 'scene', 'image']}
          onChange={(v) => update({ titleBg: v })}
          names={{ theme: { en: s.bgTheme, ru: s.bgTheme }, scene: { en: s.bgScene, ru: s.bgScene }, image: { en: s.bgImage, ru: s.bgImage } }}
          lang={lang}
          cols={3}
        />
        {bgMode === 'theme' && (
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <Color
                key={i}
                label={`${i + 1}`}
                value={colors[i]}
                onChange={(v) => {
                  const next = [...colors] as [string, string, string];
                  next[i] = v;
                  update({ titleBgColors: next });
                }}
              />
            ))}
          </div>
        )}
        <div className="text-[11px] text-slate-400">{s.decor}</div>
        <Seg value={ui.titleDecor || 'none'} options={['none', 'sun', 'moon', 'hills', 'clouds', 'city', 'grid', 'scanlines', 'frame']} onChange={(v) => update({ titleDecor: v })} names={NAMES.decor} lang={lang} cols={3} />
        <div className="text-[11px] text-slate-400">{s.fx}</div>
        <Seg value={ui.titleFx || 'none'} options={['none', 'petals', 'snow', 'rain', 'stars', 'sparkles', 'fireflies', 'bubbles', 'embers']} onChange={(v) => update({ titleFx: v })} names={NAMES.fx} lang={lang} cols={3} />
        <div className="text-[11px] text-slate-400">{tl('Движущийся узор', 'Moving pattern')}</div>
        <Seg value={ui.titlePattern || 'none'} options={['none', 'dots', 'stripes', 'checker', 'grid', 'hearts', 'stars']} onChange={(v) => update({ titlePattern: v })} names={PATTERN_NAMES} lang={lang} cols={4} />
        {ui.titlePattern && ui.titlePattern !== 'none' && <Color label={tl('Цвет узора', 'Pattern colour')} value={ui.titlePatternColor || '#ffffff'} onChange={(v) => update({ titlePatternColor: v })} />}
        {bgMode !== 'theme' && (
          <Range label="Dim" value={Math.round((ui.menuOverlayOpacity ?? 0.55) * 100)} min={0} max={90} suffix="%" onChange={(v) => update({ menuOverlayOpacity: v / 100 })} />
        )}
      </Section>

      <Section icon={<Type className="h-3.5 w-3.5 text-[#2ce8f5]" />} title={s.title}>
        <div className="text-[11px] text-slate-400">{s.font}</div>
        <Seg value={ui.titleFont || 'sans'} options={fontOptions(ui)} onChange={(v) => update({ titleFont: v })} names={fontNames(ui)} lang={lang} />
        <CustomFontsBox ui={ui} update={update} />
        <ImgPick tag="logo" label={tl('Логотип картинкой (PNG с прозрачностью)', 'Logo image (transparent PNG)')} value={ui.customLogoDataUrl} onChange={(v) => update({ customLogoDataUrl: v })} />
        {ui.customLogoDataUrl && <Check label={tl('Только логотип (скрыть текст названия)', 'Logo only (hide the text title)')} checked={Boolean(ui.logoOnly)} onChange={(v) => update({ logoOnly: v || undefined })} />}
        <Range label={s.size} value={ui.titleSize ?? 9} min={5} max={16} step={0.5} onChange={(v) => update({ titleSize: v })} />
        <div className="text-[11px] text-slate-400">{s.effect}</div>
        <Seg value={ui.titleEffect || 'shadow'} options={['shadow', 'glow', 'outline', 'gradient', 'retro', 'soft']} onChange={(v) => update({ titleEffect: v })} names={NAMES.effect} lang={lang} cols={3} />
        <div className="text-[11px] text-slate-400">{s.anim}</div>
        <Seg value={ui.titleAnim || 'none'} options={['none', 'float', 'pulse', 'swing']} onChange={(v) => update({ titleAnim: v })} names={NAMES.anim} lang={lang} />
        <div className="grid grid-cols-3 gap-1.5">
          <Color label="Aa" value={ui.menuTitleColor} onChange={(v) => update({ menuTitleColor: v })} />
          <Color label={s.accent} value={ui.titleAccent} onChange={(v) => update({ titleAccent: v })} />
          <Color label={s.subColor} value={ui.subtitleColor} onChange={(v) => update({ subtitleColor: v })} />
        </div>
      </Section>

      <Section icon={<span className="text-[#feae34]">⚠</span>} title={tl('Предупреждение о содержимом', 'Content warning')}>
        <div className="text-[10px] text-slate-500">
          {tl('Показывается перед главным меню при первом запуске. Для игр с тяжёлыми темами это стандарт в Steam. Оставьте пустым, если не нужно.', 'Shown before the main menu on the first launch. Standard on Steam for games with heavy themes. Leave empty if not needed.')}
        </div>
        <textarea
          data-cw-text=""
          value={ui.contentWarning || ''}
          rows={3}
          onChange={(e) => update({ contentWarning: e.target.value || undefined })}
          placeholder={tl('Например: Эта игра не подходит детям и впечатлительным людям.', 'e.g. This game is not suitable for children or those who are easily disturbed.')}
          className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-xs text-white"
        />
        <div className="flex items-center gap-2">
          <input
            value={ui.contentWarningAgree || ''}
            onChange={(e) => update({ contentWarningAgree: e.target.value || undefined })}
            placeholder={tl('Текст кнопки: «Я согласен»', 'Button text: "I agree"')}
            className="flex-1 rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-xs text-white"
          />
          {!ui.contentWarning && (
            <button
              onClick={() => update({ contentWarning: tl('Эта игра не подходит детям и людям, которых легко расстроить. ' + String.fromCharCode(10) + 'В ней есть сцены, которые могут вас напугать.', 'This game is not suitable for children or those who are easily disturbed. ' + String.fromCharCode(10) + 'It contains scenes that may frighten you.'), contentWarningAgree: tl('Я согласен', 'I agree') })}
              className="rounded-lg border border-[#feae34]/40 px-2 py-1 text-[10px] text-[#feae34] hover:bg-[#feae34]/10 cursor-pointer"
            >
              {tl('Вставить пример', 'Use an example')}
            </button>
          )}
        </div>
      </Section>

      <Section icon={<Sparkles className="h-3.5 w-3.5 text-[#feae34]" />} title={s.buttons}>
        <Seg value={ui.menuButtonSkin || 'classic'} options={['classic', 'pill', 'glass', 'paper', 'pixel', 'neon', 'ribbon', 'text']} onChange={(v) => update({ menuButtonSkin: v })} names={NAMES.skin} lang={lang} />
        <div className="grid grid-cols-2 gap-1.5">
          <Color label={s.btnColor} value={ui.menuButtonColor} onChange={(v) => update({ menuButtonColor: v })} />
          <Color label={s.btnText} value={ui.menuButtonTextColor} onChange={(v) => update({ menuButtonTextColor: v })} />
        </div>
        <div className="text-[11px] text-slate-400">{s.font}</div>
        <Seg value={ui.menuButtonFont || ui.titleFont || 'sans'} options={fontOptions(ui)} onChange={(v) => update({ menuButtonFont: v })} names={fontNames(ui)} lang={lang} />
        <label data-windows-like-menu="" className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 py-1.5 text-[11px] text-slate-300">
          <input type="checkbox" className="mt-0.5" checked={Boolean(ui.windowsLikeMenu)} onChange={(e) => update({ windowsLikeMenu: e.target.checked || undefined })} />
          <span>
            {tl('Окна в игре в стиле главного меню', 'In-game windows in the main-menu style')}
            <span className="block text-[10px] text-slate-500">{tl('История, сохранения, настройки и пауза получат фон, цвета и шрифт титульного экрана.', 'History, saves, settings and pause get the title screen background, colours and font.')}</span>
          </span>
        </label>
      </Section>

      {project.characters.length > 0 && (
        <Section icon={<Users className="h-3.5 w-3.5 text-[#2ce8f5]" />} title={s.cast}>
          <div className="flex flex-wrap gap-1.5">
            {project.characters.map((c) => {
              const on = castIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => update({ titleCharacters: on ? castIds.filter((x) => x !== c.id) : [...castIds, c.id].slice(-3) })}
                  className={`rounded-full border px-2.5 py-1 text-[11px] cursor-pointer ${
                    on ? 'border-transparent font-semibold text-slate-950' : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                  }`}
                  style={on ? { background: c.themeColor } : undefined}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
          {castIds.length > 0 && (
            <Seg value={ui.titleCharSide || 'right'} options={['left', 'center', 'right']} onChange={(v) => update({ titleCharSide: v })} names={NAMES.side} lang={lang} cols={3} />
          )}
          {castIds.length > 0 && (
            <>
              <div className="text-[11px] text-slate-400">{tl('Появление персонажей', 'How characters appear')}</div>
              <Seg
                value={ui.titleCastAnim || 'none'}
                options={['none', 'rise', 'slide']}
                onChange={(v) => update({ titleCastAnim: v })}
                names={{ none: { en: 'All at once', ru: 'Сразу' }, rise: { en: 'One by one from below', ru: 'По очереди снизу' }, slide: { en: 'One by one from the side', ru: 'По очереди сбоку' } }}
                lang={lang}
                cols={3}
              />
            </>
          )}
          <Check label={s.endings} checked={Boolean(ui.showEndingsCounter)} onChange={(v) => update({ showEndingsCounter: v })} />
        </Section>
      )}
      {project.characters.length === 0 && (
        <Check label={s.endings} checked={Boolean(ui.showEndingsCounter)} onChange={(v) => update({ showEndingsCounter: v })} />
      )}
    </div>
  );
};

export const TextboxDesigner: React.FC<{
  ui: GameUISettings;
  update: Upd;
  lang: Lang;
  onBoxColor: (c: string) => void;
  activeSkin?: string;
}> = ({ ui, update, lang, onBoxColor, activeSkin }) => {
  const s = strings(lang);
  return (
    <div className="space-y-3">
      <Section icon={<Wand2 className="h-3.5 w-3.5 text-[#feae34]" />} title={s.skins}>
        <p className="text-[10.5px] leading-snug text-slate-400">{s.skinsHint}</p>
        <Gallery
          items={TEXTBOX_SKINS}
          active={activeSkin}
          lang={lang}
          onPick={(p) => {
            update({ ...p.patch, textboxSkin: p.id });
            if (p.boxColor) onBoxColor(p.boxColor);
          }}
        />
      </Section>
      <Section icon={<Palette className="h-3.5 w-3.5 text-[#2ce8f5]" />} title={s.shape}>
        <Seg value={ui.textboxDecor || 'classic'} options={['classic', 'glass', 'pastel', 'paper', 'pixel', 'neon', 'cinema', 'storybook']} onChange={(v) => update({ textboxDecor: v })} names={NAMES.shape} lang={lang} />
        <div className="text-[11px] text-slate-400">{s.nameplate}</div>
        <Seg value={ui.showSpeakerTag === false ? 'none' : ui.nameplateStyle || 'inline'} options={['inline', 'tab', 'ribbon', 'bubble', 'none']} onChange={(v) => update({ nameplateStyle: v, showSpeakerTag: v !== 'none' })} names={NAMES.nameplate} lang={lang} cols={5} />
        <div className="grid grid-cols-2 gap-1.5">
          <Color label={s.npColor} value={ui.nameplateColor} onChange={(v) => update({ nameplateColor: v })} />
          <Color label={s.npText} value={ui.nameplateTextColor} onChange={(v) => update({ nameplateTextColor: v })} />
        </div>
        <div className="text-[11px] text-slate-400">{s.font}</div>
        <Seg value={ui.dialogueFont || 'sans'} options={fontOptions(ui)} onChange={(v) => update({ dialogueFont: v })} names={fontNames(ui)} lang={lang} />
        <CustomFontsBox ui={ui} update={update} />
        <div className="text-[11px] text-slate-400">{tl('Свои картинки', 'Your pictures')}</div>
        <ImgPick tag="textbox" label={tl('Картинка окна текста', 'Textbox picture')} hint={tl('PNG нужного вида, растянется на всё окно', 'A PNG of the box, stretched to fit')} value={ui.dialogueBgImageUrl} onChange={(v) => update({ dialogueBgImageUrl: v, dialogueBgImageMode: v ? ui.dialogueBgImageMode || 'frame' : undefined })} />
        {ui.dialogueBgImageUrl && (
          <Seg
            value={ui.dialogueBgImageMode || 'frame'}
            options={['frame', 'cover']}
            onChange={(v) => update({ dialogueBgImageMode: v })}
            names={{ frame: { en: 'The picture is the box', ru: 'Картинка = окно' }, cover: { en: 'Picture inside the box style', ru: 'Картинка внутри стиля окна' } }}
            lang={lang}
            cols={2}
          />
        )}
        <ImgPick tag="nameplate" label={tl('Картинка таблички с именем', 'Name plate picture')} hint={tl('Работает со стилями «Вкладка», «Лента», «Пузырь»', 'Works with Tab, Ribbon and Bubble styles')} value={ui.nameplateImageUrl} onChange={(v) => update({ nameplateImageUrl: v, ...(v && (!ui.nameplateStyle || ui.nameplateStyle === 'inline') ? { nameplateStyle: 'tab' as const, showSpeakerTag: true } : {}) })} />
        <div className="grid grid-cols-3 gap-2">
          <Range label={s.textSize} value={ui.dialogueTextSize ?? 3.1} min={2} max={5} step={0.1} onChange={(v) => update({ dialogueTextSize: v })} />
          <Range label={s.width} value={ui.textboxWidthPct ?? 100} min={50} max={100} suffix="%" onChange={(v) => update({ textboxWidthPct: v })} />
          <Range label={s.height} value={ui.textboxMinHeight ?? 20} min={10} max={40} onChange={(v) => update({ textboxMinHeight: v })} />
        </div>
      </Section>
      <Section icon={<Users className="h-3.5 w-3.5 text-[#2ce8f5]" />} title={s.stage}>
        <Seg
          value={ui.stageMode || 'single'}
          options={['single', 'cast']}
          onChange={(v) => update({ stageMode: v })}
          names={{ single: { en: s.single, ru: s.single }, cast: { en: s.castMode, ru: s.castMode } }}
          lang={lang}
          cols={2}
        />
        <Range label={s.sprite} value={ui.spriteSizePct ?? 70} min={35} max={100} suffix="%" onChange={(v) => update({ spriteSizePct: v })} />
        <Check label={s.dim} checked={ui.dimNonSpeakers !== false} onChange={(v) => update({ dimNonSpeakers: v })} />
        <Check label={tl('Показывать героя-игрока на сцене (обычно в новеллах он не виден — повествование от первого лица)', 'Show the player character on stage (usually hidden in visual novels — first-person story)')} checked={Boolean(ui.showPlayerSprite)} onChange={(v) => update({ showPlayerSprite: v })} />
        <Check label={s.quick} checked={ui.showQuickMenu !== false} onChange={(v) => update({ showQuickMenu: v })} />
        <Check label={s.caret} checked={ui.advanceIndicator !== false} onChange={(v) => update({ advanceIndicator: v })} />
      </Section>
    </div>
  );
};
