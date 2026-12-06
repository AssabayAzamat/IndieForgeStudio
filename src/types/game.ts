import type { VoxelModel } from '../engine3d/voxel';
export type { VoxelModel } from '../engine3d/voxel';
export type LanguageCode = 'en' | 'ru' | 'zh' | 'ja' | 'ko';

export type GameGenre = 'visual-novel' | 'topdown-rpg';

export type CharacterExpression = 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised';

export type HairStyle = 'short' | 'long' | 'spiky' | 'bob' | 'hood' | 'none';
export type OutfitStyle = 'jacket' | 'robe' | 'armor' | 'casual' | 'cloak';
export type AccessoryStyle = 'none' | 'glasses' | 'scarf' | 'headband' | 'crown' | 'visor';
export type CharacterArchetype = 'hero' | 'mage' | 'rogue' | 'beastfolk' | 'cyborg';
export type HeldWeapon = 'none' | 'broadsword' | 'staff' | 'daggers' | 'shield' | 'blaster';
export type AmuletRelic = 'none' | 'sunstone' | 'moontear' | 'starcore' | 'shadoweye';
export type SpriteAnimKey =
  | 'idle'
  | 'walk_down'
  | 'walk_up'
  | 'walk_side'
  | 'attack'
  | 'hurt'
  | 'victory';
export type SpriteLayerKey = 'hair' | 'face' | 'armor' | 'body' | 'shadow';
export type SpriteCanvasSize = 16 | 24 | 32 | 64;

export interface SpriteLayerMeta {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  kind: 'modular' | 'custom';
  builtinKey?: SpriteLayerKey;
}

export type VariableValueType = 'number' | 'boolean' | 'text';
export type VariableOp = 'set' | 'add' | 'sub' | 'mul' | 'toggle';
export type ConditionOp = 'eq' | 'neq' | 'gte' | 'lte' | 'gt' | 'lt';

export interface CustomCharacterStat {
  id: string;
  name: string;
  type: VariableValueType;
  value: string;
  maxValue?: string;
  showInHud?: boolean;
}

export interface CharacterStats {
  hp: number;
  speed: number;
  attack: number;
  startingItems: string;
  relationshipFlagId?: string;
}

export interface CharacterAvatarConfig {
  archetype?: CharacterArchetype;
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  outfitStyle: OutfitStyle;
  outfitColor: string;
  accentColor: string;
  accessory: AccessoryStyle;
  heldItem?: HeldWeapon;
  amulet?: AmuletRelic;
}

export type CharacterStickerType =
  | 'sword'
  | 'staff'
  | 'book'
  | 'orb'
  | 'cat'
  | 'wings'
  | 'shield'
  | 'sparkles';

export interface CharacterPlacedSticker {
  id: string;
  stickerType: CharacterStickerType;
  label: string;
  xPct: number;
  yPct: number;
  scale: number;
}

export interface CharacterEquipSlot {
  id: string;
  slot: string;
  itemName: string;
  linkedItemId?: string;
}

export interface CharacterTrait {
  id: string;
  traitType: string;
  content: string;
}

/** One image of a layered visual-novel sprite (a body pose, or a face drawn on top of it). */
export interface SpriteArt {
  id: string;
  name: string;
  dataUrl: string;
}

export interface GameCharacter {
  id: string;
  /** Visual-novel sprite layers: full-body poses, and optional faces (same canvas, transparent) drawn on top. */
  spritePoses?: SpriteArt[];
  spriteFaces?: SpriteArt[];
  /** Uploaded art before automatic background removal (to allow reverting). */
  /** Look on 2.5D/3D maps: detailed chibi built from the avatar (default) or the hand-made pixel sprite. */
  mapSprite?: 'chibi' | 'pixel';
  customImageOriginalDataUrl?: string;
  name: string;
  nickname?: string;
  charClass?: string;
  initialLevel?: number;
  maxLevel?: number;
  role: string;
  bio: string;
  note?: string;
  themeColor: string;
  voicePitch: number;
  isPlayer?: boolean;
  avatarMode: 'builder' | 'custom';
  avatar: CharacterAvatarConfig;
  customImageDataUrl?: string;
  faceImageDataUrl?: string;
  /** The portrait as uploaded, before its background was cut out (to undo the cut). */
  faceImageOriginalDataUrl?: string;
  battlerImageDataUrl?: string;
  defaultExpression: CharacterExpression;
  stickers?: CharacterPlacedSticker[];
  spriteSize?: SpriteCanvasSize;
  pixelAnimations?: Partial<Record<SpriteAnimKey, string[][][]>>;
  frameDurationsMs?: Partial<Record<SpriteAnimKey, number[]>>;
  spriteLayers?: SpriteLayerMeta[];
  customLayerPixels?: Record<string, Partial<Record<SpriteAnimKey, string[][][]>>>;
  layerVisibility?: Partial<Record<SpriteLayerKey, boolean>>;
  stats?: CharacterStats;
  customStats?: CustomCharacterStat[];
  initialEquipment?: CharacterEquipSlot[];
  traits?: CharacterTrait[];
}

export type TileType =
  | 'grass'
  | 'path'
  | 'water'
  | 'stone'
  | 'wood'
  | 'wall'
  | 'flower'
  | 'portal'
  | 'tree'
  | 'house'
  | 'chest'
  | 'campfire';

export type WeatherType = 'none' | 'rain' | 'snow' | 'fireflies' | 'stars';
export type TimeOfDay = 'day' | 'sunset' | 'night' | 'neon' | 'dungeon';

export interface SceneNpcPlacement {
  id: string;
  characterId: string;
  x: number;
  y: number;
  label: string;
  startNodeId: string;
  conditionVarId?: string;
  conditionOp?: ConditionOp;
  conditionValue?: string;
  fallbackNodeId?: string;
}

export type MapTriggerType =
  | 'portal'
  | 'proximity_dialogue'
  | 'pickup_chest'
  /** Game-logic triggers (see the «Логика игры» page). */
  | 'battle'
  | 'trap'
  | 'heal_zone'
  | 'status_zone'
  | 'guard_shrine'
  | 'logic_chest'
  | 'shop'
  | 'reward'
  | 'logic_event';

export interface MapTrigger {
  id: string;
  type: MapTriggerType;
  x: number;
  y: number;
  label: string;
  targetSceneId?: string;
  targetNodeId?: string;
  rewardVarId?: string;
  rewardOp?: VariableOp;
  rewardValue?: string;
  rewardItemId?: string;
  once?: boolean;
  conditionVarId?: string;
  conditionOp?: ConditionOp;
  conditionValue?: string;
  /** battle: enemy ids (repeat an id for several of the same enemy). */
  enemyIds?: string[];
  /** battle: who acts first — 'ambush' = enemies attack first, 'preemptive' = the hero strikes first. */
  initiative?: 'normal' | 'ambush' | 'preemptive';
  canFlee?: boolean;
  winNodeId?: string;
  loseNodeId?: string;
  /** trap: damage; heal_zone: HP (0 = full); reward: XP. */
  amount?: number;
  gold?: number;
  statusId?: string;
  chestTypeId?: string;
  shopId?: string;
  /** Required player level (logic triggers). */
  minLevel?: number;
  /** Required item (consumed when requireItemConsumed). */
  requireItemId?: string;
  requireItemConsumed?: boolean;
  /** Fires again every time the hero steps on it (traps / zones); otherwise uses `once`. */
  message?: string;
}

export interface BackgroundAtmosphere {
  timeOfDay: TimeOfDay;
  skyTop: string;
  skyBottom: string;
  groundColor: string;
  accentProp: 'none' | 'mountains' | 'city' | 'forest' | 'ruins' | 'interior';
  weather: WeatherType;
}

export type BuiltinSynthMood =
  | 'starlight'
  | 'village'
  | 'mystery'
  | 'adventure'
  | 'piano'
  | 'boss';

export interface MusicTrack {
  id: string;
  name: string;
  source: 'builtin' | 'custom';
  mood?: BuiltinSynthMood;
  customAudioDataUrl?: string;
  description: string;
  bpm?: number;
}

export type CameraEffect = 'none' | 'zoom-in' | 'pan-left' | 'pan-right' | 'fade' | 'shake';

export interface CutsceneFrame {
  id: string;
  sceneId?: string;
  customImageDataUrl?: string;
  characterId?: string;
  expression?: CharacterExpression;
  caption: string;
  cameraEffect: CameraEffect;
  durationSec: number;
}

export interface Cutscene {
  id: string;
  title: string;
  description: string;
  musicTrackId?: string;
  frames: CutsceneFrame[];
}

export type ScenePropCategory =
  | 'nature'
  | 'buildings'
  | 'interior'
  | 'magic'
  | 'items'
  | 'scifi'
  | 'custom';

export type ScenePropType =
  | 'tree'
  | 'oak_tree'
  | 'rock'
  | 'bush'
  | 'waterfall'
  | 'moon'
  | 'house'
  | 'castle'
  | 'tavern'
  | 'bridge'
  | 'fence'
  | 'ruins_arch'
  | 'table'
  | 'chair'
  | 'bed'
  | 'bookshelf'
  | 'window_frame'
  | 'carpet'
  | 'campfire'
  | 'lantern'
  | 'torch'
  | 'portal'
  | 'crystal'
  | 'altar'
  | 'chest'
  | 'pillar'
  | 'barrel'
  | 'crate'
  | 'signpost'
  | 'potion_bottle'
  | 'holo_screen'
  | 'neon_sign'
  | 'capsule'
  | 'street_lamp'
  | 'crate_metal'
  | 'custom';

export interface CustomPropDef {
  id: string;
  name: string;
  imageDataUrl: string;
  /** The picture as uploaded, before its background was cut out. */
  originalDataUrl?: string;
}

export interface ScenePlacedProp {
  id: string;
  propType: ScenePropType;
  label: string;
  customImageDataUrl?: string;
  customPropId?: string;
  xPct: number;
  yPct: number;
  scale: number;
}

export interface ScenePlacedCharacter {
  id: string;
  characterId: string;
  label: string;
  expression?: CharacterExpression;
  xPct: number;
  yPct: number;
  scale: number;
}

export interface CustomTileDef {
  id: string;
  name: string;
  imageDataUrl: string;
  walkable: boolean;
}

export type Map3DObjectType =
  | 'mansion'
  | 'blue_house'
  | 'stone_house'
  | 'iron_fence'
  | 'wood_fence'
  | 'hedge'
  | 'flowerbed'
  | 'fountain'
  | 'streetlamp'
  | 'bench'
  | 'bridge'
  | 'stairs'
  | 'statue'
  | 'stained_glass'
  | 'throne'
  | 'pillar'
  | 'fireplace'
  | 'bed'
  | 'sofa'
  | 'table'
  | 'desk_lamp'
  | 'bookshelf'
  | 'clock'
  | 'mirror'
  | 'cabinet'
  | 'plushie'
  | 'carpet'
  | 'chest'
  | 'crate'
  | 'barrel'
  | 'tree'
  | 'portal'
  | 'arch'
  | 'tower_house'
  | 'shop'
  | 'timber_cottage'
  | 'stone_wall'
  | 'well'
  | 'cart'
  | 'signpost'
  | 'market_stall'
  | 'mailbox'
  | 'planter'
  | 'round_tree'
  | 'cherry_tree'
  | 'bush'
  | 'rock'
  | 'tall_grass'
  | 'log'
  | 'mushroom'
  | 'custom';

export type Map3DTheme = 'town' | 'palace' | 'cliffs' | 'desert' | 'manor' | 'dungeon' | 'cyber' | 'forest';

export interface Map3DObject {
  id: string;
  objectType: Map3DObjectType;
  label: string;
  customImageDataUrl?: string;
  /** Workshop voxel model (objectType 'custom'). */
  customModelId?: string;
  x: number;
  y: number;
  zLevel: number;
  footprintW?: number;
  footprintH?: number;
  rotationDeg: 0 | 90 | 180 | 270;
  layoutAxis?: 'horizontal' | 'vertical';
  scale?: number;
  solid?: boolean;
  /** Editor display: hidden objects are skipped in the game too; opacity < 1 draws it see-through. */
  hidden?: boolean;
  opacity?: number;
  noShadow?: boolean;
}

export interface GameScene {
  id: string;
  name: string;
  description: string;
  visualMode: 'atmosphere' | 'painted' | 'custom';
  atmosphere: BackgroundAtmosphere;
  paintedDataUrl?: string;
  customImageDataUrl?: string;
  musicTrackId?: string;
  entryNodeId: string;
  gridWidth: number;
  gridHeight: number;
  tiles: TileType[];
  foregroundTiles?: (string | null)[];
  collisions?: boolean[];
  triggers?: MapTrigger[];
  lightingTint?: string;
  lightingOpacity?: number;
  playerSpawn: { x: number; y: number };
  npcs: SceneNpcPlacement[];
  placedProps?: ScenePlacedProp[];
  placedCharacters?: ScenePlacedCharacter[];
  mapDimension?: '2d' | '3d';
  map3dTheme?: Map3DTheme;
  map3dDof?: boolean;
  map3dWeather?: 'none' | 'snow' | 'petals';
  tileElevations?: number[];
  objects3d?: Map3DObject[];
  dialogueBoxColorOverride?: string;
  dialogueBorderColorOverride?: string;
  dialogueTextColorOverride?: string;
  dialoguePositionOverride?: DialogueBoxPosition;
}

export type PlotNodeType =
  | 'start'
  | 'dialogue'
  | 'narration'
  | 'choice'
  | 'cutscene'
  | 'variable'
  | 'scene_change'
  | 'input'
  | 'gameplay'
  | 'branch'
  | 'minigame'
  | 'ending';

/** What the player must do in a playable (2D / 2.5D / 3D) scene before the story continues. */
export type GameplayObjective = 'reach' | 'trigger' | 'talk' | 'defeat' | 'collect' | 'var' | 'explore';
export interface GameplayGoal {
  sceneId: string;
  /** Start position (defaults to the scene's spawn). */
  spawnX?: number;
  spawnY?: number;
  objective: GameplayObjective;
  /** reach: target cell (+ radius in cells). */
  x?: number;
  y?: number;
  radius?: number;
  triggerId?: string;
  characterId?: string;
  /** defeat: enemies to defeat; collect: items needed. */
  count?: number;
  itemId?: string;
  varId?: string;
  op?: ConditionOp;
  value?: string;
  /** Text shown in the objective banner (supports {variables}). */
  hint?: string;
  /** Optional time limit; on timeout go to failNodeId (or restart the challenge). */
  timeLimitSec?: number;
  failNodeId?: string;
}

/** Word-choice mini-game ("write a poem"): every picked word adds points to variables. */
export interface WordGameWord {
  id: string;
  text: string;
  /** varId -> points this word gives. */
  scores: Record<string, number>;
}
export interface WordGame {
  rounds: number;
  perRound: number;
  words: WordGameWord[];
  /** Who reacts (hops) when a word gives their variable the most points. */
  reactors: { varId: string; characterId: string }[];
  font?: string;
}

/** One rule of a "branch" step: if the variable matches, go to targetNodeId. */
export interface BranchRule {
  id: string;
  varId: string;
  op?: ConditionOp;
  /** Compared with a fixed value… */
  value?: string;
  /** …or with another variable (e.g. "Vera's points > Lina's points"). */
  compareVarId?: string;
  targetNodeId: string;
}

export interface PlotChoiceOption {
  id: string;
  text: string;
  targetNodeId: string;
  /** Hide this option after the player has picked it once (menus that repeat until everything is chosen). */
  once?: boolean;
  conditionVarId?: string;
  conditionOp?: ConditionOp;
  conditionValue?: string;
  effectVarId?: string;
  effectOp?: VariableOp;
  effectValue?: string;
}

export interface VariableEffect {
  id: string;
  varId: string;
  op: VariableOp;
  value: string;
}

export type SpeakerPosition = 'left' | 'center' | 'right' | 'farleft' | 'farright';
/** How a character appears on stage (or 'hop' — a little jump on this line). */
export type EnterAnim = 'fade' | 'hop' | 'slide-left' | 'slide-right' | 'none';
export type StageEffect = 'none' | 'fade' | 'darken' | 'shake' | 'flash' | 'glitch' | 'noise' | 'invert' | 'silence' | 'crash';
export type SfxType = 'none' | 'chime' | 'door' | 'alert' | 'sparkle';

export interface PlotNode {
  id: string;
  type: PlotNodeType;
  title: string;
  x: number;
  y: number;
  characterId?: string;
  expression?: CharacterExpression;
  text: string;
  nextNodeId?: string;
  choices?: PlotChoiceOption[];
  cutsceneId?: string;
  musicTrackId?: string;
  sceneId?: string;
  speakerPosition?: SpeakerPosition;
  /** Recorded voice-over for this line (audio data URL) and its file name. */
  voiceDataUrl?: string;
  voiceName?: string;
  stageEffect?: StageEffect;
  sfxType?: SfxType;
  targetSceneId?: string;
  variableId?: string;
  variableOp?: VariableOp;
  variableValue?: string;
  onEnterEffects?: VariableEffect[];
  endingTitle?: string;
  /** input: where the typed text goes. */
  inputVarId?: string;
  /** input: rename this character with the typed text (e.g. the player's name). */
  inputCharacterId?: string;
  inputPlaceholder?: string;
  inputDefault?: string;
  inputMaxLength?: number;
  /** gameplay: playable map challenge. */
  gameplay?: GameplayGoal;
  /** Chapter / group in the story graph ("Day 1"). Editor-only: frames, filter, layout. */
  chapter?: string;
  /** Full-screen chapter card ("Day 2"): the step text is shown big on a dark screen. */
  splash?: boolean;
  /** Staging: characters that leave the stage before this line ('*' = everyone). */
  leave?: string[];
  /** Staging: how the speaker appears (or hops) on this line. */
  enterAnim?: EnterAnim;
  /** Staging: the speaker comes close to the camera on this line. */
  closeUp?: boolean;
  /** Layered sprite of the speaker on this line (ids from the character's spritePoses / spriteFaces). Unset = keep the previous one. */
  pose?: string;
  face?: string;
  /** Name shown instead of the speaker's real name on this line (e.g. "???" before an introduction). */
  displayName?: string;
  /** branch: 'rules' — first matching rule wins; 'highest' — the rule whose variable is largest wins. Falls back to nextNodeId. */
  /** minigame: the word-choice game (the step text is shown as its intro). */
  wordGame?: WordGame;
  branchMode?: 'rules' | 'highest';
  branches?: BranchRule[];
}

export interface StoryVariable {
  id: string;
  name: string;
  type: VariableValueType;
  initialValue: string;
  description: string;
  /** Show the value in the in-game HUD (map mode). */
  showInHud?: boolean;
  /** Kept across playthroughs: not reset by "New game" and shared by all saves (e.g. "act 1 finished"). */
  persistent?: boolean;
}

export interface GameAssetItem {
  id: string;
  name: string;
  kind: 'image' | 'audio';
  dataUrl: string;
  tag?: string;
}

export interface GameItemDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  linkedFlagId?: string;
  isKeyItem?: boolean;
}

export type MenuLayoutMode = 'centered' | 'left' | 'right' | 'minimal' | 'custom';
export type DialogueBoxPosition = 'bottom' | 'top' | 'center';
export type PortraitPlacement = 'auto' | 'left' | 'right' | 'above' | 'hidden';
export type ChoiceLayoutMode = 'inline' | 'stack' | 'grid-2' | 'floating-center' | 'floating-right';
export type ChoiceStylePreset = 'amber' | 'solid' | 'glass' | 'pixel' | 'neon';

export interface CustomMenuButton {
  id: string;
  label: string;
  action: 'new_game' | 'continue' | 'settings' | 'credits' | 'load' | 'endings';
  visible: boolean;
  style?: 'primary' | 'secondary' | 'outline';
  bgColor?: string;
  textColor?: string;
  modalText?: string;
  /** Show the button only when a condition on a persistent variable (or `__endings` = endings found) holds. */
  showIfVarId?: string;
  showIfOp?: ConditionOp;
  showIfValue?: string;
}

export interface GameUISettings {
  menuLayout: MenuLayoutMode;
  dialogueOpacity: number;
  dialogueRadius: number;
  hudVisible: boolean;
  pauseEnabled: boolean;
  showSpeakerTag: boolean;
  // Textbox styling & positioning
  dialoguePosition?: DialogueBoxPosition;
  dialogueBorderColor?: string;
  dialogueBorderWidth?: number;
  dialogueTextColor?: string;
  dialogueBgImageUrl?: string;
  portraitPlacement?: PortraitPlacement;
  // Choice / Answer buttons styling & positioning
  choiceLayout?: ChoiceLayoutMode;
  choiceAlign?: 'left' | 'center' | 'right';
  choiceStylePreset?: ChoiceStylePreset;
  choiceBgColor?: string;
  choiceTextColor?: string;
  choiceBorderColor?: string;
  choiceRadius?: number;
  // Main Menu builder & In-game Settings
  settingsEnabled?: boolean;
  /** Show the "Skip" button in cutscenes (default true). */
  cutsceneSkip?: boolean;
  customMenuBgDataUrl?: string;
  customLogoDataUrl?: string;
  menuOverlayOpacity?: number;
  menuTitleColor?: string;
  menuTitleXPct?: number;
  menuTitleYPct?: number;
  menuButtonsXPct?: number;
  menuButtonsYPct?: number;
  menuButtonDirection?: 'row' | 'column';
  menuButtons?: CustomMenuButton[];

  // ── Title screen designer ──
  titleTheme?: string;
  /** 'theme' = own gradient art, 'scene' = starting scene backdrop, 'image' = custom image */
  titleBg?: 'theme' | 'scene' | 'image';
  titleBgColors?: [string, string, string];
  titleDecor?: VnTitleDecor;
  titleFx?: VnParticleFx;
  titleFont?: VnFontKey;
  titleSize?: number;
  titleEffect?: VnTitleEffect;
  titleAccent?: string;
  titleAnim?: 'none' | 'float' | 'pulse' | 'swing';
  subtitleColor?: string;
  menuButtonSkin?: VnButtonSkin;
  menuButtonColor?: string;
  menuButtonTextColor?: string;
  menuButtonFont?: VnFontKey;
  titleCharacters?: string[];
  titleCharSide?: 'left' | 'right' | 'center';
  /** Characters on the title appear one by one. */
  titleCastAnim?: 'none' | 'rise' | 'slide';
  /** Endless moving pattern over the title background. */
  titlePattern?: 'none' | 'dots' | 'stripes' | 'checker' | 'hearts' | 'stars' | 'grid';
  titlePatternColor?: string;
  /** Hide the text title when a logo image is uploaded. */
  logoOnly?: boolean;
  /** Fonts uploaded by the author. Used as `cf_<id>` in every font picker. */
  customFonts?: CustomFont[];
  /** In-game windows (history, saves, settings, pause) take the main-menu look. */
  windowsLikeMenu?: boolean;
  /** Phones/tablets: 'landscape' (default) asks to turn the device and locks landscape in full screen; 'any' plays letterboxed in portrait too. */
  mobileOrientation?: 'landscape' | 'any';
  /** Phones/tablets: on-screen d-pad on RPG maps. Default on. */
  touchPad?: boolean;
  /** Which side the d-pad sits on. Default right. */
  touchPadSide?: 'left' | 'right';
  /** 'frame' = the uploaded textbox picture IS the box (stretched, no fill/border); 'cover' = picture inside the styled box. */
  dialogueBgImageMode?: 'cover' | 'frame';
  /** Picture for the speaker's name plate (stretched). */
  nameplateImageUrl?: string;
  showEndingsCounter?: boolean;

  // ── Visual-novel textbox designer ──
  textboxDecor?: VnTextboxDecor;
  nameplateStyle?: 'inline' | 'tab' | 'ribbon' | 'bubble' | 'none';
  nameplateColor?: string;
  nameplateTextColor?: string;
  textboxSkin?: string;
  dialogueFont?: VnFontKey;
  dialogueTextSize?: number;
  textboxWidthPct?: number;
  textboxMinHeight?: number;
  showQuickMenu?: boolean;
  stageMode?: 'single' | 'cast';
  dimNonSpeakers?: boolean;
  /** Content warning shown before the main menu on the first launch (empty = none). */
  contentWarning?: string;
  contentWarningAgree?: string;
  /** Draw the player character's sprite on stage (off = first-person, the usual for visual novels). */
  showPlayerSprite?: boolean;
  spriteSizePct?: number;
  advanceIndicator?: boolean;
}

export type VnFontKey = 'sans' | 'rounded' | 'serif' | 'elegant' | 'hand' | 'mono' | 'impact' | 'pixel' | `cf_${string}`;
/** A font file uploaded by the author (TTF / OTF / WOFF), embedded into the game. */
export interface CustomFont {
  id: string;
  name: string;
  dataUrl: string;
}
export type VnTitleDecor = 'none' | 'sun' | 'moon' | 'hills' | 'city' | 'grid' | 'scanlines' | 'frame' | 'clouds';
export type VnParticleFx = 'none' | 'stars' | 'petals' | 'snow' | 'rain' | 'fireflies' | 'bubbles' | 'embers' | 'sparkles';
export type VnTitleEffect = 'shadow' | 'glow' | 'outline' | 'gradient' | 'retro' | 'soft';
export type VnButtonSkin = 'classic' | 'pill' | 'glass' | 'paper' | 'pixel' | 'neon' | 'ribbon' | 'text';
export type VnTextboxDecor = 'classic' | 'glass' | 'pastel' | 'paper' | 'pixel' | 'neon' | 'cinema' | 'storybook';


export interface StoreListing {
  /** Google Play short description (≤ 80 characters), also used as the Steam / App Store subtitle */
  shortDescription?: string;
  /** full description (Google Play ≤ 4000, App Store ≤ 4000, Steam "About this game") */
  fullDescription?: string;
  /** contact e-mail for the store page and the privacy policy */
  contactEmail?: string;
  /** developer / studio name shown in the store and the privacy policy */
  developerName?: string;
  /** website (optional) */
  website?: string;
  /** answers for the age-rating questionnaires */
  rating?: { violence?: 'none' | 'cartoon' | 'realistic'; scary?: boolean; romance?: boolean; language?: boolean; gambling?: boolean };
  /** path of the Google Play service account JSON on this computer (never stored inside the project file's export) */
  googlePlayServiceAccountPath?: string;
  googlePlayTrack?: 'internal' | 'alpha' | 'beta' | 'production';
}

export interface GameProject {
  version: number;
  id: string;
  title: string;
  subtitle: string;
  author: string;
  genre: GameGenre;
  accentColor: string;
  startingSceneId: string;
  /** Plot step a new game begins with ("▶ Game start"). Empty = default rule, see utils/plotStart. */
  startNodeId?: string;
  /** Author defaults for the player's Settings screen (see utils/gameSettings). */
  gameSettingsDefaults?: Record<string, number | boolean | string>;
  titleBgSceneId?: string;
  titleMusicTrackId?: string;
  resolution?: '1920x1080' | '1280x720';
  dialogueBoxColor?: string;
  fontStyle?: 'sans' | 'serif' | 'mono';
  textSpeed?: 'slow' | 'normal' | 'fast';
  gameLanguage?: LanguageCode;
  autoSaveEnabled?: boolean;
  performanceMode?: 'auto' | 'eco' | 'balanced' | 'ultra';
  buildVersion?: string;
  steamAppId?: string;
  steamDepotId?: string;
  /** Android application id (Google Play package name), e.g. com.studio.game */
  androidPackageId?: string;
  /** Android versionCode: must grow with every Google Play upload */
  androidVersionCode?: number;
  /** path of the signing key file (.ifkey) on this computer; the password is never stored */
  androidKeyPath?: string;
  /** iOS bundle id (App Store); defaults to the Android application id */
  iosBundleId?: string;
  /** iOS build number of the last exported project */
  iosBuild?: number;
  /** show "Made with IndieForge Studio" at game start (always on with the free editor licence) */
  madeWithSplash?: boolean;
  /** Store page texts and publishing settings (Release → Publish in stores) */
  storeListing?: StoreListing;
  uiSettings?: GameUISettings;
  assets?: GameAssetItem[];
  items?: GameItemDef[];
  customTiles?: CustomTileDef[];
  /** Objects made in the Object Workshop (used by 2.5D / 3D maps). */
  customModels?: VoxelModel[];
  customProps?: CustomPropDef[];
  gameTranslations?: Record<string, Partial<Record<LanguageCode, string>>>;
  /** Languages the player can pick in the game's Settings. Empty = every language that has translations. */
  gameLanguages?: LanguageCode[];
  variables: StoryVariable[];
  musicTracks: MusicTrack[];
  cutscenes: Cutscene[];
  characters: GameCharacter[];
  scenes: GameScene[];
  plotNodes: PlotNode[];
  /** Game backend: stats, XP, skills, battles, loot, chests, shops, rules. */
  gameRules?: import('./rules').GameRules;
  updatedAt: string;
}

export type StudioTab =
  | 'dashboard'
  | 'ui'
  | 'items'
  | 'characters'
  | 'scenes'
  | 'plot'
  | 'music'
  | 'assets'
  | 'localization'
  | 'logic'
  | 'playtest'
  | 'release';
