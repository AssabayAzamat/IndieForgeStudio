import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Layout,
  MessageSquare,
  Move,
  Pause,
  Plus,
  Settings,
  Trash2,
} from 'lucide-react';
import type {
  LanguageCode,
  ChoiceLayoutMode,
  ChoiceStylePreset,
  CustomMenuButton,
  DialogueBoxPosition,
  GameProject,
  GameUISettings,
  MenuLayoutMode,
  PortraitPlacement,
} from '../types/game';
import { LANGUAGE_OPTIONS, type TranslationStrings } from '../i18n/translations';
import { SceneBackdrop } from './SceneBackdrop';
import { pickImageAsset } from '../utils/ipcBridge';
import { vnKit } from '../utils/vnKit';
import { VN_GAME_LABELS } from '../utils/vnPresets';
import { VnHtml, vnPortraitHtml } from './VnHtml';
import { TextboxDesigner, TitleDesigner } from './VnDesignerControls';
import {
  DEFAULT_UI_SETTINGS,
  getDefaultMenuButtons,
  resolveEffectiveUI,
  resolveMenuButtons,
} from '../utils/uiTheme';
import { tl } from '../i18n/extra';
import { GameSettingsPanel } from './GameSettingsPanel';
import { gameLanguagesFor, gameSettingsDefaults, gameSettingsSchemaFor, gsClickValue } from '../utils/gameSettings';
import { getUiLang } from '../i18n/extra';

interface UIEditorPanelProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
}

type EditorSubTab = 'menu' | 'textbox' | 'hud';
type PreviewTab = 'title' | 'dialogue' | 'pause' | 'settings';

export const UIEditorPanel: React.FC<UIEditorPanelProps> = ({
  project,
  t,
  onUpdateProject,
}) => {
  const [editorTab, setEditorTab] = useState<EditorSubTab>('textbox');
  const [previewScreen, setPreviewScreen] = useState<PreviewTab>('dialogue');
  // ── player Settings screen: author defaults, cutscene skip, shipped languages ──
  const [gsTab, setGsTab] = useState<string | null>(null);
  const gsBaseLang: string = project.gameLanguage || getUiLang();
  const gsLangs = gameLanguagesFor(project, gsBaseLang);
  const gsSchema = gameSettingsSchemaFor(project, gsLangs);
  const trCount = (code: string) => Object.values(project.gameTranslations || {}).filter((v) => (v?.[code as LanguageCode] || '').trim()).length;
  const onGsPreviewAction = (act: string, key: string, data: string) => {
    if (act === 'gs-tab') return setGsTab(data);
    if (act === 'gs-reset') return onUpdateProject((prev) => ({ ...prev, gameSettingsDefaults: undefined }));
    if (key === 'fullscreen' || key === 'lang' || act === 'gs-key') return;
    const v = gsClickValue(gsSchema, gameSettingsDefaults(project), act, key, data);
    if (v === undefined) return;
    onUpdateProject((prev) => ({
      ...prev,
      gameSettingsDefaults: { ...(prev.gameSettingsDefaults || {}), [key]: v as string | number | boolean },
      ...(key === 'textSpeed' && v !== 'instant' ? { textSpeed: v as 'slow' | 'normal' | 'fast' } : {}),
    }));
  };
  const toggleGameLang = (code: LanguageCode) =>
    onUpdateProject((prev) => {
      const cur = gameLanguagesFor(prev, gsBaseLang);
      const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
      return { ...prev, gameLanguages: next as LanguageCode[] };
    });
  const [draggingBlock, setDraggingBlock] = useState<'title' | 'buttons' | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const ui = resolveEffectiveUI(project, null);
  const menuButtonsList =
    ui.menuButtons && ui.menuButtons.length > 0 ? ui.menuButtons : getDefaultMenuButtons(t);
  const visibleMenuButtons = resolveMenuButtons(ui, t);

  const updateUI = (patch: Partial<GameUISettings>) => {
    onUpdateProject((p) => ({
      ...p,
      uiSettings: { ...DEFAULT_UI_SETTINGS, ...(p.uiSettings || {}), ...patch },
    }));
  };

  const commitMenuButtons = (next: CustomMenuButton[]) => {
    updateUI({ menuButtons: next });
  };

  const moveMenuBtn = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= menuButtonsList.length) return;
    const copy = [...menuButtonsList];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    commitMenuButtons(copy);
  };

  const uploadImageField = async (
    field: 'customMenuBgDataUrl' | 'customLogoDataUrl' | 'dialogueBgImageUrl',
    targetPreview: PreviewTab,
  ) => {
    const res = await pickImageAsset();
    if (res.ok && res.dataUrl) {
      updateUI(field === 'customMenuBgDataUrl' ? { customMenuBgDataUrl: res.dataUrl, titleBg: 'image' } : { [field]: res.dataUrl });
      setPreviewScreen(targetPreview);
    }
  };

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!draggingBlock || !stageRef.current || ui.menuLayout !== 'custom') return;
    const rect = stageRef.current.getBoundingClientRect();
    const xPct = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.max(8, Math.min(92, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    if (draggingBlock === 'title') {
      updateUI({ menuTitleXPct: xPct, menuTitleYPct: yPct });
    } else {
      updateUI({ menuButtonsXPct: xPct, menuButtonsYPct: yPct });
    }
  };

  const coverScene =
    project.scenes.find((s) => s.id === (project.titleBgSceneId || project.startingSceneId)) ||
    project.scenes[0];
  const sampleChar = project.characters[0];
  const sampleChoices = [
    t.choiceDefaultText || 'Investigate further',
    t.btnContinue || 'Hold position',
  ];
  const lang: 'en' | 'ru' = /[а-яё]/i.test(t.uiEditorTitle || '') ? 'ru' : 'en';
  const gl = VN_GAME_LABELS[project.gameLanguage || 'en'] || VN_GAME_LABELS.en;
  const titleBgMode = ui.titleBg || (ui.titleTheme ? 'theme' : 'scene');
  const endingNodes = project.plotNodes.filter((n) => n.type === 'ending');
  const titleHtml = vnKit.title({
    ui,
    title: project.title,
    subtitle: project.subtitle,
    author: project.author,
    logoUrl: ui.customLogoDataUrl,
    bgUrl: ui.customMenuBgDataUrl,
    editable: true,
    buttons: visibleMenuButtons.map((b) => ({ ...b, act: 'noop' })),
    castHtml: (ui.titleCharacters || []).map((id) => vnPortraitHtml(project.characters.find((c) => c.id === id))),
    endings: ui.showEndingsCounter ? { label: gl.endings, reached: 0, total: endingNodes.length } : null,
    version: project.buildVersion ? `v${project.buildVersion}` : '',
  });
  // Characters the author already placed in the previewed scene are drawn by the backdrop itself,
  // so the preview never adds a second (or an unrelated sample) character on top of them.
  const placedIds = new Set((coverScene?.placedCharacters || []).map((c) => c.characterId));
  // The UI studio only previews STYLE: it never reads plot steps. Speaker = a character standing in the
  // previewed scene (or the first character when the scene is empty); the text is a fixed sample line.
  const speakerChar =
    project.characters.find((c) => placedIds.has(c.id)) ||
    (placedIds.size === 0 ? sampleChar : undefined);
  const otherChar = project.characters.find((c) => c.id !== speakerChar?.id && !placedIds.has(c.id));
  const castList =
    ui.portraitPlacement === 'hidden' || !speakerChar
      ? []
      : ui.stageMode === 'cast' && otherChar
        ? [
            { id: otherChar.id, html: vnPortraitHtml(otherChar), pos: 'left', speaking: false },
            { id: speakerChar.id, html: vnPortraitHtml(speakerChar), pos: 'right', speaking: true },
          ]
        : [
            {
              id: speakerChar.id,
              html: vnPortraitHtml(speakerChar),
              pos: ui.portraitPlacement === 'left' || ui.portraitPlacement === 'right' ? ui.portraitPlacement : 'center',
              speaking: true,
            },
          ];
  const stageHtml = vnKit.stage({
    ui,
    cast: castList.filter((c) => !placedIds.has(c.id)),
  });
  const dialogueHtml = vnKit.dialogue({
    ui,
    speakerName: speakerChar?.name,
    speakerColor: speakerChar?.themeColor,
    text:
      tl('Так будет выглядеть реплика в игре. Текст и порядок диалогов задаются во вкладке «Сюжет».', 'This is how a line will look in game. Dialogue text and order are set in the Story tab.'),
    typing: false,
    choices: sampleChoices.map((label, idx) => ({ label, idx })),
    quick: { history: gl.history, auto: gl.auto, skip: gl.skip, save: gl.save, load: gl.load, settings: gl.settings },
  });

  const fontClass =
    project.fontStyle === 'serif'
      ? 'font-serif'
      : project.fontStyle === 'mono'
      ? 'font-mono'
      : 'font-sans';



  return (
    <div className="h-full grid grid-cols-12 overflow-hidden bg-[#0d1117]">
      {/* Left Controls with 3 Sub-Tabs */}
      <aside className="col-span-12 lg:col-span-5 border-r border-[#242d3d] bg-[#121722] p-4 overflow-y-auto space-y-4">
        <div className="flex items-center gap-2 border-b border-[#242d3d] pb-3">
          <Layout className="h-4 w-4 text-[#2ce8f5]" />
          <h2 className="text-sm font-bold text-white">{t.uiEditorTitle}</h2>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-1 text-xs">
          <button
            onClick={() => {
              setEditorTab('menu');
              setPreviewScreen('title');
            }}
            className={`rounded-lg py-1.5 font-medium cursor-pointer ${
              editorTab === 'menu' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
            }`}
          >
            {t.uiTabMainMenu}
          </button>
          <button
            onClick={() => {
              setEditorTab('textbox');
              setPreviewScreen('dialogue');
            }}
            className={`rounded-lg py-1.5 font-medium cursor-pointer ${
              editorTab === 'textbox' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
            }`}
          >
            {t.uiTabTextbox}
          </button>
          <button
            onClick={() => {
              setEditorTab('hud');
              setPreviewScreen('settings');
            }}
            className={`rounded-lg py-1.5 font-medium cursor-pointer ${
              editorTab === 'hud' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
            }`}
          >
            {t.uiTabHudSettings}
          </button>
        </div>

        {/* TAB 1: CUSTOM MAIN MENU BUILDER */}
        {editorTab === 'menu' && (
          <div className="space-y-4 text-xs">
            <TitleDesigner ui={ui} update={(p) => { updateUI(p); setPreviewScreen('title'); }} project={project} lang={lang} />
            <div className="space-y-1.5">
              <span className="text-slate-300 font-medium">{t.uiMenuLayout}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['centered', 'left', 'right', 'minimal', 'custom'] as MenuLayoutMode[]).map(
                  (layout) => (
                    <button
                      key={layout}
                      onClick={() => {
                        updateUI({ menuLayout: layout });
                        setPreviewScreen('title');
                      }}
                      className={`rounded-xl border py-2 px-1 text-[11px] cursor-pointer ${
                        ui.menuLayout === layout
                          ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white font-semibold'
                          : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                      }`}
                    >
                      {t.layoutNames[layout]}
                    </button>
                  ),
                )}
              </div>
              {ui.menuLayout === 'custom' && (
                <div className="rounded-lg border border-[#2ce8f5]/35 bg-[#2ce8f5]/10 px-2.5 py-1.5 text-[11px] text-[#2ce8f5] flex items-center gap-1.5">
                  <Move className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.uiDragHint}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => uploadImageField('customMenuBgDataUrl', 'title')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-2 text-[11px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#2ce8f5]" />
                {t.uiUploadMenuBg}
              </button>
              <button
                onClick={() => uploadImageField('customLogoDataUrl', 'title')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-2.5 py-2 text-[11px] text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#feae34]" />
                {t.uiUploadLogo}
              </button>
            </div>

            {(ui.customMenuBgDataUrl || ui.customLogoDataUrl) && (
              <div className="flex gap-2">
                {ui.customMenuBgDataUrl && (
                  <button
                    onClick={() => updateUI({ customMenuBgDataUrl: undefined })}
                    className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-1 text-[10px] text-rose-300 cursor-pointer"
                  >
                    {t.uiClearArt}: BG
                  </button>
                )}
                {ui.customLogoDataUrl && (
                  <button
                    onClick={() => updateUI({ customLogoDataUrl: undefined })}
                    className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-1 text-[10px] text-rose-300 cursor-pointer"
                  >
                    {t.uiClearArt}: Logo
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>{t.uiDimBgLabel}</span>
                  <span className="text-[#2ce8f5]">{Math.round(ui.menuOverlayOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.9"
                  step="0.05"
                  value={ui.menuOverlayOpacity}
                  onChange={(e) => updateUI({ menuOverlayOpacity: Number(e.target.value) })}
                  className="w-full accent-[#2ce8f5]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-300">{t.uiTextColorLabel}</span>
                <input
                  type="color"
                  value={ui.menuTitleColor}
                  onChange={(e) => updateUI({ menuTitleColor: e.target.value })}
                  className="h-7 w-full rounded border border-[#242d3d] bg-[#0b0f17] cursor-pointer"
                />
              </label>
            </div>

            {/* Menu Buttons Composer */}
            <div className="border-t border-[#242d3d] pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{t.uiMenuButtonsTitle}</span>
                <div className="flex items-center gap-1.5">
                  <select
                    value={ui.menuButtonDirection}
                    onChange={(e) =>
                      updateUI({ menuButtonDirection: e.target.value as 'row' | 'column' })
                    }
                    className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1 text-[11px] text-white"
                  >
                    <option value="row">{t.uiChoiceLayouts.inline}</option>
                    <option value="column">{t.uiChoiceLayouts.stack}</option>
                  </select>
                  <button
                    onClick={() => {
                      const nextBtn: CustomMenuButton = {
                        id: `btn_custom_${Date.now()}`,
                        label: t.gameAboutBtn,
                        action: 'credits',
                        visible: true,
                        style: 'outline',
                        modalText: `${project.title}\nBy ${project.author}`,
                      };
                      commitMenuButtons([...menuButtonsList, nextBtn]);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    {t.uiAddMenuBtn}
                  </button>
                  {(['load', 'endings'] as const)
                    .filter((a) => !menuButtonsList.some((b) => b.action === a))
                    .map((a) => (
                      <button
                        key={a}
                        onClick={() =>
                          commitMenuButtons([
                            ...menuButtonsList,
                            { id: `btn_${a}_${Date.now()}`, label: a === 'load' ? gl.load : gl.endings, action: a, visible: true, style: 'secondary' },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#0099db] px-2 py-1 text-[10px] font-semibold text-[#7dd3fc] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        {a === 'load' ? gl.load : gl.endings}
                      </button>
                    ))}
                </div>
              </div>

              <div className="space-y-2">
                {menuButtonsList.map((btn, idx) => (
                  <div
                    key={btn.id}
                    className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={btn.visible}
                        onChange={(e) =>
                          commitMenuButtons(
                            menuButtonsList.map((b) =>
                              b.id === btn.id ? { ...b, visible: e.target.checked } : b,
                            ),
                          )
                        }
                      />
                      <input
                        type="text"
                        value={btn.label}
                        onChange={(e) =>
                          commitMenuButtons(
                            menuButtonsList.map((b) =>
                              b.id === btn.id ? { ...b, label: e.target.value } : b,
                            ),
                          )
                        }
                        className="flex-1 min-w-0 rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-xs text-white"
                      />
                      <select
                        value={btn.style || 'primary'}
                        onChange={(e) =>
                          commitMenuButtons(
                            menuButtonsList.map((b) =>
                              b.id === btn.id
                                ? { ...b, style: e.target.value as CustomMenuButton['style'] }
                                : b,
                            ),
                          )
                        }
                        className="rounded border border-[#242d3d] bg-[#161c2a] px-1.5 py-1 text-[10px] text-slate-200"
                      >
                        <option value="primary">Primary</option>
                        <option value="secondary">Glass</option>
                        <option value="outline">Outline</option>
                      </select>
                      <input
                        type="color"
                        value={btn.bgColor || '#2ce8f5'}
                        onChange={(e) =>
                          commitMenuButtons(
                            menuButtonsList.map((b) =>
                              b.id === btn.id ? { ...b, bgColor: e.target.value } : b,
                            ),
                          )
                        }
                        className="h-6 w-6 rounded border border-[#242d3d] bg-transparent cursor-pointer"
                      />
                      <button
                        onClick={() => moveMenuBtn(idx, -1)}
                        className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => moveMenuBtn(idx, 1)}
                        className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      {(btn.action === 'credits' || btn.action === 'load' || btn.action === 'endings') && (
                        <button
                          onClick={() =>
                            commitMenuButtons(menuButtonsList.filter((b) => b.id !== btn.id))
                          }
                          className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    {btn.action === 'credits' && (
                      <textarea
                        rows={2}
                        value={btn.modalText || ''}
                        onChange={(e) =>
                          commitMenuButtons(
                            menuButtonsList.map((b) =>
                              b.id === btn.id ? { ...b, modalText: e.target.value } : b,
                            ),
                          )
                        }
                        className="w-full rounded border border-[#242d3d] bg-[#161c2a] px-2 py-1 text-[11px] text-slate-300"
                      />
                    )}
                    {(project.variables.some((v) => v.persistent) || project.plotNodes.some((n) => n.type === 'ending')) && (
                      <div data-btn-cond="" className="flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                        <span>{tl('Показывать:', 'Show:')}</span>
                        <select
                          value={btn.showIfVarId || ''}
                          onChange={(e) => commitMenuButtons(menuButtonsList.map((b) => (b.id === btn.id ? { ...b, showIfVarId: e.target.value || undefined, showIfOp: e.target.value === '__endings' ? 'gte' : b.showIfOp, showIfValue: e.target.value === '__endings' ? '1' : b.showIfValue } : b)))}
                          className="rounded border border-[#242d3d] bg-[#161c2a] px-1 py-0.5 text-[10px] text-white"
                        >
                          <option value="">{tl('всегда', 'always')}</option>
                          <option value="__endings">{tl('если концовок найдено…', 'if endings found…')}</option>
                          {project.variables.filter((v) => v.persistent).map((v) => (
                            <option key={v.id} value={v.id}>
                              {tl('если', 'if')} ∞ {v.name}
                            </option>
                          ))}
                        </select>
                        {btn.showIfVarId && (
                          <>
                            <select
                              value={btn.showIfOp || 'eq'}
                              onChange={(e) => commitMenuButtons(menuButtonsList.map((b) => (b.id === btn.id ? { ...b, showIfOp: e.target.value as typeof b.showIfOp } : b)))}
                              className="rounded border border-[#242d3d] bg-[#161c2a] px-1 py-0.5 text-[10px] text-white"
                            >
                              {['eq', 'neq', 'gte', 'lte', 'gt', 'lt'].map((o) => (
                                <option key={o} value={o}>
                                  {{ eq: '=', neq: '≠', gte: '≥', lte: '≤', gt: '>', lt: '<' }[o]}
                                </option>
                              ))}
                            </select>
                            <input
                              value={btn.showIfValue ?? 'true'}
                              onChange={(e) => commitMenuButtons(menuButtonsList.map((b) => (b.id === btn.id ? { ...b, showIfValue: e.target.value } : b)))}
                              className="w-14 rounded border border-[#242d3d] bg-[#161c2a] px-1 py-0.5 text-[10px] text-white"
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: EPISODE TEXTBOX & CHOICE BUTTONS */}
        {editorTab === 'textbox' && (
          <div className="space-y-4 text-xs">
            <TextboxDesigner
              ui={ui}
              lang={lang}
              activeSkin={ui.textboxSkin}
              update={(p) => {
                updateUI(p);
                setPreviewScreen('dialogue');
              }}
              onBoxColor={(c) => onUpdateProject((pr) => ({ ...pr, dialogueBoxColor: c }))}
            />
            <div className="space-y-1.5">
              <span className="text-slate-300 font-medium flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-[#2ce8f5]" />
                {t.uiTextboxPosLabel}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['bottom', 'top', 'center'] as DialogueBoxPosition[]).map((pos) => (
                  <button
                    key={pos}
                    onClick={() => {
                      updateUI({ dialoguePosition: pos });
                      setPreviewScreen('dialogue');
                    }}
                    className={`rounded-xl border py-2 cursor-pointer ${
                      ui.dialoguePosition === pos
                        ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white font-semibold'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                    }`}
                  >
                    {t.uiTextboxPositions[pos]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-slate-300 font-medium">{t.uiPortraitPosLabel}</span>
              <div className="grid grid-cols-5 gap-1">
                {(['auto', 'left', 'right', 'above', 'hidden'] as PortraitPlacement[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => updateUI({ portraitPlacement: p })}
                    className={`rounded-lg border py-1.5 text-[10px] cursor-pointer ${
                      ui.portraitPlacement === p
                        ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white font-semibold'
                        : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                    }`}
                  >
                    {t.uiPortraitPositions[p]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-slate-300 text-[11px]">{t.dialogueColorLabel}</span>
                <input
                  type="color"
                  value={project.dialogueBoxColor || '#090d18'}
                  onChange={(e) =>
                    onUpdateProject((p) => ({ ...p, dialogueBoxColor: e.target.value }))
                  }
                  className="h-8 w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] cursor-pointer"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300 text-[11px]">{t.uiBorderColorLabel}</span>
                <input
                  type="color"
                  value={ui.dialogueBorderColor.slice(0, 7)}
                  onChange={(e) => updateUI({ dialogueBorderColor: e.target.value })}
                  className="h-8 w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] cursor-pointer"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300 text-[11px]">{t.uiTextColorLabel}</span>
                <input
                  type="color"
                  value={ui.dialogueTextColor}
                  onChange={(e) => updateUI({ dialogueTextColor: e.target.value })}
                  className="h-8 w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="space-y-1">
                <span className="text-slate-300">{t.fontStyleLabel}</span>
                <select
                  value={project.fontStyle || 'sans'}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      fontStyle: e.target.value as 'sans' | 'serif' | 'mono',
                    }))
                  }
                  className="w-full h-8 rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 text-white"
                >
                  <option value="sans">Modern Sans</option>
                  <option value="serif">Story Serif</option>
                  <option value="mono">Retro Pixel Mono</option>
                </select>
              </label>

              <div className="space-y-1">
                <span className="text-slate-300">{t.uiUploadTextboxArt}</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => uploadImageField('dialogueBgImageUrl', 'dialogue')}
                    className="flex-1 h-8 inline-flex items-center justify-center gap-1 rounded-lg border border-[#242d3d] bg-[#181f2e] px-2 text-[11px] text-white hover:border-[#2ce8f5] cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    PNG
                  </button>
                  {ui.dialogueBgImageUrl && (
                    <button
                      onClick={() => updateUI({ dialogueBgImageUrl: undefined })}
                      className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-2 text-[10px] text-rose-300 cursor-pointer"
                    >
                      {t.uiClearArt}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>{t.uiDialogueOpacity}</span>
                  <span className="text-[#2ce8f5]">{Math.round(ui.dialogueOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.4"
                  max="1"
                  step="0.05"
                  value={ui.dialogueOpacity}
                  onChange={(e) => updateUI({ dialogueOpacity: Number(e.target.value) })}
                  className="w-full accent-[#2ce8f5]"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between text-slate-300">
                  <span>{t.uiDialogueRadius}</span>
                  <span className="text-[#2ce8f5]">{ui.dialogueRadius}px</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="24"
                  step="2"
                  value={ui.dialogueRadius}
                  onChange={(e) => updateUI({ dialogueRadius: Number(e.target.value) })}
                  className="w-full accent-[#2ce8f5]"
                />
              </label>
            </div>

            {/* Choice / Answer Buttons Designer */}
            <div className="border-t border-[#242d3d] pt-3 space-y-3">
              <div className="space-y-1.5">
                <span className="font-semibold text-[#feae34]">{t.uiChoiceLayoutLabel}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    ['inline', 'stack', 'grid-2', 'floating-center', 'floating-right'] as ChoiceLayoutMode[]
                  ).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => {
                        updateUI({ choiceLayout: mode });
                        setPreviewScreen('dialogue');
                      }}
                      className={`rounded-lg border py-1.5 px-2 text-[11px] cursor-pointer ${
                        ui.choiceLayout === mode
                          ? 'border-[#feae34] bg-[#feae34]/20 text-[#fee761] font-semibold'
                          : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                      }`}
                    >
                      {t.uiChoiceLayouts[mode]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="font-semibold text-white">{t.uiChoicePresetLabel}</span>
                <div className="grid grid-cols-5 gap-1">
                  {(['amber', 'solid', 'glass', 'pixel', 'neon'] as ChoiceStylePreset[]).map((pr) => (
                    <button
                      key={pr}
                      onClick={() =>
                        updateUI({
                          choiceStylePreset: pr,
                          choiceBgColor: undefined,
                          choiceTextColor: undefined,
                          choiceBorderColor: undefined,
                        })
                      }
                      className={`rounded-lg border py-1.5 text-[10px] cursor-pointer ${
                        ui.choiceStylePreset === pr && !ui.choiceBgColor
                          ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white font-semibold'
                          : 'border-[#242d3d] bg-[#181f2e] text-slate-300'
                      }`}
                    >
                      {t.uiChoicePresets[pr]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">BG</span>
                  <input
                    type="color"
                    value={ui.choiceBgColor || '#0099db'}
                    onChange={(e) => updateUI({ choiceBgColor: e.target.value })}
                    className="h-7 w-full rounded border border-[#242d3d] bg-transparent cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">{t.uiTextColorLabel}</span>
                  <input
                    type="color"
                    value={ui.choiceTextColor || '#ffffff'}
                    onChange={(e) => updateUI({ choiceTextColor: e.target.value })}
                    className="h-7 w-full rounded border border-[#242d3d] bg-transparent cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">{t.uiDialogueRadius}</span>
                  <input
                    type="range"
                    min="0"
                    max="24"
                    step="2"
                    value={ui.choiceRadius}
                    onChange={(e) => updateUI({ choiceRadius: Number(e.target.value) })}
                    className="w-full accent-[#feae34] mt-2"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: HUD, PAUSE & IN-GAME SETTINGS */}
        {editorTab === 'hud' && (
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2.5 cursor-pointer">
              <span className="text-slate-200">{t.uiShowHud}</span>
              <input
                type="checkbox"
                checked={ui.hudVisible}
                onChange={(e) => updateUI({ hudVisible: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2.5 cursor-pointer">
              <span className="text-slate-200">{t.uiShowSpeakerTag}</span>
              <input
                type="checkbox"
                checked={ui.showSpeakerTag}
                onChange={(e) => updateUI({ showSpeakerTag: e.target.checked })}
              />
            </label>
            <div data-mobile-settings="" className="space-y-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3">
              <div className="text-white font-semibold">📱 {tl('Телефоны и планшеты', 'Phones & tablets')}</div>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-200">{tl('Ориентация экрана', 'Screen orientation')}</span>
                <select
                  data-mobile-orientation=""
                  value={ui.mobileOrientation || 'landscape'}
                  onChange={(e) => updateUI({ mobileOrientation: e.target.value as 'landscape' | 'any' })}
                  className="rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-slate-200"
                >
                  <option value="landscape">{tl('Только альбомная (просит повернуть телефон)', 'Landscape only (asks to turn the phone)')}</option>
                  <option value="any">{tl('Любая (в книжной — с полосами)', 'Any (letterboxed in portrait)')}</option>
                </select>
              </label>
              {(project.genre === 'topdown-rpg' || project.plotNodes.some((n) => n.type === 'gameplay')) && (
                <>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-slate-200">{tl('Экранный джойстик на карте', 'On-screen d-pad on the map')}</span>
                    <input data-touch-pad-toggle="" type="checkbox" checked={ui.touchPad !== false} onChange={(e) => updateUI({ touchPad: e.target.checked })} />
                  </label>
                  {ui.touchPad !== false && (
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-slate-200">{tl('Сторона джойстика', 'D-pad side')}</span>
                      <select
                        value={ui.touchPadSide || 'right'}
                        onChange={(e) => updateUI({ touchPadSide: e.target.value as 'left' | 'right' })}
                        className="rounded-lg border border-[#242d3d] bg-[#101520] px-2 py-1 text-slate-200"
                      >
                        <option value="right">{tl('Справа', 'Right')}</option>
                        <option value="left">{tl('Слева', 'Left')}</option>
                      </select>
                    </label>
                  )}
                </>
              )}
              <p className="text-[10px] leading-relaxed text-slate-500">
                {tl('На карте можно ходить и касанием клетки — герой сам дойдёт. Проверить вид на телефоне: «Тест игры» → «9:16 Телефон».', 'Players can also tap a tile on the map and the hero walks there. To preview on a phone: Playtest → “9:16 Mobile”.')}
              </p>
            </div>
            <label className="flex items-center justify-between rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2.5 cursor-pointer">
              <span className="text-slate-200">{t.uiPauseEnabled}</span>
              <input
                type="checkbox"
                checked={ui.pauseEnabled}
                onChange={(e) => updateUI({ pauseEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between rounded-xl border border-[#2ce8f5]/35 bg-[#2ce8f5]/10 px-3 py-2.5 cursor-pointer">
              <span className="text-white font-semibold flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-[#2ce8f5]" />
                {t.uiSettingsToggle}
              </span>
              <input
                type="checkbox"
                checked={ui.settingsEnabled}
                onChange={(e) => updateUI({ settingsEnabled: e.target.checked })}
              />
            </label>
            {ui.settingsEnabled && (
              <div data-gs-author="" className="space-y-2.5 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3">
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {tl('Справа — настоящее меню настроек вашей игры. Нажимайте на варианты в нём: так задаются значения, с которыми игрок начнёт.', 'On the right is your game’s real Settings screen. Click options in it to set the values players start with.')}
                </p>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-slate-200">{tl('Кнопка «Пропустить» в катсценах', '“Skip” button in cutscenes')}</span>
                  <input type="checkbox" checked={ui.cutsceneSkip !== false} onChange={(e) => updateUI({ cutsceneSkip: e.target.checked })} />
                </label>
                <div className="space-y-1.5">
                  <div className="text-slate-200">{tl('Языки в игре', 'Languages in the game')}</div>
                  <div className="text-[10px] text-slate-500">{tl('Игрок выберет язык в настройках; при первом запуске подставится язык системы.', 'Players pick the language in Settings; the first launch uses the system language.')}</div>
                  {LANGUAGE_OPTIONS.map((lo) => {
                    const base = lo.code === gsBaseLang;
                    const n = trCount(lo.code);
                    return (
                      <label key={lo.code} data-gs-lang={lo.code} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 ${base ? 'opacity-80' : 'cursor-pointer hover:bg-white/5'}`}>
                        <span className="text-slate-300">
                          {lo.native}{' '}
                          <span className="text-[10px] text-slate-500">
                            {base ? tl('основной', 'base') : n ? tl('переведено строк: {0}', '{0} strings translated').replace('{0}', String(n)) : tl('нет перевода', 'not translated')}
                          </span>
                        </span>
                        <input type="checkbox" disabled={base} checked={gsLangs.includes(lo.code)} onChange={() => toggleGameLang(lo.code)} />
                      </label>
                    );
                  })}
                </div>
                {project.gameSettingsDefaults && (
                  <button className="w-full rounded-lg border border-[#242d3d] px-2 py-1.5 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer" onClick={() => onUpdateProject((prev) => ({ ...prev, gameSettingsDefaults: undefined }))}>
                    {tl('Вернуть стандартные значения', 'Restore standard defaults')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Right Live 16:9 Interactive Preview */}
      <section className="col-span-12 lg:col-span-7 p-6 flex flex-col gap-4 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-xl border border-[#242d3d] bg-[#131823] p-1 text-xs">
            <button
              onClick={() => setPreviewScreen('title')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                previewScreen === 'title' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
              }`}
            >
              {t.titlePreviewTitle}
            </button>
            <button
              onClick={() => setPreviewScreen('dialogue')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                previewScreen === 'dialogue' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
              }`}
            >
              {t.liveFramePreview}
            </button>
            <button
              onClick={() => setPreviewScreen('pause')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                previewScreen === 'pause' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
              }`}
            >
              {t.uiPausePreview}
            </button>
            <button
              onClick={() => setPreviewScreen('settings')}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                previewScreen === 'settings' ? 'bg-[#0099db] text-white font-semibold' : 'text-slate-300'
              }`}
            >
              {t.uiSettingsPreview}
            </button>
          </div>
        </div>

        <div
          ref={stageRef}
          onMouseMove={handleStageMouseMove}
          onMouseUp={() => setDraggingBlock(null)}
          onMouseLeave={() => setDraggingBlock(null)}
          className={`relative aspect-video w-full rounded-2xl border border-[#242d3d] overflow-hidden shadow-2xl select-none ${fontClass}`}
        >
          {/* Backdrop */}
          {previewScreen === 'title' && titleBgMode !== 'scene' ? null : (
            coverScene && (
              <SceneBackdrop
                scene={coverScene}
                characters={project.characters}
                className="absolute inset-0 h-full w-full"
              />
            )
          )}

          {ui.hudVisible && previewScreen === 'dialogue' && (
            <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between text-xs pointer-events-none">
              <span className="rounded-full bg-black/70 px-3 py-1 text-white border border-white/10">
                {coverScene?.name}
              </span>
              {ui.pauseEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-3 py-1 text-slate-200 border border-white/10">
                  <Pause className="h-3 w-3" /> Esc
                </span>
              )}
            </div>
          )}

          {/* MAIN MENU PREVIEW — same renderer as playtest & exported game */}
          {previewScreen === 'title' && (
            <VnHtml
              className="z-20"
              html={titleHtml}
              onMouseDown={(e) => {
                const d = (e.target as HTMLElement).closest('[data-drag]') as HTMLElement | null;
                if (d && ui.menuLayout === 'custom') {
                  e.preventDefault();
                  setDraggingBlock(d.dataset.drag === 'buttons' ? 'buttons' : 'title');
                }
              }}
            />
          )}

          {/* EPISODE TEXTBOX & CHOICE BUTTONS PREVIEW */}
          {previewScreen === 'dialogue' && (
            <>
              <VnHtml className="z-[5]" html={stageHtml} />
              <VnHtml className="z-10" html={dialogueHtml} />
            </>
          )}

          {/* PAUSE MENU PREVIEW */}
          {previewScreen === 'pause' && (
            <div className="absolute inset-0 z-30 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center">
              <div className="w-64 rounded-2xl border border-[#242d3d] bg-[#121722] p-5 text-center space-y-2.5 shadow-2xl">
                <div className="text-sm font-bold text-white uppercase tracking-wider">
                  {t.pauseMenuTitle}
                </div>
                <div className="rounded-xl bg-[#0099db] py-2 text-xs font-semibold text-white">
                  {t.btnContinue}
                </div>
                {ui.settingsEnabled && (
                  <div className="rounded-xl border border-[#2ce8f5]/40 bg-[#2ce8f5]/10 py-2 text-xs font-semibold text-[#2ce8f5]">
                    {t.gameSettingsBtn}
                  </div>
                )}
                <div className="rounded-xl border border-white/15 py-2 text-xs text-slate-200">
                  {t.btnRestart}
                </div>
              </div>
            </div>
          )}

          {/* IN-GAME SETTINGS PREVIEW — the real Settings screen of the game; clicks set the defaults players start with */}
          {previewScreen === 'settings' && (
            <div data-gs-preview="" className="absolute inset-0 z-30">
              <GameSettingsPanel
                schema={gsSchema}
                values={{ ...gameSettingsDefaults(project), fullscreen: false, lang: gsBaseLang }}
                lang={gsBaseLang}
                tab={gsTab}
                onAction={onGsPreviewAction}
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
