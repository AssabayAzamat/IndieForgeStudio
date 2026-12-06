import type {
  ChoiceStylePreset,
  CustomMenuButton,
  DialogueBoxPosition,
  GameProject,
  GameScene,
  GameUISettings,
} from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { GS_WORDS } from './gameSettings';
import { VN_GAME_LABELS } from './vnPresets';
import { getUiLang } from '../i18n/extra';

export const DEFAULT_UI_SETTINGS: Required<
  Pick<
    GameUISettings,
    | 'menuLayout'
    | 'dialogueOpacity'
    | 'dialogueRadius'
    | 'hudVisible'
    | 'pauseEnabled'
    | 'showSpeakerTag'
    | 'dialoguePosition'
    | 'dialogueBorderColor'
    | 'dialogueBorderWidth'
    | 'dialogueTextColor'
    | 'portraitPlacement'
    | 'choiceLayout'
    | 'choiceAlign'
    | 'choiceStylePreset'
    | 'choiceRadius'
    | 'settingsEnabled'
    | 'menuOverlayOpacity'
    | 'menuTitleColor'
    | 'menuTitleXPct'
    | 'menuTitleYPct'
    | 'menuButtonsXPct'
    | 'menuButtonsYPct'
    | 'menuButtonDirection'
  >
> = {
  menuLayout: 'centered',
  dialogueOpacity: 0.92,
  dialogueRadius: 16,
  hudVisible: true,
  pauseEnabled: true,
  showSpeakerTag: true,
  dialoguePosition: 'bottom',
  dialogueBorderColor: '#2ce8f540',
  dialogueBorderWidth: 1,
  dialogueTextColor: '#e2e8f0',
  portraitPlacement: 'auto',
  choiceLayout: 'inline',
  choiceAlign: 'left',
  choiceStylePreset: 'amber',
  choiceRadius: 12,
  settingsEnabled: true,
  menuOverlayOpacity: 0.55,
  menuTitleColor: '#ffffff',
  menuTitleXPct: 50,
  menuTitleYPct: 36,
  menuButtonsXPct: 50,
  menuButtonsYPct: 68,
  menuButtonDirection: 'row',
};

export interface ResolvedUI extends ReturnType<typeof resolveEffectiveUI> {}

/** Resolves global UI settings merged with optional per-episode (scene) textbox overrides. */
export function resolveEffectiveUI(project: GameProject, scene?: GameScene | null) {
  const base = { ...DEFAULT_UI_SETTINGS, ...(project.uiSettings || {}) };
  const dialogueBoxColor =
    scene?.dialogueBoxColorOverride || project.dialogueBoxColor || '#090d18';
  const dialogueBorderColor =
    scene?.dialogueBorderColorOverride || base.dialogueBorderColor || '#334155';
  const dialogueTextColor =
    scene?.dialogueTextColorOverride || base.dialogueTextColor || '#e2e8f0';
  const dialoguePosition: DialogueBoxPosition =
    scene?.dialoguePositionOverride || base.dialoguePosition || 'bottom';

  return {
    ...base,
    dialogueBoxColor,
    dialogueBorderColor,
    dialogueTextColor,
    dialoguePosition,
    dialogueBgImageUrl: base.dialogueBgImageUrl,
    choiceBgColor: base.choiceBgColor,
    choiceTextColor: base.choiceTextColor,
    choiceBorderColor: base.choiceBorderColor,
    customMenuBgDataUrl: base.customMenuBgDataUrl,
    customLogoDataUrl: base.customLogoDataUrl,
    menuButtons: base.menuButtons,
  };
}

/** Returns default main menu button items localized to the active UI strings. */
export function getDefaultMenuButtons(t: TranslationStrings): CustomMenuButton[] {
  return [
    {
      id: 'btn_new_game',
      label: t.btnNewGame,
      action: 'new_game',
      visible: true,
      style: 'primary',
    },
    {
      id: 'btn_continue',
      label: GS_WORDS.continueGame[getUiLang()] || GS_WORDS.continueGame.en,
      action: 'continue',
      visible: true,
      style: 'secondary',
    },
    {
      id: 'btn_load',
      label: (VN_GAME_LABELS[getUiLang()] || VN_GAME_LABELS.en).load,
      action: 'load',
      visible: true,
      style: 'secondary',
    },
    {
      id: 'btn_settings',
      label: t.gameSettingsBtn,
      action: 'settings',
      visible: true,
      style: 'outline',
    },
    {
      id: 'btn_credits',
      label: t.gameAboutBtn,
      action: 'credits',
      visible: false,
      style: 'outline',
      modalText: 'WASD / Arrows — Move\nE / Space — Interact\nEsc — Pause',
    },
  ];
}

/** Resolves ordered main menu buttons respecting settingsEnabled toggle. */
export function resolveMenuButtons(
  ui: ReturnType<typeof resolveEffectiveUI>,
  t: TranslationStrings,
): CustomMenuButton[] {
  const raw = ui.menuButtons && ui.menuButtons.length > 0 ? ui.menuButtons : getDefaultMenuButtons(t);
  return raw.filter((b) => b.visible && (b.action !== 'settings' || ui.settingsEnabled !== false));
}

/** Computes inline CSS style for a choice/answer button preset or custom override. */
export function getChoiceButtonStyle(
  preset: ChoiceStylePreset = 'amber',
  customBg?: string,
  customText?: string,
  customBorder?: string,
  radius: number = 12,
): { backgroundColor: string; color: string; borderColor: string; borderRadius: string } {
  const presets: Record<ChoiceStylePreset, { bg: string; text: string; border: string }> = {
    amber: { bg: 'rgba(245, 158, 11, 0.16)', text: '#fef3c7', border: 'rgba(251, 191, 36, 0.45)' },
    solid: { bg: '#0099db', text: '#ffffff', border: '#2ce8f5' },
    glass: { bg: 'rgba(255, 255, 255, 0.1)', text: '#f8fafc', border: 'rgba(255, 255, 255, 0.28)' },
    pixel: { bg: '#181425', text: '#fee761', border: '#feae34' },
    neon: { bg: 'rgba(44, 232, 245, 0.14)', text: '#2ce8f5', border: '#2ce8f5' },
  };
  const p = presets[preset] || presets.amber;
  return {
    backgroundColor: customBg || p.bg,
    color: customText || p.text,
    borderColor: customBorder || p.border,
    borderRadius: `${preset === 'pixel' ? 0 : radius}px`,
  };
}
