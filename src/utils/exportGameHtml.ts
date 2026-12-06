import { madeWithSplash } from './license';
import { chibiBattler } from '../engine3d/chibi';
import type { GameCharacter, GameProject } from '../types/game';
import { TRANSLATIONS, type TranslationStrings } from '../i18n/translations';
import type { LanguageCode } from '../types/game';
import { pickLang } from '../i18n/extra';
import { ensureCharacterAnimations } from './pixelSpriteEngine';
import { MAP3D_OBJECT_CATALOG, MAP3D_OBJECT_SVGS, MAP3D_THEMES } from './map3dCatalog';
import { paintFloor } from './map3dTextures';
import ENGINE3D_SRC from '../generated/engine3d.runtime.js.txt?raw';
import LOGIC_SRC from '../generated/logic.runtime.js.txt?raw';
import { logicItemList, projectRules } from '../logic/project';
import { characterSheet } from '../engine3d/sheets';
import { createVnKit } from './vnKit';
import { usedFontKeys, webFontCss } from './webFonts';
import { goalMet, interpolateText } from './textVars';
import { defaultGoalHint } from '../components/PlotNodeExtras';
import { VN_GAME_LABELS } from './vnPresets';
import { vnPortraitHtml } from '../components/VnHtml';
import type { CharacterExpression } from '../types/game';
import type { GameScene } from '../types/game';
import { SCENE_PROP_SVG_MAP } from './scenePropCatalog';
import { listUnifiedVariables } from './variableEngine';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PIXEL_TILE_CATALOG, PixelTileSvg } from '../components/PixelTileIcon';
import { GAME_START_JS } from './plotStart';
import { GS_TABS, GS_WORDS, GS_CSS, gsPanelHtml, gameSettingsDefaults } from './gameSettings';
import { gameSettingsSchemaFor, gameLanguagesFor } from './gameSettings';

const SHEET_ROWS = ['idle', 'walk_down', 'walk_up', 'walk_side'] as const;
const SHEET_FRAMES = 4;

/** 4×4 sprite sheet (rows: idle, walk down, walk up, walk side → right) for animated characters in the game. */
function renderSpriteSheetDataUrl(character: GameCharacter): string {
  if (character.avatarMode === 'custom' && character.customImageDataUrl) return '';
  try {
    if (typeof document === 'undefined') return '';
    const anims = ensureCharacterAnimations(character);
    const size = anims.idle?.[0]?.length || 0;
    if (!size) return '';
    const canvas = document.createElement('canvas');
    canvas.width = size * SHEET_FRAMES;
    canvas.height = size * SHEET_ROWS.length;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    SHEET_ROWS.forEach((key, row) => {
      const frames = anims[key]?.length ? anims[key] : anims.idle;
      for (let f = 0; f < SHEET_FRAMES; f++) {
        const grid = frames[f % frames.length];
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const c = grid?.[y]?.[x];
            if (c) {
              ctx.fillStyle = c;
              ctx.fillRect(f * size + x, row * size + y, 1, 1);
            }
          }
        }
      }
    });
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

/** The same 16×16 pixel-art tiles the editor uses, as SVG data URLs keyed by tile type. */
function buildTileArt(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of PIXEL_TILE_CATALOG) {
    try {
      const svg = renderToStaticMarkup(createElement(PixelTileSvg, { type: t.type, className: '' }))
        .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" ')
        .replace(' class=""', '');
      out[t.type] = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    } catch {
      /* fall back to flat colour */
    }
  }
  return out;
}

function renderCompactSpriteDataUrl(character: GameCharacter): string {
  if (character.avatarMode === 'custom' && character.customImageDataUrl) {
    return character.customImageDataUrl;
  }
  try {
    const anims = ensureCharacterAnimations(character);
    const grid = anims.idle[0];
    if (!grid || grid.length === 0 || typeof document === 'undefined') return '';
    const size = grid.length;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const c = grid[y]?.[x];
        if (c) {
          ctx.fillStyle = c;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

/** Pre-bakes the procedural ground of a 3D scene into a PNG so the exported game shows the same terrain. */
function bakeFloorDataUrl(s: GameScene): string | undefined {
  if (s.mapDimension !== '3d' || typeof document === 'undefined') return undefined;
  try {
    const theme = MAP3D_THEMES.find((t) => t.id === (s.map3dTheme || 'town')) || MAP3D_THEMES[0];
    const elevations = s.tiles.map((tl, i) =>
      typeof s.tileElevations?.[i] === 'number' ? s.tileElevations[i] : tl === 'wall' ? 2 : 0,
    );
    const canvas = document.createElement('canvas');
    paintFloor(canvas, { w: s.gridWidth, h: s.gridHeight, tiles: s.tiles, elevations, theme, showGrid: false });
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

export function buildStandaloneGameHtml(project: GameProject, uiT?: TranslationStrings): string {
  const langT =
    (project.gameLanguage && TRANSLATIONS[project.gameLanguage]) || uiT || TRANSLATIONS.en;

  // Without an explicit game language the game uses the editor's UI language; keep every label set consistent with it.
  const gameLang: LanguageCode =
    project.gameLanguage ||
    (Object.keys(TRANSLATIONS) as (keyof typeof TRANSLATIONS)[]).find((k) => TRANSLATIONS[k] === langT) ||
    'en';
  const logicOn = projectRules(project).enabled;
  const gTrans = project.gameTranslations || {};
  const tr = (key: string, fallback: string): string => {
    const val = gTrans[key]?.[gameLang];
    return val && val.trim() ? val : fallback;
  };

  const translatedTitle = tr('game.title', project.title);

  // Strip unused music tracks & unused custom tiles to keep Steam build size minimal and RAM < 2GB friendly
  const usedTrackIds = new Set<string>();
  if (project.titleMusicTrackId) usedTrackIds.add(project.titleMusicTrackId);
  for (const s of project.scenes) {
    if (s.musicTrackId) usedTrackIds.add(s.musicTrackId);
  }
  for (const c of project.cutscenes) {
    if (c.musicTrackId) usedTrackIds.add(c.musicTrackId);
  }

  /** Maps are exported for RPGs and for any game with playable plot steps. */
  const mapsOn = project.genre === 'topdown-rpg' || project.plotNodes.some((n) => n.type === 'gameplay');
  const usedCustomTileIds = new Set<string>();
  if (mapsOn) {
    for (const s of project.scenes) {
      for (const tile of s.tiles || []) usedCustomTileIds.add(tile);
      for (const fg of s.foregroundTiles || []) {
        if (fg) usedCustomTileIds.add(fg);
      }
    }
  }

  // Compact export payload: pre-render sprites into tiny PNG dataUrls and apply active gameTranslations
  const optimizedProject = {
    version: project.version,
    id: project.id,
    title: translatedTitle,
    subtitle: tr('game.subtitle', project.subtitle),
    author: project.author,
    genre: project.genre,
    startingSceneId: project.startingSceneId,
    startNodeId: project.startNodeId && project.plotNodes.some((n) => n.id === project.startNodeId) ? project.startNodeId : undefined,
    titleBgSceneId: project.titleBgSceneId,
    titleMusicTrackId: project.titleMusicTrackId,
    dialogueBoxColor: project.dialogueBoxColor,
    fontStyle: project.fontStyle,
    autoSaveEnabled: project.autoSaveEnabled ?? true,
    uiSettings: project.uiSettings,
    variables: project.variables,
    allVars: listUnifiedVariables(project),
    gameRules: logicOn ? projectRules(project) : undefined,
    logicItems: logicOn ? logicItemList({ items: (project.items || []).map((it) => ({ ...it, name: tr(`item.${it.id}`, it.name) })) }) : undefined,
    logicLang: gameLang,
    items: (project.items || []).map((it) => ({
      ...it,
      name: tr(`item.${it.id}`, it.name),
    })),
    customModels: (() => {
      const used = new Set<string>();
      project.scenes.forEach((sc) => (sc.objects3d || []).forEach((o) => o.customModelId && used.add(o.customModelId)));
      return (project.customModels || []).filter((m) => used.has(m.id)).map(({ thumb: _t, ...m }) => m);
    })(),
    customTiles:
      mapsOn
        ? (project.customTiles || []).filter((ct) => usedCustomTileIds.has(ct.id))
        : [],
    musicTracks: (project.musicTracks || []).filter((mt) => usedTrackIds.has(mt.id)),
    cutscenes: project.cutscenes.map((c) => ({
      ...c,
      title: tr(`cutscene.${c.id}`, c.title),
      frames: c.frames.map((fr) => ({
        ...fr,
        caption: tr(`cutframe.${fr.id}`, fr.caption),
      })),
    })),
    plotNodes: project.plotNodes.map((n) => ({
      ...n,
      text: tr(`node.${n.id}`, n.text),
      gameplay: n.gameplay ? { ...n.gameplay, defaultHint: defaultGoalHint(n.gameplay, project, (ru: string, en: string) => pickLang(gameLang, ru, en)) } : undefined,
      endingTitle: n.endingTitle ? tr(`ending.${n.id}`, n.endingTitle) : undefined,
      displayName: n.displayName ? tr(`dname.${n.id}`, n.displayName) : undefined,
      wordGame: n.wordGame ? { ...n.wordGame, words: n.wordGame.words.map((w) => ({ ...w, text: tr(`mgword.${w.id}`, w.text) })) } : undefined,
      choices: n.choices?.map((ch) => ({
        ...ch,
        text: tr(`choice.${ch.id}`, ch.text),
      })),
    })),
    characters: project.characters.map((c) => ({
      id: c.id,
      name: tr(`char.${c.id}`, c.name),
      role: c.role,
      themeColor: c.themeColor,
      voicePitch: c.voicePitch,
      isPlayer: c.isPlayer,
      battleUrl: logicOn ? c.faceImageDataUrl || c.battlerImageDataUrl || (c.avatar ? chibiBattler(c.avatar) : undefined) : undefined,
      spriteUrl: renderCompactSpriteDataUrl(c),
      sheetUrl: renderSpriteSheetDataUrl(c),
      ...(project.scenes.some((s) => s.mapDimension === '3d')
        ? (() => {
            try {
              const m = characterSheet(c);
              const url = typeof m.sheet === 'string' ? m.sheet : m.sheet.toDataURL('image/png');
              return { mapSheet: { url, rows: m.rows, cols: m.cols } };
            } catch {
              return {};
            }
          })()
        : {}),
      layers: c.spritePoses?.length ? { poses: c.spritePoses, faces: c.spriteFaces || [] } : undefined,
      portraits: c.spritePoses?.length ? {} : (() => {
        try {
          const custom = c.faceImageDataUrl || (c.avatarMode === 'custom' ? c.customImageDataUrl : undefined);
          const exprs: CharacterExpression[] = custom ? ['neutral'] : ['neutral', 'happy', 'sad', 'angry', 'surprised'];
          return Object.fromEntries(exprs.map((e) => [e, vnPortraitHtml(c, e)]));
        } catch {
          return {};
        }
      })(),
      faceUrl: c.faceImageDataUrl || renderCompactSpriteDataUrl(c),
    })),
    scenes: project.scenes.map((s) => ({
      id: s.id,
      name: tr(`scene.${s.id}`, s.name),
      visualMode: s.visualMode,
      atmosphere: s.atmosphere,
      paintedDataUrl: s.paintedDataUrl,
      customImageDataUrl: s.customImageDataUrl,
      musicTrackId: s.musicTrackId,
      entryNodeId: s.entryNodeId,
      lightingTint: s.lightingTint,
      lightingOpacity: s.lightingOpacity,
      placedProps: s.placedProps,
      placedCharacters: s.placedCharacters,
      dialogueBoxColorOverride: s.dialogueBoxColorOverride,
      dialogueBorderColorOverride: s.dialogueBorderColorOverride,
      dialogueTextColorOverride: s.dialogueTextColorOverride,
      dialoguePositionOverride: s.dialoguePositionOverride,
      ...(mapsOn
        ? {
            gridWidth: s.gridWidth,
            gridHeight: s.gridHeight,
            tiles: s.tiles,
            foregroundTiles: s.foregroundTiles,
            collisions: s.collisions,
            triggers: s.triggers,
            playerSpawn: s.playerSpawn,
            npcs: s.npcs,
            mapDimension: s.mapDimension,
            map3dTheme: s.map3dTheme,
            map3dDof: s.map3dDof,
            map3dWeather: s.map3dWeather,
            tileElevations: s.tileElevations,
            objects3d: s.objects3d,
            floorUrl: undefined as string | undefined,
            // The game uses the same WebGL engine as the editor; the baked floor is the no-WebGL fallback.
            ...(s.mapDimension === '3d' ? { floorUrl: bakeFloorDataUrl(s) } : {}),
          }
        : {
            gridWidth: 1,
            gridHeight: 1,
            tiles: [],
            npcs: [],
            triggers: [],
            playerSpawn: { x: 0, y: 0 },
          }),
    })),
  };

  const safeJson = JSON.stringify({ ...optimizedProject, madeWith: madeWithSplash(project.madeWithSplash) }).replace(/</g, '\\u003c');
  const safeTitle = translatedTitle.replace(/[<>]/g, '');
  const labels = {
    start: langT.btnNewGame || langT.playtestTitleScreen,
    restart: langT.btnRestart,
    cont: langT.btnContinue,
    playAgain: langT.playAgain,
    ending: langT.endingReached,
    cutscene: langT.cutsceneBadge,
    musicOn: langT.musicOn,
    musicOff: langT.musicMuted,
    narrator: langT.narratorName,
    pause: langT.pauseMenuTitle,
    settings: langT.gameSettingsBtn,
    about: langT.gameAboutBtn,
    volume: langT.uiVolumeLabel,
    chestFound: langT.chestFoundMsg,
  };
  const XL: Record<string, Record<string, string>> = {
    ru: { fullscreen: 'Полный экран', on: 'вкл', off: 'выкл', mainMenu: 'Главное меню', quit: 'Выйти из игры', confirmMenu: 'Выйти в главное меню? Несохранённый прогресс будет потерян.' },
    en: { fullscreen: 'Fullscreen', on: 'on', off: 'off', mainMenu: 'Main menu', quit: 'Quit game', confirmMenu: 'Return to the main menu? Unsaved progress will be lost.' },
    zh: { fullscreen: '全屏', on: '开', off: '关', mainMenu: '主菜单', quit: '退出游戏', confirmMenu: '返回主菜单？未保存的进度将丢失。' },
    ja: { fullscreen: 'フルスクリーン', on: 'オン', off: 'オフ', mainMenu: 'メインメニュー', quit: 'ゲーム終了', confirmMenu: 'メインメニューに戻りますか？保存していない進行状況は失われます。' },
    ko: { fullscreen: '전체 화면', on: '켜기', off: '끄기', mainMenu: '메인 메뉴', quit: '게임 종료', confirmMenu: '메인 메뉴로 돌아갈까요? 저장하지 않은 진행 상황은 사라집니다.' },
  };
  Object.assign(labels, XL[gameLang] || XL.en);
  const safeLabelsJson = JSON.stringify(labels).replace(/</g, '\\u003c');

  // Runtime language switching: every shipped language gets a text-only pack (no images duplicated).
  const gameLangs = gameLanguagesFor(project, gameLang);
  const labelsFor = (lang: LanguageCode) => {
    const T = lang === gameLang ? langT : TRANSLATIONS[lang] || TRANSLATIONS.en;
    return {
      ...labels,
      start: T.btnNewGame || T.playtestTitleScreen, restart: T.btnRestart, cont: T.btnContinue, playAgain: T.playAgain,
      ending: T.endingReached, cutscene: T.cutsceneBadge, musicOn: T.musicOn, musicOff: T.musicMuted, narrator: T.narratorName,
      pause: T.pauseMenuTitle, settings: T.gameSettingsBtn, about: T.gameAboutBtn, volume: T.uiVolumeLabel, chestFound: T.chestFoundMsg,
      ...(XL[lang] || XL.en),
    };
  };
  const textPack = (lang: LanguageCode) => {
    const t = (key: string, fallback: string): string => {
      const val = gTrans[key]?.[lang];
      return val && val.trim() ? val : fallback;
    };
    return {
      title: t('game.title', project.title),
      subtitle: t('game.subtitle', project.subtitle),
      items: (project.items || []).map((it) => t(`item.${it.id}`, it.name)),
      logicItems: logicOn ? logicItemList({ items: (project.items || []).map((it) => ({ ...it, name: t(`item.${it.id}`, it.name) })), gameLanguage: lang }).map((x) => x.name) : [],
      cut: project.cutscenes.map((c) => [t(`cutscene.${c.id}`, c.title), c.frames.map((fr) => t(`cutframe.${fr.id}`, fr.caption))]),
      nodes: project.plotNodes.map((n) => [
        t(`node.${n.id}`, n.text),
        n.endingTitle ? t(`ending.${n.id}`, n.endingTitle) : null,
        n.gameplay ? defaultGoalHint(n.gameplay, project, (ru: string, en: string) => pickLang(lang, ru, en)) : null,
        (n.choices || []).map((ch) => t(`choice.${ch.id}`, ch.text)),
        n.displayName ? t(`dname.${n.id}`, n.displayName) : null,
        n.wordGame ? n.wordGame.words.map((w) => t(`mgword.${w.id}`, w.text)) : null,
      ]),
      chars: project.characters.map((c) => t(`char.${c.id}`, c.name)),
      scenes: project.scenes.map((s) => t(`scene.${s.id}`, s.name)),
      L: labelsFor(lang),
      GL: VN_GAME_LABELS[lang] || VN_GAME_LABELS.en,
    };
  };
  const langPacks = Object.fromEntries(gameLangs.map((c) => [c, textPack(c as LanguageCode)]));

  return `<!doctype html>
<html lang="${gameLang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:;" />
  <title>${safeTitle}</title>
  <style>${webFontCss(usedFontKeys(project.uiSettings as Record<string, unknown> | undefined))}</style>
  <style>
    * { box-sizing: border-box; }
    button, input, select, textarea { font-family: inherit; }
    body {
      margin: 0; font-family: ${project.fontStyle === 'serif' ? 'Georgia, serif' : project.fontStyle === 'mono' ? 'monospace' : 'system-ui, -apple-system, sans-serif'};
      background: #000; color: #f8fafc;
      height: 100vh; height: 100dvh; overflow: hidden; display: flex; align-items: center; justify-content: center;
      user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
      touch-action: manipulation; overscroll-behavior: none;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    }
    .game-shell {
      position: relative; width: min(100vw, calc(100vh * 16 / 9)); overflow: hidden; background: #000;
      width: min(calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right)), calc((100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom)) * 16 / 9));
      contain: layout paint;
    }
    /* ── phones & tablets ── */
    #touch-pad { position: absolute; bottom: 4%; z-index: 60; width: min(30%, 34vh); aspect-ratio: 1; display: none; touch-action: none; opacity: .82; }
    #touch-pad.on { display: block; }
    #touch-pad.right { right: 3%; } #touch-pad.left { left: 3%; }
    #touch-pad button { position: absolute; width: 36%; height: 36%; padding: 0; border-radius: 22%; background: rgba(15,23,42,.45); border: 2px solid rgba(255,255,255,.35); color: #fff; font-size: min(4.5vh, 22px); display: flex; align-items: center; justify-content: center; touch-action: none; }
    #touch-pad button.held { background: rgba(0,153,219,.75); }
    #touch-pad [data-pad=up] { left: 32%; top: 0; } #touch-pad [data-pad=down] { left: 32%; bottom: 0; }
    #touch-pad [data-pad=left] { left: 0; top: 32%; } #touch-pad [data-pad=right] { right: 0; top: 32%; }
    #rotate { position: fixed; inset: 0; z-index: 9999; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 22px; padding: 32px; text-align: center; background: #05070d; color: #f8fafc; }
    #rotate .ico { font-size: 64px; animation: rot-hint 2.2s ease-in-out infinite; }
    @keyframes rot-hint { 0%, 30% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }
    #rotate h2 { margin: 0; font-size: 22px; }
    #rotate button { font-size: 17px; padding: 14px 26px; border-radius: 14px; }
    #rotate button.alt { font-size: 14px; padding: 10px 18px; }
    @media (orientation: portrait) { html.touch.orient-land:not(.rot-skip) #rotate { display: flex; } }
    html.touch .vnk-qm { gap: 1.2cqh; font-size: 2.6cqh; bottom: .4cqh; }
    html.touch .vnk-qm span { opacity: .85; padding: 1.2cqh 1cqh; }
    html.touch .vnk-cb, html.touch .vnk-mb { min-height: 44px; }
    .hud {
      position: absolute; top: 0; left: 0; right: 0; z-index: 45; pointer-events: none;
      display: flex; justify-content: space-between; align-items: flex-start;
      padding: 10px 14px 22px; background: linear-gradient(180deg, rgba(0,0,0,0.55), rgba(0,0,0,0));
      font-size: 13px; gap: 10px; flex-wrap: wrap;
    }
    .hud > * { pointer-events: auto; }
    .gp-focus { outline: 3px solid #fde047 !important; outline-offset: 3px; box-shadow: 0 0 0 6px rgba(253,224,71,0.25) !important; }
    .pause-card button { width: 100%; }
    ${GS_CSS}
    .cut-skip { pointer-events: auto; margin-left: 12px; padding: 3px 10px; font-size: 11px; background: rgba(255,255,255,0.14); color: #fde68a; border-radius: 99px; }
    .stage {
      position: relative; aspect-ratio: 16/9; width: 100%; overflow: hidden;
      display: flex; flex-direction: column; justify-content: flex-end;
    }
    .backdrop {
      position: absolute; inset: 0; background-size: cover; background-position: center;
      transition: transform 2.5s ease-out;
    }
    .title-screen {
      position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column;
      align-items: center; justify-content: center; text-align: center;
      background: rgba(2,6,23,0.62); backdrop-filter: blur(5px); padding: 24px; gap: 14px;
    }
    .grid-wrap {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; gap: 0; z-index: 2;
      padding: 6px; border-radius: 10px; background: #0b0f1a;
      box-shadow: 0 0 0 2px rgba(255,255,255,0.08), 0 24px 60px rgba(0,0,0,0.6);
    }
    .tile {
      display: flex; align-items: flex-end; justify-content: center; position: relative;
      background-size: 100% 100%; image-rendering: pixelated;
    }
    .tile-fg { position: absolute; inset: 0; background-size: 100% 100%; image-rendering: pixelated; pointer-events: none; z-index: 1; }
    .spr {
      background-size: 400% 400%; background-repeat: no-repeat; image-rendering: pixelated;
      animation: spr-cycle 0.9s steps(4) infinite;
    }
    .spr.walk { animation-duration: 0.44s; }
    .spr.still { animation: none; background-position-x: 0%; }
    @keyframes spr-cycle { from { background-position-x: 0%; } to { background-position-x: 133.333%; } }
    .actor-shadow { position: absolute; left: 50%; bottom: 4%; width: 64%; height: 18%; transform: translateX(-50%); border-radius: 50%; background: radial-gradient(closest-side, rgba(8,6,18,0.55), rgba(8,6,18,0)); pointer-events: none; }
    .sprite-img {
      image-rendering: pixelated; width: 82%; height: 82%; object-fit: contain;
    }
    .portrait-wrap {
      position: relative; z-index: 4; display: flex; padding: 0 36px; margin-bottom: -10px; pointer-events: none;
    }
    .portrait-img {
      image-rendering: pixelated; width: 120px; height: 120px; object-fit: contain;
      filter: drop-shadow(0 10px 24px rgba(0,0,0,0.65));
    }
    .dialogue-box {
      position: relative; z-index: 6; margin: 16px; padding: 16px 20px;
      border-radius: ${project.uiSettings?.dialogueRadius ?? 16}px;
      opacity: ${project.uiSettings?.dialogueOpacity ?? 0.94};
      background: ${project.dialogueBoxColor || '#090d18'};
      border: 1px solid rgba(255,255,255,0.16); backdrop-filter: blur(8px);
    }
    .letterbox-top, .letterbox-bot {
      position: absolute; left: 0; right: 0; background: #000; z-index: 8;
      display: flex; align-items: center; justify-content: space-between; padding: 0 18px;
      font-size: 11px; color: #fcd34d; letter-spacing: 0.12em;
    }
    .letterbox-top { top: 0; height: 28px; }
    .letterbox-bot { bottom: 0; height: 22px; }
    .speaker { font-weight: 700; font-size: 15px; margin-bottom: 6px; }
    .text { font-size: 15px; line-height: 1.5; color: #e2e8f0; min-height: 42px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    button {
      border: 0; border-radius: 10px; padding: 9px 15px; font-weight: 600; font-size: 13px;
      cursor: pointer; background: #0099db; color: white;
    }
    button.alt { background: rgba(255,255,255,0.12); color: #f8fafc; }
    button:hover { filter: brightness(1.1); }
    .pill { padding: 3px 9px; border-radius: 999px; background: rgba(255,255,255,0.1); font-size: 12px; }
    .pause-overlay {
      position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
      background: rgba(2,6,23,0.8); backdrop-filter: blur(6px);
    }
    .pause-card {
      width: 260px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.14);
      background: #121722; padding: 20px; text-align: center; display: flex; flex-direction: column; gap: 10px;
    }
    .lighting-layer { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
    .toast-pill {
      position: absolute; top: 14px; left: 50%; transform: translateX(-50%); z-index: 25;
      background: rgba(15,23,42,0.95); border: 1px solid rgba(254,174,52,0.6); color: #fee761;
      padding: 6px 14px; border-radius: 12px; font-size: 12px; font-weight: 700; pointer-events: none;
    }
  </style>
</head>
<body>
  <div class="game-shell">
    <div class="hud" id="hud">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <strong id="hud-title"></strong> <span id="hud-scene" class="pill"></span>
        <div id="hud-items" style="display:flex;gap:4px;flex-wrap:wrap;"></div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div id="hud-vars" style="display:flex;gap:6px;flex-wrap:wrap;"></div>
        <button class="alt" id="pause-btn" data-action="toggle-pause" title="Esc">☰</button>
      </div>
    </div>
    <div style="position:relative"><div id="stage" class="stage"></div><div id="logic-host" style="position:absolute;inset:0;pointer-events:none;z-index:50"></div>
      <div id="touch-pad" data-touch-pad class="${project.uiSettings?.touchPadSide === 'left' ? 'left' : 'right'}" aria-hidden="true"><button data-pad="up">▲</button><button data-pad="left">◀</button><button data-pad="right">▶</button><button data-pad="down">▼</button></div>
    </div>
  </div>
  <div id="rotate" data-rotate><div class="ico">📱</div><h2 id="rotate-title"></h2><button data-act="rotate-fs" id="rotate-fs"></button><button class="alt" data-act="rotate-dismiss" id="rotate-skip"></button></div>
  ${project.scenes.some((s) => s.mapDimension === '3d') ? `<script>${ENGINE3D_SRC.replace(/<\/script/gi, '<\\/script')}</script>` : ''}
  ${logicOn ? `<script>${LOGIC_SRC.replace(/<\/script/gi, '<\\/script')}</script>` : ''}
  <script>
    const PROJECT = ${safeJson};
    // "Made with IndieForge Studio": 2 s at start (free editor licence, or the author's choice); a click skips it.
    if (PROJECT.madeWith) (function () {
      const d = document.createElement('div');
      d.id = 'made-with';
      d.setAttribute('style', 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#0b0f17;color:#e2e8f0;font:600 15px system-ui,sans-serif;transition:opacity .5s;cursor:pointer');
      d.innerHTML = '<div style="font-size:12px;letter-spacing:.2em;color:#64748b;text-transform:uppercase">Made with</div><div style="font-size:26px;font-weight:800;color:#2ce8f5">IndieForge Studio</div>';
      const done = () => { d.style.opacity = '0'; setTimeout(() => d.remove(), 500); };
      d.addEventListener('click', done);
      document.body.appendChild(d);
      setTimeout(done, 2000);
    })();
    // Phones / tablets: a coarse primary pointer, or touch without a hovering mouse (touch laptops keep the PC layout).
    const IS_TOUCH = !!window.matchMedia && (matchMedia('(pointer: coarse)').matches || (('ontouchstart' in window || navigator.maxTouchPoints > 0) && !matchMedia('(hover: hover)').matches));
    const ORIENT_LAND = (PROJECT.uiSettings || {}).mobileOrientation !== 'any';
    let L = ${safeLabelsJson};
    const TILE_ART = ${JSON.stringify(buildTileArt())};
    (function injectArtCss() {
      let css = '';
      Object.keys(TILE_ART).forEach(k => { css += '.t-' + k + '{background-image:url(' + TILE_ART[k] + ')}'; });
      PROJECT.characters.forEach((c, i) => { if (c.sheetUrl) css += '.spr-' + i + '{background-image:url(' + c.sheetUrl + ')}'; });
      const st = document.createElement('style');
      st.textContent = css;
      document.head.appendChild(st);
    })();
    /** Animated character sprite. row: 0 idle, 1 walk down, 2 walk up, 3 walk side. */
    function spriteHtml(ch, size, row, flip, mode, attrs, extraStyle) {
      const i = ch ? PROJECT.characters.indexOf(ch) : -1;
      const dims = 'width:' + size + ';height:' + size + ';';
      if (ch && ch.sheetUrl) {
        return '<div ' + (attrs || '') + ' class="spr spr-' + i + (mode ? ' ' + mode : '') + '" style="' + dims
          + 'background-position-y:' + (row * 100 / 3).toFixed(3) + '%;' + (flip ? 'transform:scaleX(-1);' : '') + (extraStyle || '') + '"></div>';
      }
      if (ch && ch.spriteUrl) {
        return '<img ' + (attrs || '') + ' src="' + ch.spriteUrl + '" style="' + dims + 'image-rendering:pixelated;object-fit:contain;' + (flip ? 'transform:scaleX(-1);' : '') + (extraStyle || '') + '" />';
      }
      return '';
    }
    /** Hero sprite state: walking animation while moving, then a still pose facing the last direction. */
    function heroPose() {
      const f = state.face || { row: 0, flip: false };
      const moving = Date.now() < (state.walkUntil || 0);
      if (moving) return { row: f.row, flip: f.flip, mode: 'walk' };
      if (f.row === 0 || f.row === 1) return { row: 0, flip: false, mode: '' };
      return { row: f.row, flip: f.flip, mode: 'still' };
    }
    let settleTimer = 0;
    function settleHero() {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (M3D && M3D.el.isConnected && M3D.last) mount3d(M3D.last[0], M3D.last[1]);
        const el = document.querySelector('[data-hero] .spr, .spr[data-hero]');
        if (!el) return;
        const p = heroPose();
        el.classList.remove('walk', 'still');
        if (p.mode) el.classList.add(p.mode);
        el.style.backgroundPositionY = (p.row * 100 / 3).toFixed(3) + '%';
        el.style.transform = p.flip ? 'scaleX(-1)' : '';
      }, Math.max(0, (state.walkUntil || 0) - Date.now()) + 10);
    }
    window.addEventListener('resize', () => { if (!state.onTitle) render(); });
    const TILE_COLORS = {
      grass: '#265c42', path: '#b86f50', stone: '#5a6988', wood: '#733e39',
      flower: '#3e8948', water: '#124e89', wall: '#262b44', portal: '#68386c',
      tree: '#193c3e', house: '#a22633', chest: '#be4a2f', campfire: '#3e2731'
    };
    const MOODS = {
      starlight: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63],
      village: [329.63, 392.0, 440.0, 523.25, 440.0, 392.0],
      mystery: [220.0, 261.63, 311.13, 293.66, 207.65, 246.94],
      adventure: [293.66, 349.23, 440.0, 587.33, 523.25, 440.0],
      piano: [261.63, 392.0, 440.0, 349.23, 329.63, 293.66],
      boss: [164.81, 196.0, 220.0, 233.08, 220.0, 196.0]
    };
    const PROP_SVGS = ${JSON.stringify(SCENE_PROP_SVG_MAP).replace(/</g, '\\u003c')};
    const M3D_SVGS = ${JSON.stringify(MAP3D_OBJECT_SVGS).replace(/</g, '\\u003c')};
    const M3D_THEMES = ${JSON.stringify(MAP3D_THEMES).replace(/</g, '\\u003c')};
    const M3D_META = ${JSON.stringify(Object.fromEntries(MAP3D_OBJECT_CATALOG.map((c) => [c.type, { solid: c.solid, fw: c.footprintW, fh: c.footprintH }]))).replace(/</g, '\\u003c')};
    const M3D_BOXES = ${JSON.stringify(Object.fromEntries(MAP3D_OBJECT_CATALOG.filter((c) => c.box3d).map((c) => [c.type, { fw: c.footprintW, fh: c.footprintH, box: c.box3d }]))).replace(/</g, '\\u003c')};
    const SAVE_KEY = 'indieforge_html_save_' + (PROJECT.id || 'game');
    const UI = Object.assign({ menuLayout: 'centered', hudVisible: true, pauseEnabled: true, showSpeakerTag: true }, PROJECT.uiSettings || {});
    let state = {};
    let LOGIC = null, logicScene = null;
    function makeLogic(saved) {
      const hostEl = document.getElementById('logic-host');
      if (hostEl) hostEl.innerHTML = '';
      logicScene = null;
      if (!window.IFLogic || !PROJECT.gameRules || !PROJECT.gameRules.enabled) { LOGIC = null; return; }
      LOGIC = new window.IFLogic.LogicRuntime(PROJECT.gameRules, {
        container: () => document.getElementById('logic-host'),
        items: () => PROJECT.logicItems || [],
        characters: () => PROJECT.characters.map(c => ({ id: c.id, name: c.name, color: c.themeColor, image: c.battleUrl, isPlayer: c.isPlayer })),
        getVar: id => state.vars[id],
        setVar: (id, op, v) => { applyVar(id, op, v); render(); },
        onItemOwned: (id, own) => { if (own) { if (!state.items.includes(id)) state.items.push(id); } else state.items = state.items.filter(x => x !== id); },
        toast: m => { showToast(m); render(); },
        gotoNode: id => advanceTo(id),
        teleport: id => { const sc = PROJECT.scenes.find(x => x.id === id); if (sc) { state.sceneId = sc.id; state.player = { ...sc.playerSpawn }; render(); } },
        respawn: () => { const sc = PROJECT.scenes.find(x => x.id === PROJECT.startingSceneId) || PROJECT.scenes[0]; state.sceneId = sc.id; state.player = { ...sc.playerSpawn }; render(); },
        gameOver: () => restartGame(),
        currentSceneId: () => state.sceneId,
        battleBackground: () => { const sc = PROJECT.scenes.find(x => x.id === state.sceneId); const a = sc && sc.atmosphere; return a ? 'linear-gradient(180deg,' + a.skyTop + ',' + a.skyBottom + ' 60%,' + a.groundColor + ')' : ''; },
        lang: PROJECT.logicLang,
        onEvent: (ev, ref) => { if (state.gp) gpEvent(ev, ref); },
      }, saved || null);
    }
    function logicEmit(ev, ref) { if (LOGIC) LOGIC.emit(ev, ref || ''); else if (state.gp) gpEvent(ev, ref || ''); }
    const interpolateText = ${interpolateText.toString()};
    const goalMet = ${goalMet.toString()};
    function GENRE() { return state.gp ? 'topdown-rpg' : PROJECT.genre; }
    function IX(text) { return interpolateText(text || '', { characters: PROJECT.characters, vars: state.vars || {}, varDefs: PROJECT.allVars || PROJECT.variables || [] }); }
    function NM(c) { return c ? ((state.vars && state.vars['__name_' + c.id]) || c.name) : ''; }
    const GPL_ALL = {
      ru: { obj: 'Задание', done: 'Задание выполнено', retry: 'Время вышло — попробуйте снова' },
      en: { obj: 'Objective', done: 'Objective complete', retry: 'Time is up — try again' },
      zh: { obj: '任务', done: '任务完成', retry: '时间到——再试一次' },
      ja: { obj: 'タスク', done: 'タスク完了', retry: '時間切れ — もう一度挑戦' },
      ko: { obj: '임무', done: '임무 완료', retry: '시간 초과 — 다시 시도하세요' },
    };
    let GP_L = GPL_ALL[PROJECT.logicLang] || GPL_ALL.en;
    let gpTimer = null;
    function startGameplay(node) {
      const g = node.gameplay;
      const sc = g && PROJECT.scenes.find(x => x.id === g.sceneId);
      if (!g || !sc || !sc.tiles) { advanceTo(node.nextNodeId); return; }
      state.sceneId = sc.id;
      state.player = { x: g.spawnX ?? sc.playerSpawn.x, y: g.spawnY ?? sc.playerSpawn.y };
      state.gp = { nodeId: node.id, goal: g, kills: 0, startedAt: Date.now(), done: false };
      state.cast = [];
      state.nodeId = null;
      clearInterval(gpTimer);
      if (g.timeLimitSec) gpTimer = setInterval(() => {
        const gp = state.gp;
        if (!gp) { clearInterval(gpTimer); return; }
        if (state.paused || state.nodeId) return;
        if (Date.now() - gp.startedAt >= g.timeLimitSec * 1000) finishGameplay(false); else renderGpHud();
      }, 250);
      render();
    }
    function finishGameplay(ok) {
      const gp = state.gp;
      if (!gp || gp.done) return;
      const node = PROJECT.plotNodes.find(n => n.id === gp.nodeId);
      if (ok || gp.goal.failNodeId) {
        gp.done = true;
        clearInterval(gpTimer);
        state.gp = null;
        if (ok) { showToast('✔ ' + GP_L.done); if (LOGIC) LOGIC.emit('trigger_fired', 'gameplay:' + gp.nodeId); }
        setTimeout(() => advanceTo(ok ? (node && node.nextNodeId) : gp.goal.failNodeId), 0);
      } else {
        const sc = PROJECT.scenes.find(x => x.id === gp.goal.sceneId);
        if (sc) { state.sceneId = sc.id; state.player = { x: gp.goal.spawnX ?? sc.playerSpawn.x, y: gp.goal.spawnY ?? sc.playerSpawn.y }; }
        gp.kills = 0; gp.startedAt = Date.now(); gp.talked = false;
        showToast('⏱ ' + GP_L.retry);
        render();
      }
    }
    function gpEvent(ev, ref) {
      const gp = state.gp;
      if (!gp || gp.done) return;
      if (ev === 'enemy_defeated') { gp.kills += 1; setTimeout(gpCheck, 0); }
      else if (ev === 'trigger_fired' && ref.indexOf('gameplay:') !== 0) { if (goalMet(gp.goal, { event: { kind: 'trigger', id: ref } })) setTimeout(() => finishGameplay(true), 0); }
      else if (ev === 'npc_talked') { if (goalMet(gp.goal, { event: { kind: 'talk', id: ref } })) gp.talked = true; }
    }
    function gpCheck() {
      const gp = state.gp;
      if (!gp || gp.done || state.nodeId || state.onTitle) return;
      if (gp.talked) { finishGameplay(true); return; }
      const o = gp.goal.objective;
      if (o === 'trigger' || o === 'talk' || o === 'explore') return;
      if (goalMet(gp.goal, { x: state.player.x, y: state.player.y, sceneId: state.sceneId, vars: state.vars, items: state.items, bag: LOGIC ? LOGIC.state.bag : {}, kills: gp.kills })) finishGameplay(true);
    }
    function gpHudHtml() {
      const gp = state.gp;
      if (!gp || state.nodeId || state.onTitle) return '';
      const g = gp.goal;
      const left = g.timeLimitSec ? Math.max(0, Math.ceil(g.timeLimitSec - (Date.now() - gp.startedAt) / 1000)) : null;
      const acc = UI.nameplateColor || '#2ce8f5';
      const font = UI.dialogueFont ? "font-family:'" + UI.dialogueFont + "',sans-serif;" : '';
      return '<div id="gp-hud" style="position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:35;display:flex;align-items:center;gap:12px;padding:8px 16px;'
        + 'background:' + (PROJECT.dialogueBoxColor || 'rgba(10,14,24,.88)') + ';border:2px solid ' + acc + ';border-radius:' + (UI.textboxDecor === 'pixel' ? '0' : '12px') + ';color:' + (UI.dialogueTextColor || '#e2e8f0') + ';' + font + 'box-shadow:0 10px 30px rgba(0,0,0,.5)">'
        + '<span style="font-size:10px;font-weight:900;letter-spacing:.2em;text-transform:uppercase;color:' + acc + '">' + esc(GP_L.obj) + '</span>'
        + '<span style="font-size:14px;font-weight:700">' + esc(IX(g.hint || g.defaultHint || '')) + (g.objective === 'defeat' ? ' ' + Math.min(gp.kills, g.count || 1) + '/' + (g.count || 1) : '') + '</span>'
        + (left !== null ? '<span id="gp-time" style="font-size:14px;font-weight:900;' + (left <= 10 ? 'color:#fb7185' : '') + '">⏱ ' + left + 's</span>' : '')
        + (g.objective === 'explore' ? '<button data-act="gp-done" style="border:0;border-radius:8px;padding:4px 12px;font-weight:900;cursor:pointer;background:' + acc + ';color:' + (UI.nameplateTextColor || '#fff') + '">' + esc(L.cont) + ' ▸</button>' : '')
        + '</div>';
    }
    function gpMark(sc, x, y) {
      const gp = state.gp;
      if (!gp || gp.goal.objective !== 'reach' || gp.goal.sceneId !== sc.id) return '';
      const r = gp.goal.radius || 0;
      if (Math.abs(x - (gp.goal.x ?? -99)) > r || Math.abs(y - (gp.goal.y ?? -99)) > r) return '';
      return '<div class="gp-target" style="position:absolute;inset:8%;z-index:1;pointer-events:none;border:2px dashed ' + (UI.nameplateColor || '#fde047') + ';border-radius:6px;background:rgba(253,224,71,.18);display:flex;align-items:center;justify-content:center;font-size:18px;animation:gpPulse 1.2s ease-in-out infinite">' + (x === gp.goal.x && y === gp.goal.y ? '⚑' : '') + '</div>';
    }
    (function () { const st = document.createElement('style'); st.textContent = '@keyframes gpPulse{0%,100%{opacity:.55}50%{opacity:1}}'; document.head.appendChild(st); })();
    function renderGpHud() {
      const old = document.getElementById('gp-hud');
      const html = gpHudHtml();
      if (old) old.outerHTML = html || '<span></span>';
    }
    function submitInput(raw) {
      const node = PROJECT.plotNodes.find(n => n.id === state.nodeId);
      if (!node || node.type !== 'input') return;
      const ch = node.inputCharacterId ? PROJECT.characters.find(c => c.id === node.inputCharacterId) : null;
      const value = String(raw || '').trim().slice(0, node.inputMaxLength || 200) || node.inputDefault || (ch ? NM(ch) : '');
      if (node.inputVarId) state.vars[node.inputVarId] = value;
      if (ch) state.vars['__name_' + ch.id] = value;
      state.backlog = (state.backlog || []).concat([{ name: '⌨', color: '#94a3b8', text: value, choice: true }]);
      logicEmit('dialogue_choice', node.id);
      advanceTo(node.nextNodeId);
    }
    const VN = (${createVnKit.toString()})();
    let GL = ${JSON.stringify(VN_GAME_LABELS[gameLang] || VN_GAME_LABELS.en).replace(/</g, '\\u003c')};
    // Safety net: a story step that leads nowhere (deleted / unset link) ends the game properly
    // instead of leaving the player on an empty background.
    const AUTO_END = '__auto_end';
    const CW_KEY = 'indieforge_cw_' + (PROJECT.id || 'game');
    // first-person player: never drawn on stage, no nameplate over the player's own choice menus
    const HIDDEN_CAST = UI.showPlayerSprite ? [] : (PROJECT.characters || []).filter(c => c.isPlayer || c.id === 'char_hero').map(c => c.id);
    function speakerLabel(node, sp) {
      if (node && node.displayName) return IX(node.displayName);
      if (node && node.type === 'choice' && sp && HIDDEN_CAST.indexOf(sp.id) >= 0) return '';
      return NM(sp);
    }
    function resolveBranch(node) {
      const rules = node.branches || [];
      if (node.branchMode === 'highest') {
        let best = null, bestV = -Infinity;
        rules.forEach(r => { const v = Number(state.vars[r.varId] ?? ''); if (r.varId && r.targetNodeId && Number.isFinite(v) && v > bestV) { bestV = v; best = r; } });
        return best ? best.targetNodeId : node.nextNodeId;
      }
      for (const r of rules) {
        if (!r.varId || !r.targetNodeId) continue;
        if (checkCond(r.varId, r.op || 'eq', r.compareVarId ? String(state.vars[r.compareVarId] ?? '') : (r.value ?? 'true'))) return r.targetNodeId;
      }
      return node.nextNodeId;
    }
    let branchDepth = 0;
    PROJECT.plotNodes.push({ id: AUTO_END, type: 'ending', title: GL.theEnd, endingTitle: GL.theEnd, text: '', choices: [] });
    function realEndings() { return PROJECT.plotNodes.filter(n => n.type === 'ending' && n.id !== AUTO_END); }
    (function () { const st = document.createElement('style'); st.textContent = VN.css(); document.head.appendChild(st); })();
    const ENDINGS_KEY = 'indieforge_endings_' + (PROJECT.id || 'game');
    const SLOTS_KEY = SAVE_KEY + '_slots';
    const SLOT_PAGES = 5;
    const PERSIST_KEY = SAVE_KEY + '_persist';
    const PVARS = (PROJECT.allVars || PROJECT.variables || []).filter(v => v.persistent).map(v => v.id);
    /** Persistent variables (kept across playthroughs) override fresh / loaded values. */
    function withPersist(vars) {
      if (!PVARS.length) return vars;
      const p = readJson(PERSIST_KEY, {});
      PVARS.forEach(id => { if (p[id] !== undefined) vars[id] = p[id]; });
      return vars;
    }
    function persistSync() {
      if (!PVARS.length || !state || !state.vars) return;
      const p = readJson(PERSIST_KEY, {});
      let ch = false;
      PVARS.forEach(id => { if (state.vars[id] !== undefined && p[id] !== state.vars[id]) { p[id] = state.vars[id]; ch = true; } });
      if (ch) { try { localStorage.setItem(PERSIST_KEY, JSON.stringify(p)); } catch {} syncDiskSoon(); }
    }
    /** Title-button condition: persistent variables, or __endings = number of endings found. */
    function menuCond(b) {
      if (!b.showIfVarId) return true;
      const p = readJson(PERSIST_KEY, {});
      const vals = Object.assign({}, p, { __endings: String(readJson(ENDINGS_KEY, []).filter(id => realEndings().some(n => n.id === id)).length) });
      if (vals[b.showIfVarId] === undefined) { const d = (PROJECT.allVars || []).find(v => v.id === b.showIfVarId); if (d) vals[b.showIfVarId] = d.initialValue; }
      const saved = state.vars; state.vars = vals;
      try { return checkCond(b.showIfVarId, b.showIfOp || 'eq', b.showIfValue ?? 'true'); } finally { state.vars = saved; }
    }
    // ── player settings (Settings screen); schema shared with the editor: utils/gameSettings.ts ──
    let GS_LANG = ${JSON.stringify(gameLang)};
    const GS_SCHEMA = ${JSON.stringify(gameSettingsSchemaFor(project, gameLangs)).replace(/</g, '\\u003c')};
    const BASE_LANG = GS_LANG;
    const LANG_PACKS = ${JSON.stringify(langPacks).replace(/</g, '\\u003c')};
    const LANGS = Object.keys(LANG_PACKS);
    /** Saved choice → the system / Steam language if the game has it → the author's base language. */
    function wantedLang() {
      if (GS.lang && LANGS.includes(GS.lang)) return GS.lang;
      const sys = String(navigator.language || '').slice(0, 2).toLowerCase();
      return LANGS.includes(sys) ? sys : BASE_LANG;
    }
    function applyLang(lang) {
      const p = LANG_PACKS[lang];
      if (!p) return;
      GS_LANG = lang;
      PROJECT.title = p.title; PROJECT.subtitle = p.subtitle;
      (PROJECT.items || []).forEach((it, i) => { it.name = p.items[i]; });
      (PROJECT.logicItems || []).forEach((it, i) => { if (p.logicItems[i] !== undefined) it.name = p.logicItems[i]; });
      (PROJECT.cutscenes || []).forEach((c, i) => { const q = p.cut[i]; if (!q) return; c.title = q[0]; c.frames.forEach((f, j) => { f.caption = q[1][j]; }); });
      PROJECT.plotNodes.forEach((n, i) => {
        const q = p.nodes[i];
        if (!q) return;
        n.text = q[0];
        if (q[1] !== null) n.endingTitle = q[1];
        if (n.gameplay && q[2] !== null) n.gameplay.defaultHint = q[2];
        (n.choices || []).forEach((ch, j) => { ch.text = q[3][j]; });
        if (q[4]) n.displayName = q[4];
        if (q[5] && n.wordGame) n.wordGame.words.forEach((w, j) => { if (q[5][j] !== undefined) w.text = q[5][j]; });
      });
      PROJECT.characters.forEach((c, i) => { c.name = p.chars[i]; });
      PROJECT.scenes.forEach((s, i) => { s.name = p.scenes[i]; });
      L = p.L; GL = p.GL;
      const autoEnd = PROJECT.plotNodes.find(n => n.id === AUTO_END);
      if (autoEnd) { autoEnd.title = GL.theEnd; autoEnd.endingTitle = GL.theEnd; }
      PROJECT.logicLang = lang;
      GP_L = GPL_ALL[lang] || GPL_ALL.en;
      document.documentElement.lang = lang;
      document.title = p.title;
      // the battle / inventory UI reads its language once: rebuild it (not in the middle of a battle)
      if (LOGIC && !LOGIC.busy) makeLogic(LOGIC.serialize());
    }
    const GS_TABS = ${JSON.stringify(GS_TABS).replace(/</g, '\\u003c')};
    const GS_W = ${JSON.stringify(GS_WORDS).replace(/</g, '\\u003c')};
    const GS_DEF = ${JSON.stringify(gameSettingsDefaults(project)).replace(/</g, '\\u003c')};
    const GS_KEY = SAVE_KEY + '_settings';
    const READ_KEY = SAVE_KEY + '_read';
    let GS = Object.assign({}, GS_DEF, readJson(GS_KEY, {}));
    const READ = new Set(readJson(READ_KEY, []));
    let cutTimer = null;
    function gl5(o) { return (o && (o[GS_LANG] || o.en)) || ''; }
    function gsVol(k) { return Math.max(0, Math.min(1, (Number(GS.master) / 100) * (Number(GS[k]) / 100))); }
    function setGS(k, v) {
      if (k) GS[k] = v;
      try { localStorage.setItem(GS_KEY, JSON.stringify(GS)); } catch {}
      syncDiskSoon();
      applyGS();
      render();
    }
    const gsPanel = ${gsPanelHtml.toString()};
    function settingsPanelHtml() {
      return gsPanel({ schema: GS_SCHEMA, tabs: GS_TABS, words: GS_W, lang: GS_LANG, tab: state.gsTab, values: Object.assign({}, GS, { fullscreen: isFs, lang: GS_LANG, __capture: state.gsCapture }) });
    }
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('.gs-bar') : null;
      if (!b) return;
      const d = GS_SCHEMA.find(x => x.key === b.getAttribute('data-k'));
      if (!d) return;
      const r = b.getBoundingClientRect();
      const raw = d.min + (e.clientX - r.left) / r.width * (d.max - d.min);
      setGS(d.key, Math.max(d.min, Math.min(d.max, Math.round(raw / d.step) * d.step)));
    });
    let vnTyper = null, vnTypedNode = null, vnAutoTimer = 0;
    function readJson(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } }
    function portraitOf(id, expr) {
      const c = PROJECT.characters.find(ch => ch.id === id);
      if (c && c.layers) return VN.layeredSprite(c.layers.poses, c.layers.faces, expr);
      if (!c || !c.portraits) return '';
      return c.portraits[expr && !/^L:/.test(expr) ? expr : 'neutral'] || c.portraits.neutral || '';
    }
    function vnAdvance() {
      if (state.overlay || state.paused || VN.fxBlocking()) return;
      if (vnTyper && !vnTyper.done) { vnTyper.finish(); return; }
      const node = PROJECT.plotNodes.find(n => n.id === state.nodeId);
      if (!node || node.type === 'choice' || node.type === 'ending' || node.type === 'cutscene' || node.type === 'input' || node.type === 'minigame') return;
      advanceTo(node.nextNodeId);
    }
    function scheduleAuto() {
      clearTimeout(vnAutoTimer);
      const node = PROJECT.plotNodes.find(n => n.id === state.nodeId);
      if (!node || state.overlay || state.paused || state.onTitle || !(state.auto || state.skip)) return;
      if (node.type === 'choice' || node.type === 'ending' || node.type === 'cutscene' || node.type === 'input' || node.type === 'minigame') {
        if (state.skip) { state.skip = false; render(); }
        return;
      }
      if (state.skip && state.unread && !GS.skipUnread) { state.skip = false; showToast(gl5(GS_W.skipStopped)); render(); return; }
      vnAutoTimer = setTimeout(() => { if (state.nodeId === node.id) advanceTo(node.nextNodeId); }, state.skip ? 110 : (1100 + (node.text || '').length * 32) * ({ long: 1.6, normal: 1, short: 0.55 }[GS.autoDelay] || 1));
    }
    function wireInput() {
      const inp = document.querySelector('#stage input[data-vnk-input]');
      if (!inp) return;
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submitInput(inp.value); } });
      let tries = 0;
      (function f() { if (!inp.isConnected || tries++ > 80) return; if (document.querySelector('#stage .vnk-dlg.done')) inp.focus(); else setTimeout(f, 60); })();
    }
    function startTyping(node) {
      if (vnTyper) vnTyper.cancel();
      const root = document.querySelector('#stage .vnk-dlg');
      if (!root) { vnTyper = null; return; }
      const already = vnTypedNode === node.id;
      vnTypedNode = node.id;
      const cps = (state.skip || already) ? 0 : ({ slow: 28, normal: 50, fast: 90, instant: 0 }[GS.textSpeed] ?? 50);
      vnTyper = VN.typewrite(root, cps, null, scheduleAuto);
    }
    function overlayHtml() {
      const ov = state.overlay;
      if (!ov) return '';
      if (ov === 'history') return VN.backlog({ title: GL.history, entries: state.backlog || [] });
      if (ov === 'save' || ov === 'load') {
        const all = readJson(SLOTS_KEY, []);
        return VN.slots({ mode: ov, title: ov === 'save' ? GL.save : GL.load, slotLabel: GL.slot, emptyLabel: GL.empty,
          page: state.slotPage || 0, pages: SLOT_PAGES,
          slots: [1, 2, 3, 4, 5, 6].map(i => (state.slotPage || 0) * 6 + i).map(n => {
            const sv = all[n - 1];
            if (!sv) return { n };
            const sc = PROJECT.scenes.find(x => x.id === sv.sceneId);
            return Object.assign({ n }, sv, { bg: sc ? sceneBg(sc) + 'background-size:cover;background-position:center;' : sv.bg, castHtml: (sv.cast || []).filter(c => HIDDEN_CAST.indexOf(c.id) < 0).slice(0, 3).map(c => portraitOf(c.id, c.expr)) });
          }) });
      }
      if (ov === 'endings') {
        const r = readJson(ENDINGS_KEY, []);
        return VN.endings({ title: GL.endings, endings: realEndings().map(n => ({ title: n.endingTitle || n.title, reached: r.indexOf(n.id) >= 0 })) });
      }
      return '';
    }
    // ── saves: one snapshot format for the autosave, the 6 slots and the quick save (F5 / F9) ──
    const QUICK_KEY = SAVE_KEY + '_quick';
    const DISK_T_KEY = SAVE_KEY + '_disk_t';
    function snapshot() {
      const node = PROJECT.plotNodes.find(x => x.id === state.nodeId);
      const sp = node && PROJECT.characters.find(c => c.id === node.characterId);
      const sc = PROJECT.scenes.find(x => x.id === state.sceneId);
      return {
        v: 2, t: Date.now(),
        sceneId: state.sceneId, nodeId: state.nodeId, cutFrame: state.cutFrame, fired: state.fired, items: state.items,
        player: state.player, vars: state.vars, cast: state.cast, backlog: (state.backlog || []).slice(-60),
        gp: state.gp ? { nodeId: state.gp.nodeId, kills: state.gp.kills || 0, talked: !!state.gp.talked, elapsed: Date.now() - state.gp.startedAt } : null,
        logic: LOGIC ? LOGIC.serialize() : undefined,
        label: sp ? NM(sp) : (sc ? sc.name : ''), info: VN.stripTags(IX((node && node.text) || '')).slice(0, 72), date: new Date().toLocaleString(),
        bg: sc && sc.atmosphere ? 'background:linear-gradient(180deg,' + sc.atmosphere.skyTop + ',' + sc.atmosphere.skyBottom + ' 70%,' + sc.atmosphere.groundColor + ')' : ''
      };
    }
    /** Puts a snapshot back. Survives game updates: removed scenes / steps / variables fall back safely. */
    function restoreSnapshot(s) {
      if (!s || typeof s !== 'object') return false;
      clearTimeout(cutTimer); clearTimeout(vnAutoTimer); clearInterval(gpTimer);
      Object.assign(state, { onTitle: false, paused: false, overlay: null, auto: false, skip: false, settingsOpen: false, confirm: null, gp: null, nodeId: null });
      const sc = PROJECT.scenes.find(x => x.id === s.sceneId) || PROJECT.scenes.find(x => x.id === PROJECT.startingSceneId) || PROJECT.scenes[0];
      state.sceneId = sc.id;
      const p = s.player;
      state.player = p && p.x >= 0 && p.y >= 0 && p.x < (sc.gridWidth || 1) && p.y < (sc.gridHeight || 1) ? p : { ...sc.playerSpawn };
      const vars = {};
      (PROJECT.allVars || PROJECT.variables || []).forEach(v => vars[v.id] = v.initialValue);
      state.vars = withPersist(Object.assign(vars, s.vars || {}));
      state.fired = s.fired || {};
      state.items = Array.isArray(s.items) ? s.items : [];
      state.cast = Array.isArray(s.cast) ? s.cast : [];
      state.backlog = Array.isArray(s.backlog) ? s.backlog : [];
      state.cutFrame = s.cutFrame || 0;
      makeLogic(s.logic || null);
      vnTypedNode = null;
      const gpNode = s.gp && PROJECT.plotNodes.find(n => n.id === s.gp.nodeId && n.type === 'gameplay' && n.gameplay);
      if (gpNode) {
        // resume a playable step where it was: goal, timer, kills and position
        const keep = state.player;
        startGameplay(gpNode);
        if (state.gp) {
          state.gp.kills = s.gp.kills || 0; state.gp.talked = !!s.gp.talked;
          state.gp.startedAt = Date.now() - (s.gp.elapsed || 0);
          if (state.sceneId === sc.id) state.player = keep;
        }
        render();
        return true;
      }
      if (s.nodeId) {
        const n = PROJECT.plotNodes.find(x => x.id === s.nodeId);
        if (n) {
          if (n.type === 'cutscene') { const cut = (PROJECT.cutscenes || []).find(c => c.id === n.cutsceneId); if (!cut || state.cutFrame >= cut.frames.length) state.cutFrame = 0; }
          state.nodeId = n.id;
          render();
          return true;
        }
        // the step was removed in a game update: keep the progress, continue from the nearest start point
        showToast(gl5(GS_W.saveMoved));
        const first = GENRE() !== 'topdown-rpg' ? gameStartNodeId(state.sceneId) : null;
        if (first) { advanceTo(first); return true; }
      }
      render();
      return true;
    }
    function hasSlots() { return readJson(SLOTS_KEY, []).some(Boolean); }
    function askConfirm(text, yes, onYes) { state.confirm = { text, yes, onYes }; render(); }
    function confirmHtml() {
      if (!state.confirm) return '';
      return '<div class="pause-overlay" style="z-index:40;"><div class="pause-card" data-confirm="1" style="width:340px;"><div style="font-size:13px;color:#e2e8f0;line-height:1.55;">' + esc(state.confirm.text) + '</div>'
        + '<button data-action="confirm-yes">' + esc(state.confirm.yes) + '</button><button class="alt" data-action="confirm-no">' + esc(gl5(GS_W.cancel)) + '</button></div></div>';
    }
    function saveSlot(n, sure) {
      const all = readJson(SLOTS_KEY, []);
      if (all[n - 1] && !sure) { askConfirm(gl5(GS_W.overwriteAsk).replace('{0}', n), gl5(GS_W.overwriteYes), () => saveSlot(n, true)); return; }
      all[n - 1] = snapshot();
      try { localStorage.setItem(SLOTS_KEY, JSON.stringify(all)); } catch {}
      syncDiskSoon();
      state.overlay = null;
      showToast(GL.saved);
      render();
    }
    function loadSlot(n, sure) {
      const sv = readJson(SLOTS_KEY, [])[n - 1];
      if (!sv) return;
      if (!state.onTitle && !sure) { askConfirm(gl5(GS_W.loadAsk), GL.load, () => loadSlot(n, true)); return; }
      restoreSnapshot(sv);
    }
    function quickSave() {
      if (state.onTitle || state.confirm || (LOGIC && LOGIC.busy)) return;
      try { localStorage.setItem(QUICK_KEY, JSON.stringify(snapshot())); } catch {}
      syncDiskSoon();
      showToast(gl5(GS_W.quickSaved));
      render();
    }
    function quickLoad() {
      if (LOGIC && LOGIC.busy) return;
      const s = readJson(QUICK_KEY, null);
      if (!s) { showToast(gl5(GS_W.noQuick)); render(); return; }
      restoreSnapshot(s);
      showToast(gl5(GS_W.quickLoaded));
      render();
    }
    function newGame() {
      if (hasSave()) askConfirm(gl5(GS_W.newGameAsk), gl5(GS_W.newGameYes), () => { state.confirm = null; startGame(); });
      else startGame();
    }
    function handleAct(act, el) {
      if (act === 'advance') vnAdvance();
      else if (act === 'next') advanceTo(el.getAttribute('data-target') || '');
      else if (act === 'choice') chooseOption(Number(el.getAttribute('data-idx')));
      else if (act === 'cw-ok') { state.cwOk = true; try { localStorage.setItem(CW_KEY, '1'); } catch {} render(); }
      else if (act === 'mg-word') mgPickWord(Number(el.getAttribute('data-idx')));
      else if (act === 'mg-start') { if (state.mg) { state.mg.started = true; render(); } }
      else if (act === 'input-ok') { const i = document.querySelector('#stage input[data-vnk-input]'); submitInput(i ? i.value : ''); }
      else if (act === 'gp-done') finishGameplay(true);
      else if (act === 'restart') restartGame();
      else if (act === 'new_game') newGame();
      else if (act === 'continue') continueGame();
      else if (act === 'settings' || act === 'qm-settings') { state.settingsOpen = true; render(); }
      else if (act === 'credits') { state.aboutText = el.getAttribute('data-text') || PROJECT.subtitle || ''; render(); }
      else if (act === 'load' || act === 'qm-load') { state.overlay = 'load'; render(); }
      else if (act === 'endings' || act === 'qm-endings') { state.overlay = 'endings'; render(); }
      else if (act === 'qm-save') { state.overlay = 'save'; render(); }
      else if (act === 'qm-history') {
        state.overlay = 'history'; render();
        const pb = document.querySelector('#stage [data-scroll-end]');
        if (pb) pb.scrollTop = pb.scrollHeight;
      }
      else if (act === 'qm-auto') { state.auto = !state.auto; state.skip = false; render(); }
      else if (act === 'qm-skip') { state.skip = !state.skip; state.auto = false; render(); }
      else if (act === 'close-ov') { state.overlay = null; render(); }
      else if (act === 'slot-page') { state.slotPage = Number(el.getAttribute('data-page')) || 0; render(); }
      else if (act === 'slot-save') saveSlot(Number(el.getAttribute('data-slot')));
      else if (act === 'slot-load') loadSlot(Number(el.getAttribute('data-slot')));
    }
    let audioCtx = null, synthTimer = null, customAudio = null, currentTrackId = null, muted = false, toastTimer = null;

    function getAudioCtx() {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    }
    const BUS = {};
    function bus(name) {
      const ctx = getAudioCtx();
      if (!ctx) return null;
      if (!BUS.master) { BUS.master = ctx.createGain(); BUS.master.connect(ctx.destination); }
      if (!BUS[name]) { BUS[name] = ctx.createGain(); BUS[name].connect(BUS.master); }
      applyBusGains();
      return BUS[name];
    }
    function applyBusGains() {
      if (BUS.master) BUS.master.gain.value = Number(GS.master) / 100;
      if (BUS.music) BUS.music.gain.value = Number(GS.music) / 100;
      if (BUS.sfx) BUS.sfx.gain.value = Number(GS.sfx) / 100;
    }
    let gsQuality = GS.quality;
    function applyGS() {
      if (wantedLang() !== GS_LANG) applyLang(wantedLang());
      const wasMuted = muted;
      muted = Number(GS.master) <= 0;
      applyBusGains();
      if (customAudio) customAudio.volume = 0.35 * gsVol('music');
      if (window.__vnVoice) window.__vnVoice.volume = gsVol('voice');
      if (muted && !wasMuted) stopAudio(); else if (!muted && wasMuted) syncMusic();
      let ov = document.getElementById('gs-bright');
      const br = Number(GS.brightness) || 100;
      if (br === 100) { if (ov) ov.remove(); }
      else {
        if (!ov) { ov = document.createElement('div'); ov.id = 'gs-bright'; ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000;'; document.body.appendChild(ov); }
        ov.style.backdropFilter = 'brightness(' + (br / 100) + ')';
      }
      if (gsQuality !== GS.quality) {
        gsQuality = GS.quality;
        if (M3D) { try { M3D.world.dispose(); } catch {} M3D.el.remove(); M3D = null; }
      }
    }
    window.addEventListener('blur', () => {
      if (!GS.muteUnfocused) return;
      try { if (audioCtx) audioCtx.suspend(); if (customAudio) customAudio.pause(); if (window.__vnVoice) window.__vnVoice.pause(); } catch {}
    });
    window.addEventListener('focus', () => {
      try { if (audioCtx) audioCtx.resume(); if (customAudio && !muted) customAudio.play().catch(() => {}); } catch {}
    });
    function playBlip(pitch) {
      if (muted || !gsVol('sfx')) return;
      try {
        const ctx = getAudioCtx();
        if (!ctx) return;
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320 * (pitch || 1), ctx.currentTime);
        g.gain.setValueAtTime(0.06, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.connect(g); g.connect(bus('sfx') || ctx.destination);
        osc.start(); osc.stop(ctx.currentTime + 0.09);
      } catch {}
    }
    function stopAudio() {
      if (synthTimer) { clearInterval(synthTimer); synthTimer = null; }
      if (customAudio) { customAudio.pause(); customAudio = null; }
      currentTrackId = null;
    }
    function playTrack(trackId) {
      if (muted || !trackId) { if (!trackId) stopAudio(); return; }
      if (currentTrackId === trackId) return;
      stopAudio();
      const track = (PROJECT.musicTracks || []).find(m => m.id === trackId);
      if (!track) return;
      currentTrackId = trackId;
      if (track.source === 'custom' && track.customAudioDataUrl) {
        customAudio = new Audio(track.customAudioDataUrl);
        customAudio.loop = true; customAudio.volume = 0.35 * gsVol('music');
        customAudio.play().catch(() => {});
        return;
      }
      const notes = MOODS[track.mood || 'starlight'] || MOODS.starlight;
      const stepMs = track.bpm ? Math.max(140, Math.min(800, Math.round(60000 / (track.bpm * 2)))) : 400;
      let idx = 0;
      const step = () => {
        if (muted) return;
        try {
          const ctx = getAudioCtx();
          if (!ctx) return;
          const osc = ctx.createOscillator(), g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(notes[idx++ % notes.length], ctx.currentTime);
          g.gain.setValueAtTime(0.06, ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (stepMs / 1000));
          osc.connect(g); g.connect(bus('music') || ctx.destination);
          osc.start(); osc.stop(ctx.currentTime + (stepMs / 1000) + 0.02);
        } catch {}
      };
      step();
      synthTimer = setInterval(step, stepMs);
    }
    function syncMusic() {
      const scene = PROJECT.scenes.find(s => s.id === state.sceneId) || PROJECT.scenes[0];
      if (state.onTitle) { playTrack(PROJECT.titleMusicTrackId || scene?.musicTrackId); return; }
      const node = state.nodeId ? PROJECT.plotNodes.find(n => n.id === state.nodeId) : null;
      if (node && node.type === 'cutscene') {
        const cut = (PROJECT.cutscenes || []).find(c => c.id === node.cutsceneId);
        if (cut?.musicTrackId) { playTrack(cut.musicTrackId); return; }
      }
      if (node?.stageEffect === 'silence') { playTrack(null); return; }
      if (node?.musicTrackId) { playTrack(node.musicTrackId); return; }
      playTrack(scene?.musicTrackId);
    }
    function esc(str) {
      return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function checkCond(varId, op, expectedVal) {
      if (!varId) return true;
      const actualRaw = String(state.vars[varId] ?? '');
      const expRaw = String(expectedVal ?? 'true');
      const na = Number(actualRaw), ne = Number(expRaw);
      const num = actualRaw.trim() !== '' && expRaw.trim() !== '' && !Number.isNaN(na) && !Number.isNaN(ne);
      switch (op || 'eq') {
        case 'neq': return num ? na !== ne : actualRaw !== expRaw;
        case 'gte': return num ? na >= ne : actualRaw >= expRaw;
        case 'lte': return num ? na <= ne : actualRaw <= expRaw;
        case 'gt': return num ? na > ne : actualRaw > expRaw;
        case 'lt': return num ? na < ne : actualRaw < expRaw;
        default: return num ? na === ne : actualRaw === expRaw;
      }
    }
    function applyVar(varId, op, val) {
      if (!varId) return;
      const vDef = (PROJECT.allVars || PROJECT.variables || []).find(v => v.id === varId);
      const curRaw = String(state.vars[varId] ?? vDef?.initialValue ?? '0');
      if (op === 'toggle' || (vDef && vDef.type === 'boolean' && op && op !== 'set')) {
        state.vars[varId] = curRaw === 'true' ? 'false' : 'true';
        return;
      }
      if (op === 'add' || op === 'sub' || op === 'mul') {
        const curNum = Number.isFinite(Number(curRaw)) ? Number(curRaw) : 0, d = Number(val || 0);
        let nextNum = op === 'add' ? curNum + (Number.isNaN(d) ? 0 : d)
          : op === 'sub' ? curNum - (Number.isNaN(d) ? 0 : d)
          : curNum * (Number.isNaN(d) ? 1 : d);
        if (vDef && vDef.maxValue && String(vDef.maxValue).trim() !== '' && !Number.isNaN(Number(vDef.maxValue))) {
          nextNum = Math.min(Number(vDef.maxValue), nextNum);
        }
        state.vars[varId] = String(Number.isInteger(nextNum) ? nextNum : Number(nextNum.toFixed(2)));
        return;
      }
      if (vDef && vDef.type === 'number') {
        let n = Number(val);
        n = Number.isNaN(n) ? 0 : n;
        if (vDef.maxValue && String(vDef.maxValue).trim() !== '' && !Number.isNaN(Number(vDef.maxValue))) {
          n = Math.min(Number(vDef.maxValue), n);
        }
        state.vars[varId] = String(n);
      } else if (vDef && vDef.type === 'boolean') {
        state.vars[varId] = val === 'false' ? 'false' : 'true';
      } else {
        state.vars[varId] = String(val ?? 'true');
      }
    }
    function isWalkableTile(tile) {
      return tile !== 'wall' && tile !== 'water' && tile !== 'tree' && tile !== 'house' && tile !== 'campfire';
    }
    let autoTimer = null, diskTimer = null;
    /** Called on every render: the actual write is debounced (no disk write per step on the map). */
    function saveProgress() {
      if (PROJECT.autoSaveEnabled === false || state.onTitle) return;
      clearTimeout(autoTimer);
      autoTimer = setTimeout(writeAutosave, 600);
    }
    function writeAutosave() {
      autoTimer = null;
      if (PROJECT.autoSaveEnabled === false || state.onTitle) return;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot())); } catch {}
      syncDiskSoon();
    }
    function diskEnvelope() {
      const t = Date.now();
      try { localStorage.setItem(DISK_T_KEY, String(t)); } catch {}
      return JSON.stringify({ envelope: true, v: 2, t, auto: readJson(SAVE_KEY, null), slots: readJson(SLOTS_KEY, []), quick: readJson(QUICK_KEY, null),
        settings: readJson(GS_KEY, null), endings: readJson(ENDINGS_KEY, []), read: readJson(READ_KEY, []), persist: readJson(PERSIST_KEY, null) });
    }
    function syncDiskSoon() {
      const rt = window.indieForgeRuntime;
      if (!rt || typeof rt.saveToDisk !== 'function') return;
      clearTimeout(diskTimer);
      diskTimer = setTimeout(() => { diskTimer = null; rt.saveToDisk(diskEnvelope()).catch(() => {}); }, 1500);
    }
    /** Write everything now (quit, window hidden, back to the menu). */
    function flushSaves() {
      if (autoTimer) { clearTimeout(autoTimer); writeAutosave(); }
      const rt = window.indieForgeRuntime;
      if (!rt || !diskTimer) return;
      clearTimeout(diskTimer); diskTimer = null;
      try { if (typeof rt.saveToDiskSync === 'function') rt.saveToDiskSync(diskEnvelope()); else rt.saveToDisk(diskEnvelope()).catch(() => {}); } catch {}
    }
    window.addEventListener('beforeunload', flushSaves);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });
    function hasSave() {
      if (PROJECT.autoSaveEnabled === false) return false;
      const s = readJson(SAVE_KEY, null);
      return !!(s && typeof s === 'object' && (s.sceneId || s.nodeId));
    }
    function continueGame() {
      const s = readJson(SAVE_KEY, null);
      if (!s || !restoreSnapshot(s)) startGame();
    }
    function showToast(msg) {
      state.toast = msg;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { state.toast = null; render(); }, 3000);
    }
    function restartGame() {
      const vars = {};
      (PROJECT.allVars || PROJECT.variables || []).forEach(v => vars[v.id] = v.initialValue);
      withPersist(vars);
      const startScene = PROJECT.scenes.find(s => s.id === PROJECT.startingSceneId) || PROJECT.scenes[0];
      state = {
        onTitle: true,
        paused: false,
        sceneId: startScene.id,
        nodeId: null,
        cutFrame: 0,
        fired: {},
        items: [],
        toast: null,
        player: { ...startScene.playerSpawn },
        vars,
        cast: [],
        backlog: [],
        overlay: null,
        auto: false,
        skip: false,
        gp: null
      };
      clearInterval(gpTimer);
      vnTypedNode = null;
      makeLogic(null);
      render();
    }
    ${GAME_START_JS}
    function startGame() {
      logicEmit('game_start');
      state.onTitle = false;
      state.paused = false;
      const first = gameStartNodeId(state.sceneId);
      if (first) advanceTo(first);
      else render();
    }
    function interactNpc(npcId) {
      if (state.onTitle || state.paused) return;
      const scene = PROJECT.scenes.find(s => s.id === state.sceneId);
      const npc = scene?.npcs?.find(n => n.id === npcId);
      if (!npc) return;
      if (!checkCond(npc.conditionVarId, npc.conditionOp, npc.conditionValue)) {
        if (npc.fallbackNodeId) advanceTo(npc.fallbackNodeId);
        return;
      }
      logicEmit('npc_talked', npc.characterId);
      advanceTo(npc.startNodeId);
    }
    function advanceTo(nodeId) {
      const node = nodeId ? PROJECT.plotNodes.find(n => n.id === nodeId) : null;
      if (!node) {
        // on a map the player simply keeps exploring; a story without a next step reaches "The End"
        if (GENRE() !== 'topdown-rpg' && !state.onTitle && state.nodeId !== AUTO_END) { advanceTo(AUTO_END); return; }
        state.nodeId = null; render(); return;
      }
      if (node.variableId) applyVar(node.variableId, node.variableOp, node.variableValue);
      (node.onEnterEffects || []).forEach(eff => applyVar(eff.varId, eff.op, eff.value));
      if (node.type === 'scene_change' && node.targetSceneId) {
        const sc = PROJECT.scenes.find(s => s.id === node.targetSceneId);
        if (sc) { state.sceneId = sc.id; state.player = { ...sc.playerSpawn }; }
      }
      if (node.type === 'gameplay') { startGameplay(node); return; }
      if (node.type === 'branch') {
        // invisible step: decide and move on (a loop of branches without any line in between is cut off)
        if (++branchDepth > 50) { branchDepth = 0; state.nodeId = null; render(); return; }
        advanceTo(resolveBranch(node)); return;
      }
      branchDepth = 0;
      if (node.type === 'start' && !String(node.text || '').trim() && node.nextNodeId) { advanceTo(node.nextNodeId); return; }
      if (node.sceneId && PROJECT.genre !== 'topdown-rpg' && node.type !== 'cutscene' && !state.gp) state.sceneId = node.sceneId;
      try { if (window.__vnVoice) window.__vnVoice.pause(); } catch {}
      window.__vnVoice = null;
      if (node.voiceDataUrl && !muted && !state.skip) {
        try { const a = new Audio(node.voiceDataUrl); a.volume = gsVol('voice'); window.__vnVoice = a; a.play().catch(() => {}); } catch {}
      }
      state.cast = VN.updateCast(state.cast || [], node, UI, HIDDEN_CAST);
      if (node.type === 'ending' && node.id !== AUTO_END) {
        const l = readJson(ENDINGS_KEY, []);
        if (l.indexOf(node.id) < 0) { l.push(node.id); try { localStorage.setItem(ENDINGS_KEY, JSON.stringify(l)); } catch {} }
        logicEmit('ending_reached', node.id);
      }
      if (node.text && node.type !== 'cutscene') {
        const spk = PROJECT.characters.find(c => c.id === node.characterId);
        state.backlog = (state.backlog || []).slice(-199).concat([{ name: speakerLabel(node, spk), color: spk ? spk.themeColor : '', text: VN.stripTags(IX(node.text)) }]);
      }
      if (node.type === 'cutscene') state.cutFrame = 0;
      if (node.type === 'minigame') state.mg = VN.mgStart(node);
      else if (node.characterId && !node.voiceDataUrl) {
        const c = PROJECT.characters.find(ch => ch.id === node.characterId);
        if (c) playBlip(c.voicePitch);
      }
      state.unread = !READ.has(node.id);
      if (state.unread) { READ.add(node.id); try { localStorage.setItem(READ_KEY, JSON.stringify([...READ])); } catch {} }
      state.nodeId = node.id;
      render();
      const fxRoot = document.getElementById('stage') && document.getElementById('stage').parentElement;
      if (!state.skip || node.stageEffect === 'crash') VN.applyFx(fxRoot, node.stageEffect || 'none', { title: PROJECT.title, crashText: gl5(GS_W.crashText), crashBtn: gl5(GS_W.crashBtn) });
      else VN.applyFx(fxRoot, 'none');
    }
    function nextCutsceneFrame() {
      if (state.paused) return;
      const node = PROJECT.plotNodes.find(n => n.id === state.nodeId);
      const cut = (PROJECT.cutscenes || []).find(c => c.id === node?.cutsceneId);
      if (cut && state.cutFrame + 1 < cut.frames.length) { state.cutFrame += 1; render(); }
      else advanceTo(node?.nextNodeId);
    }
    function mgPickWord(idx) {
      const node = PROJECT.plotNodes.find(n => n.id === state.nodeId);
      if (!node || node.type !== 'minigame' || !state.mg) return;
      const res = VN.mgPick(node, state.mg, idx);
      res.effects.forEach(e => applyVar(e.varId, 'add', String(e.add)));
      state.mg = res.state;
      if (res.done) { setTimeout(() => { if (state.nodeId === node.id) { state.mg = null; advanceTo(node.nextNodeId); } }, 650); }
      render();
    }
    function chooseOption(idx) {
      if (state.paused) return;
      const node = PROJECT.plotNodes.find(n => n.id === state.nodeId);
      if (idx === -1 && node) { state.skip = false; advanceTo(node.nextNodeId); return; }
      const ch = node?.choices?.[idx];
      if (!ch || !checkCond(ch.conditionVarId, ch.conditionOp, ch.conditionValue)) return;
      applyVar(ch.effectVarId, ch.effectOp, ch.effectValue);
      if (ch.once) state.vars['__picked_' + ch.id] = 'true';
      logicEmit('dialogue_choice', ch.targetNodeId || '');
      state.backlog = (state.backlog || []).concat([{ name: '➜', color: '#94a3b8', text: IX(ch.text), choice: true }]);
      state.skip = false;
      advanceTo(ch.targetNodeId);
    }
    /** Can the hero not step onto (nx, ny)? Walls, water, solid objects, raised ground — NPCs are checked separately. */
    function cellBlocked(scene, nx, ny) {
      const idx = ny * scene.gridWidth + nx;
      const tile = scene.tiles[idx];
      const fgTile = scene.foregroundTiles?.[idx];
      const ct = fgTile ? (PROJECT.customTiles || []).find(c => c.id === fgTile) : null;
      const solid3d = scene.mapDimension === '3d' && (scene.objects3d || []).some(o => {
        const meta = M3D_META[o.objectType];
        if (o.zLevel !== 0 || !(o.solid ?? (meta ? meta.solid : true))) return false;
        const swap = o.rotationDeg === 90 || o.rotationDeg === 270;
        const fw = o.footprintW || (meta ? meta.fw : 1), fh = o.footprintH || (meta ? meta.fh : 1);
        return nx >= o.x && nx < o.x + (swap ? fh : fw) && ny >= o.y && ny < o.y + (swap ? fw : fh);
      });
      const blockedElev = scene.mapDimension === '3d' && ((scene.tileElevations?.[idx] ?? (tile === 'wall' ? 2 : 0)) >= 2);
      const blocked = solid3d || blockedElev || (scene.collisions && typeof scene.collisions[idx] === 'boolean'
        ? scene.collisions[idx]
        : (!isWalkableTile(tile) || (ct ? !ct.walkable : (fgTile ? !isWalkableTile(fgTile) : false))));
      return blocked;
    }
    function movePlayer(dx, dy) {
      if (GENRE() !== 'topdown-rpg' || state.onTitle || state.paused || state.nodeId) return;
      if (LOGIC && LOGIC.busy) return;
      const scene = PROJECT.scenes.find(s => s.id === state.sceneId);
      if (!scene) return;
      const nx = state.player.x + dx, ny = state.player.y + dy;
      state.face = { row: dx !== 0 ? 3 : dy < 0 ? 2 : 1, flip: dx < 0 };
      if (nx < 0 || ny < 0 || nx >= scene.gridWidth || ny >= scene.gridHeight) { settleHero(); render(); return; }
      if (cellBlocked(scene, nx, ny)) { render(); return; }
      const idx = ny * scene.gridWidth + nx;
      const tile = scene.tiles[idx];
      const npc = scene.npcs.find(n => n.x === nx && n.y === ny);
      if (npc) { interactNpc(npc.id); return; }
      state.player = { x: nx, y: ny };
      state.walkUntil = Date.now() + 320;
      settleHero();
      if (state.gp && state.gp.goal.objective === 'trigger') { const tg = (scene.triggers || []).find(tr => tr.x === nx && tr.y === ny); if (tg && tg.id === state.gp.goal.triggerId) gpEvent('trigger_fired', tg.id); }
      if (LOGIC) LOGIC.onStep(tile);
      const trig = (scene.triggers || []).find(tr => tr.x === nx && tr.y === ny);
      if (trig && !(trig.once && state.fired[trig.id]) && checkCond(trig.conditionVarId, trig.conditionOp, trig.conditionValue)) {
        if (LOGIC && window.IFLogic.LOGIC_TRIGGERS.indexOf(trig.type) >= 0) {
          window.IFLogic.runLogicTrigger(LOGIC, trig, scene.id).then(ok => { if (ok && trig.once) state.fired[trig.id] = true; render(); });
          render();
          return;
        }
        if (trig.once) state.fired[trig.id] = true;
        logicEmit('trigger_fired', trig.id);
        if (trig.type === 'pickup_chest') logicEmit('chest_opened', 'pickup');
        if (trig.type === 'portal' && trig.targetSceneId) {
          const nextScene = PROJECT.scenes.find(s => s.id === trig.targetSceneId);
          if (nextScene) { state.sceneId = nextScene.id; state.player = { ...nextScene.playerSpawn }; render(); return; }
        }
        if (trig.type === 'proximity_dialogue' && trig.targetNodeId) { advanceTo(trig.targetNodeId); return; }
        if (trig.type === 'pickup_chest') {
          if (trig.rewardVarId) {
            const vDef = (PROJECT.allVars || PROJECT.variables || []).find(v => v.id === trig.rewardVarId);
            applyVar(trig.rewardVarId, trig.rewardOp || (vDef?.type === 'number' ? 'add' : 'set'), trig.rewardValue || (vDef?.type === 'number' ? '1' : 'true'));
          }
          const rewardItem = trig.rewardItemId ? (PROJECT.items || []).find(it => it.id === trig.rewardItemId) : null;
          if (rewardItem) {
            if (!state.items.includes(rewardItem.id)) state.items.push(rewardItem.id);
            if (rewardItem.linkedFlagId) applyVar(rewardItem.linkedFlagId, 'set', 'true');
            showToast(L.chestFound + ' (' + rewardItem.icon + ' ' + rewardItem.name + ')');
          } else if (trig.rewardVarId) {
            const vDef = (PROJECT.allVars || PROJECT.variables || []).find(v => v.id === trig.rewardVarId);
            showToast(L.chestFound + ' (' + (vDef?.displayLabel || vDef?.name || trig.label) + ')');
          }
        }
      }
      if (tile === 'portal' && PROJECT.scenes.length > 1) {
        const nextIdx = (PROJECT.scenes.findIndex(s => s.id === scene.id) + 1) % PROJECT.scenes.length;
        const nextScene = PROJECT.scenes[nextIdx];
        state.sceneId = nextScene.id; state.player = { ...nextScene.playerSpawn };
      }
      render();
    }
    // ── key bindings: GS.key_* hold a physical key (e.code); it is turned into the action's fixed key ──
    window.addEventListener('keydown', (e) => {
      if (state.gsCapture) {
        e.preventDefault(); e.stopImmediatePropagation();
        const k = state.gsCapture;
        state.gsCapture = null;
        if (e.code === 'Escape') { render(); return; }
        const code = (e.code === 'Backspace' || e.code === 'Delete') ? '' : e.code;
        if (code) GS_SCHEMA.forEach(d => { if (d.kind === 'key' && d.key !== k && GS[d.key] === code) GS[d.key] = ''; });
        setGS(k, code);
        return;
      }
      if (e.__ifRemap || !e.code) return;
      const d = GS_SCHEMA.find(x => x.kind === 'key' && GS[x.key] && GS[x.key] === e.code);
      if (!d || e.key === d.fixed) return;
      if (e.target && e.target.tagName === 'INPUT') return;
      e.preventDefault(); e.stopImmediatePropagation();
      const ev = new KeyboardEvent('keydown', { key: d.fixed, bubbles: true, repeat: e.repeat });
      ev.__ifRemap = true;
      window.dispatchEvent(ev);
    }, true);
    window.addEventListener('keydown', (e) => {
      if (state.confirm) {
        if (e.key === 'Escape') { state.confirm = null; render(); }
        return;
      }
      if (e.key === 'F5') { e.preventDefault(); quickSave(); return; }
      if (e.key === 'F9') { e.preventDefault(); quickLoad(); return; }
      if (e.key === 'Escape' && (state.settingsOpen || (state.aboutText !== null && state.aboutText !== undefined))) {
        state.gsCapture = null;
        state.settingsOpen = false; state.aboutText = null; render(); return;
      }
      if (state.overlay) {
        if (e.key === 'Escape') { state.overlay = null; render(); }
        return;
      }
      if (!state.onTitle && !state.paused && state.nodeId) {
        if (e.target && e.target.tagName === 'INPUT') return;
        if (e.key === 'Enter') { e.preventDefault(); vnAdvance(); return; }
        if (e.key === 'Control' && !e.repeat) { state.skip = !state.skip; state.auto = false; render(); return; }
      }
      if (e.key === 'Escape' && !state.onTitle && UI.pauseEnabled) {
        e.preventDefault();
        state.paused = !state.paused;
        render();
        return;
      }
      if (LOGIC && LOGIC.busy) return;
      if (LOGIC && !state.onTitle && !state.paused && !state.nodeId && GENRE() === 'topdown-rpg' && (e.key === 'i' || e.key === 'I' || e.key === 'ш' || e.key === 'Ш')) { LOGIC.openMenu(); return; }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      // WASD etc. arrive here as arrows (see key bindings above), whatever the keyboard layout
      if (e.key === 'ArrowUp') movePlayer(0, -1);
      if (e.key === 'ArrowDown') movePlayer(0, 1);
      if (e.key === 'ArrowLeft') movePlayer(-1, 0);
      if (e.key === 'ArrowRight') movePlayer(1, 0);
    });
    document.getElementById('hud').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const act = btn.getAttribute('data-action');
      if (act === 'toggle-pause' && !state.onTitle && UI.pauseEnabled) { state.paused = !state.paused; render(); }
    });
    document.getElementById('stage').addEventListener('click', (e) => {
      const kitEl = e.target.closest('[data-act],[data-stop]');
      if (kitEl) {
        if (kitEl.hasAttribute('data-act')) handleAct(kitEl.getAttribute('data-act'), kitEl);
        return;
      }
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const act = el.getAttribute('data-action');
      if (act === 'start') newGame();
      else if (act === 'continue-save') continueGame();
      else if (act === 'open-settings') { state.settingsOpen = true; render(); }
      else if (act === 'close-settings') { state.settingsOpen = false; render(); }
      else if (act === 'gs-tab') { state.gsTab = el.getAttribute('data-v'); render(); }
      else if (act === 'gs-set') setGS(el.getAttribute('data-k'), el.getAttribute('data-v'));
      else if (act === 'gs-toggle') { const k = el.getAttribute('data-k'); if (k === 'fullscreen') toggleFullscreen(); else setGS(k, !GS[k]); }
      else if (act === 'gs-step') {
        const d = GS_SCHEMA.find(x => x.key === el.getAttribute('data-k'));
        if (d) setGS(d.key, Math.max(d.min, Math.min(d.max, Number(GS[d.key]) + d.step * Number(el.getAttribute('data-d')))));
      }
      else if (act === 'gs-reset') { GS = Object.assign({}, GS_DEF); setGS(); }
      else if (act === 'gs-key') { state.gsCapture = el.getAttribute('data-k'); render(); }
      else if (act === 'cutscene-skip') { clearTimeout(cutTimer); const n = PROJECT.plotNodes.find(x => x.id === state.nodeId); advanceTo(n && n.nextNodeId); }
      else if (act === 'toggle-mute-settings') { muted = !muted; if (muted) stopAudio(); else syncMusic(); render(); }
      else if (act === 'open-about') { state.aboutText = el.getAttribute('data-text') || PROJECT.subtitle || ''; render(); }
      else if (act === 'close-about') { state.aboutText = null; render(); }
      else if (act === 'resume') { state.paused = false; render(); }
      else if (act === 'toggle-fullscreen') toggleFullscreen();
      else if (act === 'to-menu') askConfirm(PROJECT.autoSaveEnabled === false ? L.confirmMenu : gl5(GS_W.menuAsk), L.mainMenu, () => { flushSaves(); restartGame(); });
      else if (act === 'quit') { flushSaves(); try { window.indieForgeRuntime.quit(); } catch { window.close(); } }
      else if (act === 'confirm-yes') { const f = state.confirm && state.confirm.onYes; state.confirm = null; if (f) f(); else render(); }
      else if (act === 'confirm-no') { state.confirm = null; render(); }
      else if (act === 'open-save') { state.paused = false; state.overlay = 'save'; render(); }
      else if (act === 'open-load') { state.paused = false; state.overlay = 'load'; render(); }
      else if (act === 'restart') restartGame();
      else if (act === 'npc') interactNpc(el.getAttribute('data-npc-id') || '');
      else if (act === 'next') advanceTo(el.getAttribute('data-target') || '');
      else if (act === 'cutscene-next') nextCutsceneFrame();
      else if (act === 'choice') chooseOption(Number(el.getAttribute('data-idx')));
    });
    function choiceCss(ui) {
      const presets = {
        amber: { bg: 'rgba(245,158,11,0.16)', text: '#fef3c7', border: 'rgba(251,191,36,0.45)' },
        solid: { bg: '#0099db', text: '#ffffff', border: '#2ce8f5' },
        glass: { bg: 'rgba(255,255,255,0.1)', text: '#f8fafc', border: 'rgba(255,255,255,0.28)' },
        pixel: { bg: '#181425', text: '#fee761', border: '#feae34' },
        neon: { bg: 'rgba(44,232,245,0.14)', text: '#2ce8f5', border: '#2ce8f5' },
      };
      const pr = presets[ui.choiceStylePreset || 'amber'] || presets.amber;
      const r = ui.choiceStylePreset === 'pixel' ? 0 : (ui.choiceRadius ?? 12);
      return 'background:' + esc(ui.choiceBgColor || pr.bg) + ';color:' + esc(ui.choiceTextColor || pr.text)
        + ';border:1px solid ' + esc(ui.choiceBorderColor || pr.border) + ';border-radius:' + r + 'px;';
    }
    function menuBtnsList() {
      const def = [
        { id: 'new', label: L.start, action: 'new_game', visible: true, style: 'primary' },
        { id: 'cont', label: '', action: 'continue', visible: true, style: 'secondary' },
        { id: 'load', label: '', action: 'load', visible: true, style: 'secondary' },
        { id: 'set', label: L.settings, action: 'settings', visible: true, style: 'outline' },
      ];
      const list = (UI.menuButtons && UI.menuButtons.length > 0) ? UI.menuButtons : def;
      return list.filter(b => b.visible && (b.action !== 'settings' || UI.settingsEnabled !== false) && menuCond(b))
        .map(b => b.action === 'continue' && (!b.label || b.label === L.cont) ? Object.assign({}, b, { label: gl5(GS_W.continueGame) })
          : b.action === 'load' && !b.label ? Object.assign({}, b, { label: GL.load }) : b);
    }
    function renderMenuButtonsHtml() {
      return menuBtnsList().map(b => {
        if (b.action === 'continue' && !hasSave()) return '';
        if (b.action === 'load' && !hasSlots()) return '';
        const act = b.action === 'load' ? 'open-load' : b.action === 'new_game' ? 'start'
          : b.action === 'continue' ? 'continue-save'
          : b.action === 'settings' ? 'open-settings'
          : 'open-about';
        const isP = b.style === 'primary', isO = b.style === 'outline';
        const bg = b.bgColor || (isP ? '#2ce8f5' : isO ? 'transparent' : 'rgba(255,255,255,0.12)');
        const col = b.textColor || (isP ? '#0f172a' : '#ffffff');
        const extra = b.action === 'credits' ? ' data-text="' + esc(b.modalText || '') + '"' : '';
        return '<button data-action="' + act + '"' + extra + ' style="background:' + esc(bg) + ';color:' + esc(col) + ';border:1px solid rgba(255,255,255,0.28);">' + esc(b.label) + '</button>';
      }).join('');
    }
    function sceneBg(scene) {
      if (scene.visualMode === 'painted' && scene.paintedDataUrl) return 'background-image:url(' + scene.paintedDataUrl + ');';
      if (scene.visualMode === 'custom' && scene.customImageDataUrl) return 'background-image:url(' + scene.customImageDataUrl + ');';
      return 'background: linear-gradient(180deg,' + scene.atmosphere.skyTop + ',' + scene.atmosphere.skyBottom + ' 70%,' + scene.atmosphere.groundColor + ');';
    }
    function renderProps(scene, node) {
      const speaker = node && node.characterId && node.type !== 'cutscene' && node.type !== 'ending'
        ? { characterId: node.characterId, expression: node.expression, dim: UI.dimNonSpeakers !== false } : null;
      const propsHtml = (scene.placedProps || []).map(p => {
        const inner = (p.propType === 'custom' && p.customImageDataUrl)
          ? '<img src="' + p.customImageDataUrl + '" style="width:96px;height:96px;object-fit:contain;display:block;" />'
          : '<svg viewBox="0 0 64 64" width="96" height="96" style="display:block;">' + (PROP_SVGS[p.propType] || PROP_SVGS.crystal || '') + '</svg>';
        return '<div style="position:absolute;left:' + p.xPct + '%;top:' + p.yPct + '%;transform:translate(-50%,-50%) scale(' + p.scale + ');z-index:1;pointer-events:none;">' + inner + '</div>';
      }).join('');
      const charsHtml = (scene.placedCharacters || []).map(sc => {
        const ch = (PROJECT.characters || []).find(c => c.id === sc.characterId);
        if (!ch) return '';
        const st = VN.placedState(sc, speaker);
        return VN.placed(sc, portraitOf(ch.id, st.expr || ch.defaultExpression), st.dim);
      }).join('');
      return propsHtml + charsHtml;
    }
    const HAS_GL = !!(window.IFEngine && window.IFEngine.webglAvailable());
    let M3D = null; // { el, world, sceneId }
    /** Mounts the shared WebGL world (created once), then updates scene, camera & characters. */
    function mount3d(scene, hero) {
      const host = document.getElementById('m3d-host');
      if (!host) return;
      if (!M3D) {
        const el = document.createElement('div');
        el.style.cssText = 'position:absolute;inset:0;';
        host.appendChild(el);
        if (window.IFEngine.setVoxelLibrary) window.IFEngine.setVoxelLibrary(PROJECT.customModels || []);
        const world = new window.IFEngine.MapWorld(el, { quality: 'high' });
        el.addEventListener('click', (e) => {
          const hit = world.pick(e.clientX, e.clientY);
          if (hit.actorKey && hit.actorKey !== '__player__') interactNpc(hit.actorKey);
        });
        M3D = { el, world, sceneId: null };
      } else if (M3D.el.parentNode !== host) {
        host.appendChild(M3D.el);
      }
      const world = M3D.world;
      M3D.last = [scene, hero];
      if (M3D.sceneId !== scene.id) {
        world.setScene(scene);
        M3D.sceneId = scene.id;
        M3D.snap = true;
      }
      world.setCamera({ yaw: 0, tilt: 44, zoom: 1, panX: 0, panY: 0, follow: { x: state.player.x, y: state.player.y } });
      const sheetOf = (ch) => ch && ch.mapSheet ? ch.mapSheet : null;
      const actors = scene.npcs.map(npc => {
        const nc = PROJECT.characters.find(c => c.id === npc.characterId);
        const m = sheetOf(nc);
        return { key: npc.id, x: npc.x, y: npc.y, sheet: m ? m.url : null, rows: m ? m.rows : 1, cols: m ? m.cols : 1, row: 0, flip: false, walking: false, snap: M3D.snap };
      });
      if (hero) {
        const m = sheetOf(hero);
        const pose = heroPose();
        actors.push({ key: '__player__', x: state.player.x, y: state.player.y, sheet: m ? m.url : null, rows: m ? m.rows : 1, cols: m ? m.cols : 1,
          row: pose.mode === 'walk' || pose.mode === 'still' ? pose.row : 0, flip: !!pose.flip, walking: pose.mode === 'walk', snap: M3D.snap });
      }
      world.setActors(actors);
      M3D.snap = false;
    }

    function render() {
      persistSync();
      let post3d = null;
      let post3dHero = null;
      saveProgress();
      const scene = PROJECT.scenes.find(s => s.id === state.sceneId) || PROJECT.scenes[0];
      const node = state.nodeId ? PROJECT.plotNodes.find(n => n.id === state.nodeId) : null;
      const displayScene = (node && node.sceneId) ? (PROJECT.scenes.find(s => s.id === node.sceneId) || scene) : scene;
      const hudEl = document.getElementById('hud');
      const onMap = !state.onTitle && GENRE() === 'topdown-rpg' && !state.nodeId;
      hudEl.style.display = UI.hudVisible === false || !onMap ? 'none' : 'flex';
      document.getElementById('hud-title').textContent = '';
      const autoSceneName = /^(Scene|Сцена|场景|シーン|장면) ?[0-9]+$/.test(String(displayScene.name || '').trim());
      document.getElementById('hud-scene').textContent = autoSceneName ? '' : displayScene.name;
      document.getElementById('hud-scene').style.display = autoSceneName ? 'none' : '';
      const pauseBtn = document.getElementById('pause-btn');
      pauseBtn.style.display = UI.pauseEnabled ? 'inline-block' : 'none';
      const activeItems = (PROJECT.items || []).filter(it => state.items.includes(it.id) || (it.linkedFlagId && state.vars[it.linkedFlagId] === 'true'));
      document.getElementById('hud-items').innerHTML = activeItems.map(it => '<span class="pill" title="' + esc(it.description) + '">' + esc(it.icon) + ' ' + esc(it.name) + '</span>').join('');
      const heroC = PROJECT.characters.find(c => c.isPlayer) || PROJECT.characters.find(c => c.id === 'char_hero') || PROJECT.characters[0];
      const hudStats = (PROJECT.allVars || PROJECT.variables || []).filter(v => v.source === 'variable'
        ? v.showInHud === true
        : (!LOGIC && heroC && v.charId === heroC.id && v.showInHud !== false));
      document.getElementById('hud-vars').innerHTML = hudStats.map(v => '<span class="pill">' + esc(v.name) + ': ' + esc(state.vars[v.id]) + (v.maxValue ? '/' + esc(v.maxValue) : '') + '</span>').join('');
      syncMusic();
      const stage = document.getElementById('stage');
      const settingsHtml = state.settingsOpen ? settingsPanelHtml() : '';
      const aboutHtml = state.aboutText !== null && state.aboutText !== undefined
        ? '<div class="pause-overlay" style="z-index:30;"><div class="pause-card" style="width:310px;"><strong style="color:#2ce8f5;">' + esc(L.about) + '</strong>'
          + '<div style="font-size:12px;color:#cbd5e1;white-space:pre-line;">' + esc(state.aboutText) + '</div>'
          + '<button data-action="close-about">OK</button></div></div>'
        : '';
      if (state.onTitle && UI.contentWarning && String(UI.contentWarning).trim()) {
        if (state.cwOk === undefined) { try { state.cwOk = !!localStorage.getItem(CW_KEY); } catch { state.cwOk = false; } }
        if (!state.cwOk) { stage.innerHTML = VN.warning(UI, UI.contentWarning, UI.contentWarningAgree || GL.agree || 'OK'); return; }
      }
      if (state.onTitle) {
        const cover = PROJECT.scenes.find(s => s.id === (PROJECT.titleBgSceneId || PROJECT.startingSceneId)) || displayScene;
        const bgMode = UI.titleBg || (UI.titleTheme ? 'theme' : 'scene');
        const ends = realEndings();
        const reached = readJson(ENDINGS_KEY, []);
        const btns = menuBtnsList().filter(b => (b.action !== 'continue' || hasSave()) && (b.action !== 'load' || hasSlots() || !!readJson(QUICK_KEY, null))).map(b => Object.assign({}, b, {
          act: b.action, attrs: b.action === 'credits' ? 'data-text="' + esc(b.modalText || '') + '"' : ''
        }));
        stage.innerHTML = (bgMode === 'scene' ? '<div class="backdrop" style="' + sceneBg(cover) + '"></div>' + renderProps(cover) : '')
          + VN.title({
            ui: UI, title: PROJECT.title, subtitle: PROJECT.subtitle, author: PROJECT.author,
            logoUrl: UI.customLogoDataUrl, bgUrl: UI.customMenuBgDataUrl, buttons: btns,
            castHtml: (UI.titleCharacters || []).map(id => portraitOf(id)),
            endings: UI.showEndingsCounter ? { label: GL.endings, reached: reached.filter(id => ends.some(n => n.id === id)).length, total: ends.length } : null,
            version: PROJECT.buildVersion ? 'v' + PROJECT.buildVersion : ''
          })
          + overlayHtml() + settingsHtml + aboutHtml + confirmHtml();
        return;
      }
      const toastHtml = state.toast ? '<div class="toast-pill">' + esc(state.toast) + '</div>' : '';
      const pauseHtml = (state.paused && UI.pauseEnabled)
        ? '<div class="pause-overlay"><div class="pause-card"><strong style="letter-spacing:0.1em;text-transform:uppercase;">' + esc(L.pause) + '</strong>'
          + '<button data-action="resume">' + esc(gl5(GS_W.continueGame)) + '</button>'
          + (LOGIC && LOGIC.busy ? '' : '<button class="alt" data-action="open-save">' + esc(GL.save) + '</button><button class="alt" data-action="open-load">' + esc(GL.load) + '</button>')
          + (UI.settingsEnabled !== false ? '<button class="alt" data-action="open-settings">' + esc(L.settings) + '</button>' : '')
          + '<button class="alt" data-action="to-menu">' + esc(L.mainMenu) + '</button>'
          + (window.indieForgeRuntime && window.indieForgeRuntime.quit ? '<button class="alt" data-action="quit">' + esc(L.quit) + '</button>' : '')
          + '</div></div>'
        : '';
      if (node && node.type === 'cutscene') {
        const cut = (PROJECT.cutscenes || []).find(c => c.id === node.cutsceneId);
        const frame = cut?.frames?.[state.cutFrame];
        const fScene = PROJECT.scenes.find(s => s.id === frame?.sceneId) || displayScene;
        const fChar = PROJECT.characters.find(c => c.id === frame?.characterId);
        const bg = frame?.customImageDataUrl ? 'background-image:url(' + frame.customImageDataUrl + ');' : sceneBg(fScene);
        stage.innerHTML = '<div class="backdrop" style="' + bg + ';transform:scale(1.06);"></div>'
          + '<div class="letterbox-top"><span>' + esc(L.cutscene) + (cut?.title && !/#[0-9]+$/.test(cut.title) ? ': ' + esc(cut.title) : '') + '</span><span>' + (state.cutFrame + 1) + '/' + (cut?.frames?.length || 1) + (UI.cutsceneSkip === false ? '' : '<button class="cut-skip" data-action="cutscene-skip">' + esc(gl5(GS_W.skipCutscene)) + ' ⏭</button>') + '</span></div>'
          + '<div class="dialogue-box" style="margin-bottom:32px;display:flex;gap:14px;align-items:center;">'
          + (fChar?.spriteUrl ? '<img src="' + fChar.spriteUrl + '" style="width:68px;height:68px;image-rendering:pixelated;" />' : '')
          + '<div style="flex:1;">' + (fChar ? '<div class="speaker" style="color:' + esc(fChar.themeColor) + ';">' + esc(NM(fChar)) + '</div>' : '')
          + '<div class="text">' + esc(frame?.caption || '') + '</div>'
          + '<div class="actions"><button data-action="cutscene-next">' + esc(L.cont) + '</button></div></div></div>'
          + '<div class="letterbox-bot"></div>' + toastHtml + overlayHtml() + pauseHtml + settingsHtml + aboutHtml + confirmHtml();
        clearTimeout(cutTimer);
        const cutNode = node.id, cutFrameNo = state.cutFrame;
        if (GS.cutsceneAuto && !state.paused && !state.settingsOpen) {
          cutTimer = setTimeout(() => {
            if (state.nodeId === cutNode && state.cutFrame === cutFrameNo && !state.paused && !state.settingsOpen) nextCutsceneFrame();
          }, Math.max(1, Number(frame?.durationSec) || 3) * 1000);
        }
        return;
      }
      const lightingHtml = (displayScene.lightingTint && (displayScene.lightingOpacity || 0) > 0)
        ? '<div class="lighting-layer" style="background:' + esc(displayScene.lightingTint) + ';opacity:' + Number(displayScene.lightingOpacity) + ';"></div>'
        : '';
      let html = '<div class="backdrop" style="' + sceneBg(displayScene) + '"></div>' + renderProps(displayScene, node) + lightingHtml + toastHtml;
      if (GENRE() === 'topdown-rpg') {
        const hero = PROJECT.characters.find(c => c.isPlayer) || PROJECT.characters.find(c => c.id === 'char_hero') || PROJECT.characters[0];
        if (displayScene.mapDimension === '3d' && HAS_GL) {
          html += '<div id="m3d-host" style="position:absolute;inset:0;z-index:2;"></div>';
          post3d = displayScene;
          post3dHero = hero;
        } else if (displayScene.mapDimension === '3d') {
          const th = M3D_THEMES.find(t => t.id === (displayScene.map3dTheme || 'town')) || M3D_THEMES[0];
          const w = displayScene.gridWidth || 14, h = displayScene.gridHeight || 9;
          const cell = Math.max(24, Math.min(40, Math.floor(540 / Math.max(w, h))));
          const elevUnit = Math.round(cell * 0.42);
          const getElev = (idx) => (displayScene.tileElevations && typeof displayScene.tileElevations[idx] === 'number') ? displayScene.tileElevations[idx] : (displayScene.tiles[idx] === 'wall' ? 2 : 0);
          let map3d = '<div style="position:relative;z-index:2;width:100%;height:100%;display:flex;align-items:center;justify-content:center;perspective:1100px;overflow:auto;padding:24px;">';
          map3d += '<div style="position:relative;width:' + (w * cell) + 'px;height:' + (h * cell) + 'px;transform-style:preserve-3d;transform:rotateX(40deg);box-shadow:0 24px 60px rgba(0,0,0,0.75);">';
          // Ground: one pre-baked texture instead of a div per tile.
          if (displayScene.floorUrl) {
            map3d += '<div style="position:absolute;inset:0;background:url(' + displayScene.floorUrl + ');background-size:100% 100%;image-rendering:pixelated;"></div>';
          } else {
            map3d += '<div style="position:absolute;inset:0;background:' + th.floorEven + ';"></div>';
          }
          // Raised terrain: only exposed faces are emitted.
          const elevAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : getElev(y * w + x);
          for (let idx = 0; idx < w * h; idx++) {
            const elev = getElev(idx);
            if (elev <= 0) continue;
            const x = idx % w, y = Math.floor(idx / w), ez = elev * elevUnit;
            map3d += '<div style="position:absolute;left:' + (x * cell) + 'px;top:' + (y * cell) + 'px;width:' + cell + 'px;height:' + cell + 'px;transform-style:preserve-3d;">';
            map3d += '<div style="position:absolute;inset:0;background:' + th.wallTop + ';box-shadow:inset 0 2px 0 rgba(255,255,255,0.2),inset 0 -2px 0 rgba(0,0,0,0.3);transform:translateZ(' + ez + 'px);"></div>';
            const faces = [
              ['S', elevAt(x, y + 1), 'left:0;bottom:0;width:' + cell + 'px;height:HPX;transform-origin:bottom center;transform:translateZ(ZPX) rotateX(-90deg);', th.wallFront, 'to top'],
              ['N', elevAt(x, y - 1), 'left:0;top:0;width:' + cell + 'px;height:HPX;transform-origin:top center;transform:translateZ(ZPX) rotateX(90deg);', th.wallSide, 'to bottom'],
              ['W', elevAt(x - 1, y), 'left:0;top:0;width:HPX;height:' + cell + 'px;transform-origin:left center;transform:translateZ(ZPX) rotateY(-90deg);', th.wallSide, 'to right'],
              ['E', elevAt(x + 1, y), 'right:0;top:0;width:HPX;height:' + cell + 'px;transform-origin:right center;transform:translateZ(ZPX) rotateY(90deg);', th.wallSide, 'to left'],
            ];
            faces.forEach(([, nb, geo, col, dir]) => {
              if (nb >= elev) return;
              const css = geo.replace('HPX', ((elev - nb) * elevUnit) + 'px').replace('ZPX', (nb * elevUnit) + 'px');
              map3d += '<div style="position:absolute;' + css + 'background:linear-gradient(' + dir + ',rgba(0,0,0,0.35),rgba(0,0,0,0)),' + col + ';"></div>';
            });
            map3d += '</div>';
          }
          (displayScene.objects3d || []).forEach(o => {
            const tileZ = getElev(Math.min(h - 1, Math.floor(o.y)) * w + Math.min(w - 1, Math.floor(o.x))) * elevUnit;
            const bm = M3D_BOXES[o.objectType];
            const fw = o.footprintW || bm?.fw || 1, fh = o.footprintH || bm?.fh || 1;
            const swap = o.rotationDeg === 90 || o.rotationDeg === 270;
            const ew = (swap ? fh : fw) * cell, eh = (swap ? fw : fh) * cell;
            const zPx = o.zLevel * Math.round(cell * 0.48) + tileZ;
            if (bm && bm.box) {
              const bx = bm.box, boxH = Math.round(cell * bx.heightFactor);
              map3d += '<div style="position:absolute;left:' + (o.x * cell) + 'px;top:' + (o.y * cell) + 'px;width:' + ew + 'px;height:' + eh + 'px;transform-style:preserve-3d;transform:translateZ(' + zPx + 'px);z-index:' + Math.round((o.y + fh) * 10 + o.zLevel * 2 + 5) + ';box-shadow:6px 10px 14px rgba(0,0,0,0.4);">';
              map3d += '<div style="position:absolute;inset:0;background:' + bx.roofTop + ';border:2px solid ' + bx.roofTrim + ';transform:translateZ(' + boxH + 'px);"></div>';
              map3d += '<div style="position:absolute;left:0;right:0;bottom:0;height:' + boxH + 'px;background:linear-gradient(180deg,' + bx.wallFront + ',' + bx.wallSide + ');transform-origin:bottom center;transform:rotateX(-90deg);"></div>';
              map3d += '<div style="position:absolute;left:0;right:0;top:0;height:' + boxH + 'px;background:' + bx.wallSide + ';transform-origin:top center;transform:rotateX(90deg);"></div>';
              map3d += '<div style="position:absolute;left:0;top:0;bottom:0;width:' + boxH + 'px;background:' + bx.wallSide + ';transform-origin:left center;transform:rotateY(-90deg);"></div>';
              map3d += '<div style="position:absolute;right:0;top:0;bottom:0;width:' + boxH + 'px;background:' + bx.wallSide + ';transform-origin:right center;transform:rotateY(90deg);"></div>';
              map3d += '</div>';
            } else {
              const sz = Math.round(Math.max(ew, eh) * 0.9 * (o.scale || 1));
              const inner = (o.objectType === 'custom' && o.customImageDataUrl) ? '<img src="' + o.customImageDataUrl + '" style="width:' + sz + 'px;height:' + sz + 'px;object-fit:contain;" />' : '<svg viewBox="0 0 64 64" width="' + sz + '" height="' + sz + '">' + (M3D_SVGS[o.objectType] || M3D_SVGS.crate || '') + '</svg>';
              const isFlat = o.objectType === 'carpet' || o.objectType === 'flowerbed' || o.objectType === 'bridge';
              const trs = isFlat ? ('translate(-50%,-50%) translateZ(' + (zPx + 2) + 'px) rotateZ(' + (o.rotationDeg || 0) + 'deg)') : ('translate(-50%,-72%) translateZ(' + (zPx + 10) + 'px) rotateX(-32deg)');
              map3d += '<div style="position:absolute;left:' + (o.x * cell + ew / 2) + 'px;top:' + (o.y * cell + eh / 2) + 'px;transform:' + trs + ';z-index:' + Math.round(o.y * 10 + o.zLevel * 2 + 5) + ';pointer-events:none;">' + inner + '</div>';
            }
          });
          displayScene.npcs.forEach(npc => {
            const nc = PROJECT.characters.find(c => c.id === npc.characterId);
            const ez = getElev(Math.min(h - 1, npc.y) * w + Math.min(w - 1, npc.x)) * elevUnit;
            const gHtml = nc?.spriteUrl ? '<img data-action="npc" data-npc-id="' + esc(npc.id) + '" src="' + nc.spriteUrl + '" style="width:' + Math.round(cell * 0.85) + 'px;height:' + Math.round(cell * 0.85) + 'px;image-rendering:pixelated;cursor:pointer;" />' : '<span data-action="npc" data-npc-id="' + esc(npc.id) + '" style="background:#a78bfa;color:#0f172a;padding:2px 6px;border-radius:999px;font-size:10px;cursor:pointer;">' + esc(npc.label) + '</span>';
            map3d += '<div style="position:absolute;left:' + (npc.x * cell + cell / 2) + 'px;top:' + (npc.y * cell + cell / 2) + 'px;transform:translate(-50%,-75%) translateZ(' + (ez + 16) + 'px) rotateX(-34deg);z-index:' + (npc.y * 10 + 10) + ';">' + gHtml + '</div>';
          });
          const pEz = getElev(Math.min(h - 1, state.player.y) * w + Math.min(w - 1, state.player.x)) * elevUnit;
          const pHtml = hero?.spriteUrl ? '<img src="' + hero.spriteUrl + '" style="width:' + Math.round(cell * 0.9) + 'px;height:' + Math.round(cell * 0.9) + 'px;image-rendering:pixelated;" />' : '<span style="background:#fbbf24;color:#0f172a;padding:2px 6px;border-radius:999px;font-size:10px;">★</span>';
          map3d += '<div style="position:absolute;left:' + (state.player.x * cell + cell / 2) + 'px;top:' + (state.player.y * cell + cell / 2) + 'px;transform:translate(-50%,-75%) translateZ(' + (pEz + 18) + 'px) rotateX(-34deg);z-index:' + (state.player.y * 10 + 12) + ';pointer-events:none;">' + pHtml + '</div>';
          map3d += '</div>';
          if (displayScene.map3dDof) map3d += '<div style="pointer-events:none;position:absolute;inset-inline:0;top:0;height:48px;backdrop-filter:blur(1.5px);"></div><div style="pointer-events:none;position:absolute;inset-inline:0;bottom:0;height:52px;backdrop-filter:blur(1.5px);"></div>';
          map3d += '</div>';
          html += map3d;
        } else {
        const gw = displayScene.gridWidth, gh = displayScene.gridHeight;
        const stageEl = document.getElementById('stage');
        const stageW = stageEl ? stageEl.clientWidth : 900;
        // phones: keep the map clear of the on-screen d-pad by moving it to the other side
        const padW = touchPadWanted() ? Math.min(stageW * 0.3, window.innerHeight * 0.34) : 0;
        // the level / HP bar of the game logic sits at the bottom: keep the map above it
        const hudEl = LOGIC ? document.querySelector('.ifl-hud') : null;
        const hudH = hudEl && hudEl.offsetHeight ? hudEl.offsetHeight + 8 : (LOGIC ? 56 : 0);
        const availW = stageW - 56 - padW, availH = (stageEl ? stageEl.clientHeight : 600) - 56 - hudH;
        const tpx = Math.max(12, Math.floor(Math.min(availW / gw, availH / gh)));
        const tsz = tpx + 'px';
        const padLeft = (PROJECT.uiSettings || {}).touchPadSide === 'left';
        const mapLeft = padW ? 'left:' + Math.round(padLeft ? (stageW + padW) / 2 : (stageW - padW) / 2) + 'px;' : '';
        const mapTop = hudH ? 'top:calc(50% - ' + Math.round(hudH / 2) + 'px);' : '';
        html += '<div class="grid-wrap" style="' + mapLeft + mapTop + 'grid-template-columns:repeat(' + gw + ',' + tsz + ');grid-template-rows:repeat(' + gh + ',' + tsz + ');">';
        displayScene.tiles.forEach((tile, idx) => {
          const x = idx % displayScene.gridWidth, y = Math.floor(idx / displayScene.gridWidth);
          const fgVal = displayScene.foregroundTiles?.[idx] || null;
          const customFg = fgVal ? (PROJECT.customTiles || []).find(c => c.id === fgVal) : null;
          const isP = state.player.x === x && state.player.y === y;
          const npc = displayScene.npcs.find(n => n.x === x && n.y === y);
          const nChar = npc ? PROJECT.characters.find(c => c.id === npc.characterId) : null;
          const fgHtml = fgVal
            ? (customFg
                ? '<img class="sprite-img" src="' + esc(customFg.imageDataUrl) + '" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;" />'
                : TILE_ART[fgVal]
                  ? '<span class="tile-fg t-' + fgVal + '"></span>'
                  : '<span style="position:absolute;inset:12%;border-radius:4px;opacity:0.9;background:' + (TILE_COLORS[fgVal] || 'rgba(255,255,255,0.2)') + ';pointer-events:none;z-index:1;"></span>')
            : '';
          const actorBox = (inner) => '<div style="position:relative;z-index:2;width:100%;height:100%;display:flex;align-items:flex-end;justify-content:center;"><span class="actor-shadow"></span>' + inner + '</div>';
          let actorHtml = '';
          if (isP) {
            const pose = heroPose();
            actorHtml = actorBox(spriteHtml(hero, '100%', pose.row, pose.flip, pose.mode, 'data-hero="1"', 'position:relative;')
              || '<span style="position:relative;background:#fbbf24;color:#0f172a;padding:2px 6px;border-radius:999px;font-size:10px;">P</span>');
          } else if (npc) {
            const attrs = 'data-action="npc" data-npc-id="' + esc(npc.id) + '"';
            actorHtml = actorBox(spriteHtml(nChar, '100%', 0, false, '', attrs, 'position:relative;cursor:pointer;')
              || '<span ' + attrs + ' style="position:relative;cursor:pointer;background:#a78bfa;color:#0f172a;padding:2px 6px;border-radius:999px;font-size:10px;">' + esc(npc.label) + '</span>');
          }
          html += '<div class="tile' + (TILE_ART[tile] ? ' t-' + tile : '') + '" data-tx="' + x + '" data-ty="' + y + '" style="background-color:' + (TILE_COLORS[tile] || '#265c42') + ';">'
            + fgHtml + gpMark(displayScene, x, y) + actorHtml
            + '</div>';
        });
        html += '</div>';
        }
      }
      if (node && node.type === 'minigame') {
        if (!state.mg) state.mg = VN.mgStart(node);
        const pics = {};
        ((node.wordGame && node.wordGame.reactors) || []).forEach(r => { const h = portraitOf(r.characterId); if (h) pics[r.varId] = h; });
        html += '<div style="position:absolute;inset:0;z-index:7;">' + VN.mgHtml(node, state.mg, pics, { ok: L.cont || 'OK' }) + '</div>';
      } else if (node && node.splash && node.type !== 'choice' && node.type !== 'input' && node.type !== 'ending') {
        html += '<div style="position:absolute;inset:0;z-index:7;">' + VN.splash(UI, IX(node.text)) + '</div>';
      } else if (node) {
        const sp = PROJECT.characters.find(c => c.id === node.characterId);
        const isRpg = GENRE() === 'topdown-rpg';
        if (!isRpg && node.type !== 'ending' && UI.portraitPlacement !== 'hidden') {
          html += '<div style="position:absolute;inset:0;z-index:5;pointer-events:none;">' + VN.stage({
            ui: UI,
            cast: (state.cast || []).filter(c => !(displayScene.placedCharacters || []).some(p => p.characterId === c.id)).map(c => ({ html: portraitOf(c.id, c.expr), pos: c.pos, speaking: c.id === node.characterId, fresh: c.fresh, anim: c.anim, hop: c.hop, zoom: c.zoom })).filter(c => c.html)
          }) + '</div>';
        }
        let choices = node.type === 'choice'
          ? (node.choices || []).map((ch, idx) => ({ ch, idx })).filter(o => !(o.ch.once && state.vars['__picked_' + o.ch.id] === 'true') && checkCond(o.ch.conditionVarId, o.ch.conditionOp, o.ch.conditionValue)).map(o => ({ label: IX(o.ch.text), idx: o.idx }))
          : [];
        // every option hidden by its condition → never soft-lock, offer "Next"
        if (node.type === 'choice' && !choices.length) choices = [{ label: GL.next, idx: -1 }];
        const ends = realEndings();
        const dui = Object.assign({}, UI, {
          dialogueTextSize: (Number(UI.dialogueTextSize) || 3.1) * (Number(GS.fontScale) || 1),
          dialogueOpacity: (UI.dialogueOpacity ?? 0.92) * (Number(GS.boxOpacity) || 100) / 100,
          dialogueBoxColor: displayScene.dialogueBoxColorOverride || PROJECT.dialogueBoxColor || '#090d18',
          dialogueBorderColor: displayScene.dialogueBorderColorOverride || UI.dialogueBorderColor,
          dialogueTextColor: displayScene.dialogueTextColorOverride || UI.dialogueTextColor,
          dialoguePosition: displayScene.dialoguePositionOverride || UI.dialoguePosition
        });
        html += '<div style="position:absolute;inset:0;z-index:7;">' + VN.dialogue({
          ui: dui, speakerName: speakerLabel(node, sp), speakerColor: sp ? sp.themeColor : '', text: IX(node.text), typing: true, choices,
          input: node.type === 'input' ? { placeholder: IX(node.inputPlaceholder || ''), maxLength: node.inputMaxLength || 16, value: (node.inputVarId && state.vars[node.inputVarId]) || '', ok: L.cont || 'OK' } : undefined,
          next: { show: isRpg, label: node.nextNodeId ? L.cont : 'OK', target: node.nextNodeId || '' },
          ending: node.type === 'ending' ? { label: GL.ending, title: IX(node.endingTitle || node.title), text: IX(node.text), again: L.playAgain || GL.again, endingsLabel: ends.length > 1 ? GL.endings : '' } : undefined,
          quick: !isRpg ? { history: GL.history, auto: GL.auto, skip: GL.skip, save: GL.save, load: GL.load, settings: UI.settingsEnabled !== false ? GL.settings : '' } : { history: GL.history },
          modes: { auto: state.auto, skip: state.skip },
          sideHtml: isRpg && sp && UI.portraitPlacement !== 'hidden' ? portraitOf(sp.id, VN.layerKey(node) || node.expression) : undefined
        }) + '</div>';
      }
      stage.innerHTML = html + gpHudHtml() + overlayHtml() + pauseHtml + settingsHtml + aboutHtml + confirmHtml();
      wireInput();
      if (state.gp) setTimeout(gpCheck, 0);
      if (post3d) mount3d(post3d, post3dHero);
      if (LOGIC) {
        LOGIC.hudVisible = GENRE() === 'topdown-rpg' && !state.onTitle && !state.nodeId && !state.paused;
        LOGIC.renderHud();
        if (!state.onTitle && logicScene !== state.sceneId) { logicScene = state.sceneId; const sid = state.sceneId; setTimeout(() => logicEmit('scene_entered', sid), 0); }
      }
      if (node && node.type !== 'cutscene') startTyping(node);
      updateTouchUi();
    }
    // ── phones & tablets: rotate prompt, d-pad, tap-to-move, audio unlock ──
    if (IS_TOUCH) document.documentElement.classList.add('touch');
    if (ORIENT_LAND) document.documentElement.classList.add('orient-land');
    (function setupRotate() {
      const t = document.getElementById('rotate-title'), f = document.getElementById('rotate-fs'), k = document.getElementById('rotate-skip');
      if (t) t.textContent = gl5(GS_W.rotateTitle);
      if (f) f.textContent = gl5(GS_W.rotateBtn);
      if (k) k.textContent = gl5(GS_W.rotateSkip);
      if (f) f.onclick = () => {
        const el = document.documentElement;
        const go = el.requestFullscreen ? el.requestFullscreen() : Promise.reject();
        go.then(() => screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null).catch(() => {});
      };
      if (k) k.onclick = () => document.documentElement.classList.add('rot-skip');
    })();
    function onMapFree() {
      return GENRE() === 'topdown-rpg' && !state.onTitle && !state.paused && !state.nodeId && !state.overlay && !(LOGIC && LOGIC.busy);
    }
    function touchPadWanted() { return IS_TOUCH && GENRE() === 'topdown-rpg' && (PROJECT.uiSettings || {}).touchPad !== false; }
    let padTimer = null, walkTimer = null;
    function stopWalk() { clearInterval(walkTimer); walkTimer = null; }
    function updateTouchUi() {
      const pad = document.getElementById('touch-pad');
      if (!pad) return;
      const on = touchPadWanted() && onMapFree();
      pad.classList.toggle('on', !!on);
      if (!on) { clearInterval(padTimer); padTimer = null; }
    }
    (function setupPad() {
      const pad = document.getElementById('touch-pad');
      if (!pad) return;
      const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      const release = () => { clearInterval(padTimer); padTimer = null; pad.querySelectorAll('.held').forEach(b => b.classList.remove('held')); };
      pad.addEventListener('pointerdown', (e) => {
        const b = e.target.closest('[data-pad]');
        if (!b) return;
        e.preventDefault();
        stopWalk(); release();
        b.classList.add('held');
        const d = DIRS[b.getAttribute('data-pad')];
        movePlayer(d[0], d[1]);
        padTimer = setInterval(() => { if (onMapFree()) movePlayer(d[0], d[1]); else release(); }, 170);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => pad.addEventListener(ev, release));
      pad.addEventListener('contextmenu', (e) => e.preventDefault());
    })();
    /** Tap / click a tile: walk there along the shortest free path (an NPC on the way end-point is bumped, which starts the talk). */
    function walkTo(tx, ty) {
      const scene = PROJECT.scenes.find(s => s.id === state.sceneId);
      if (!scene || !onMapFree()) return;
      const W = scene.gridWidth, H = scene.gridHeight;
      const target = scene.npcs.find(n => n.x === tx && n.y === ty);
      if (!target && cellBlocked(scene, tx, ty)) return;
      const sx = state.player.x, sy = state.player.y;
      const prev = new Map([[sx + ',' + sy, null]]);
      const queue = [[sx, sy]];
      let found = null;
      while (queue.length && !found) {
        const [x, y] = queue.shift();
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx = x + dx, ny = y + dy, id = nx + ',' + ny;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || prev.has(id)) continue;
          if (nx === tx && ny === ty) { prev.set(id, [x, y, dx, dy]); found = id; break; }
          if (cellBlocked(scene, nx, ny) || scene.npcs.some(n => n.x === nx && n.y === ny)) continue;
          prev.set(id, [x, y, dx, dy]);
          queue.push([nx, ny]);
        }
      }
      if (!found) return;
      const steps = [];
      for (let c = found; prev.get(c); ) { const p = prev.get(c); steps.unshift([p[2], p[3]]); c = p[0] + ',' + p[1]; }
      stopWalk();
      const sceneId = state.sceneId;
      walkTimer = setInterval(() => {
        const st = steps.shift();
        if (!st || !onMapFree() || state.sceneId !== sceneId) { stopWalk(); return; }
        const bx = state.player.x, by = state.player.y;
        movePlayer(st[0], st[1]);
        if (state.player.x === bx && state.player.y === by) stopWalk(); // bumped into something / started a talk
      }, 150);
    }
    document.addEventListener('click', (e) => {
      const el = e.target.closest && e.target.closest('[data-tx]');
      if (!el || e.target.closest('[data-action],[data-act]')) return; // NPCs and buttons have their own handlers
      walkTo(Number(el.getAttribute('data-tx')), Number(el.getAttribute('data-ty')));
    });
    window.addEventListener('keydown', (e) => { if (/^Arrow/.test(e.key)) stopWalk(); }, true);
    // Mobile browsers start audio only after a touch, and keep playing in the background unless we pause it.
    document.addEventListener('pointerdown', function unlockAudio() {
      try { const ctx = getAudioCtx(); if (ctx && ctx.state === 'suspended') ctx.resume(); if (customAudio && !muted && customAudio.paused) customAudio.play().catch(() => {}); } catch {}
    }, { passive: true });
    document.addEventListener('visibilitychange', () => {
      try {
        if (document.hidden) { if (audioCtx) audioCtx.suspend(); if (customAudio) customAudio.pause(); if (window.__vnVoice) window.__vnVoice.pause(); }
        else { if (audioCtx) audioCtx.resume(); if (customAudio && !muted) customAudio.play().catch(() => {}); }
      } catch {}
    });
    // ── platform bridge: desktop (Electron / Steam), app (phone app shell), web (browser, itch.io, home-screen PWA) ──
    const PLATFORM = window.indieForgeRuntime ? 'desktop'
      : (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) ? 'app' : 'web';
    document.documentElement.setAttribute('data-platform', PLATFORM);
    /** Back gesture / Android back button: close what is open, else open the pause menu. false = nothing to close (leave). */
    function handleBack() {
      if (state.onTitle && !state.settingsOpen && (state.aboutText === null || state.aboutText === undefined) && !state.confirm) return false;
      if (state.confirm || state.settingsOpen || (state.aboutText !== null && state.aboutText !== undefined) || state.overlay || state.paused) { padKey('Escape'); return true; }
      if (UI.pauseEnabled) { padKey('Escape'); return true; }
      return false;
    }
    window.__ifBack = handleBack;
    if (PLATFORM === 'web') {
      // A history entry of our own: the phone's back button pops it and we turn that into "close / pause" instead of leaving.
      let armed = false;
      const arm = () => { if (!armed && !state.onTitle) { armed = true; try { history.pushState({ ifGame: 1 }, ''); } catch {} } };
      document.addEventListener('pointerdown', arm, { passive: true });
      window.addEventListener('popstate', () => { armed = false; if (handleBack()) arm(); });
      // Ask the browser to keep this site's storage (saves) even when the phone is low on space.
      document.addEventListener('pointerdown', function keepSaves() {
        document.removeEventListener('pointerdown', keepSaves);
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch {}
      }, { passive: true });
    }
    // ── display: fullscreen (F11 / Alt+Enter / settings) ──
    let isFs = false;
    function syncFs() {
      const rt = window.indieForgeRuntime;
      if (rt && rt.isFullscreen) rt.isFullscreen().then(v => { if (v !== isFs) { isFs = !!v; render(); } }).catch(() => {});
      else { const v = !!document.fullscreenElement; if (v !== isFs) { isFs = v; render(); } }
    }
    function toggleFullscreen() {
      const rt = window.indieForgeRuntime;
      if (rt && rt.setFullscreen) rt.setFullscreen(!isFs).then(v => { isFs = !!v; render(); }).catch(() => {});
      else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    }
    document.addEventListener('fullscreenchange', syncFs);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F11' || (e.key === 'Enter' && e.altKey)) { e.preventDefault(); e.stopImmediatePropagation(); toggleFullscreen(); }
    }, true);
    let resizeT = null;
    window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { syncFs(); if (!state.onTitle) render(); }, 120); });
    setTimeout(syncFs, 300);

    // ── gamepad (XInput / standard mapping) ──
    const PAD = { prev: [], held: {}, focus: -1, lastMove: 0 };
    function padKey(k, extra) { window.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true }, extra || {}))); }
    function padTargets() {
      const sel = '#stage button, #stage [data-act], #stage [data-action], #logic-host button, #logic-host [data-cmd], #logic-host .ifl-enemy';
      return [...document.querySelectorAll(sel)].filter(el => {
        const a = el.getAttribute('data-act') || '';
        if (a === 'advance' || a === 'noop' || a.indexOf('qm-') === 0 || el.closest('.vnk-qm') || el.closest('.ifl-hud')) return false;
        if (el.closest('#stage') && el.getAttribute('data-action') === 'npc') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
      });
    }
    function menuMode() {
      const busy = LOGIC && LOGIC.busy;
      if (state.confirm) return true;
      const freeRoam = !state.onTitle && !state.paused && !state.overlay && !state.settingsOpen && !state.nodeId && !busy && GENRE() === 'topdown-rpg';
      if (freeRoam) return false;
      const node = state.nodeId ? PROJECT.plotNodes.find(n => n.id === state.nodeId) : null;
      if (node && !state.paused && !state.overlay && !state.settingsOpen && !busy && node.type !== 'choice' && node.type !== 'ending') return false;
      return true;
    }
    function paintFocus(list) {
      document.querySelectorAll('.gp-focus').forEach(el => el.classList.remove('gp-focus'));
      if (PAD.focus >= 0 && list[PAD.focus]) list[PAD.focus].classList.add('gp-focus');
    }
    function padLoop(ts) {
      requestAnimationFrame(padLoop);
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = [...pads].find(p => p && p.connected);
      if (!gp) return;
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const dir = b(12) || ay < -0.55 ? 'up' : b(13) || ay > 0.55 ? 'down' : b(14) || ax < -0.55 ? 'left' : b(15) || ax > 0.55 ? 'right' : '';
      const pressed = (i) => b(i) && !PAD.prev[i];
      const menu = menuMode();
      const list = menu ? padTargets() : [];
      if (dir && ts - PAD.lastMove > (PAD.held.dir === dir ? 150 : 0)) {
        PAD.lastMove = ts;
        if (menu && list.length) {
          const step = dir === 'up' || dir === 'left' ? -1 : 1;
          PAD.focus = PAD.focus < 0 ? 0 : (PAD.focus + step + list.length) % list.length;
          paintFocus(list);
        } else if (!menu) {
          padKey(dir === 'up' ? 'ArrowUp' : dir === 'down' ? 'ArrowDown' : dir === 'left' ? 'ArrowLeft' : 'ArrowRight');
        }
      }
      PAD.held.dir = dir;
      if (menu && PAD.focus >= list.length) PAD.focus = list.length ? 0 : -1;
      if (pressed(0)) {
        if (menu && list.length) { const el = list[Math.max(0, PAD.focus)]; if (!el.closest('[data-gs-panel]')) { PAD.focus = -1; paintFocus([]); } el.click(); if (PAD.focus >= 0) setTimeout(() => paintFocus(padTargets()), 0); }
        else if (state.nodeId) { const i = document.querySelector('#stage input[data-vnk-input]'); if (i) submitInput(i.value); else vnAdvance(); }
      }
      if (pressed(1) || pressed(9)) { PAD.focus = -1; padKey('Escape'); }
      if (pressed(2) || pressed(3)) padKey('i');
      PAD.prev = gp.buttons.map(x => x.pressed);
    }
    window.addEventListener('gamepadconnected', () => showToast('🎮'));
    requestAnimationFrame(padLoop);

    applyGS();
    restartGame();
    if (typeof window !== 'undefined' && window.indieForgeRuntime && typeof window.indieForgeRuntime.loadFromDisk === 'function') {
      window.indieForgeRuntime.loadFromDisk().then((raw) => {
        if (!raw) return;
        let d = null;
        try { d = JSON.parse(raw); } catch { return; }
        const localT = Number(localStorage.getItem(DISK_T_KEY) || 0);
        if (d && d.envelope) {
          const newer = Number(d.t || 0) > localT;
          const put = (k, v) => { if (v == null) return; try { if (newer || !localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v)); } catch {} };
          put(SAVE_KEY, d.auto); put(SLOTS_KEY, d.slots); put(QUICK_KEY, d.quick); put(GS_KEY, d.settings); put(ENDINGS_KEY, d.endings); put(READ_KEY, d.read); put(PERSIST_KEY, d.persist);
          if (newer) { try { localStorage.setItem(DISK_T_KEY, String(d.t)); } catch {} }
          GS = Object.assign({}, GS_DEF, readJson(GS_KEY, {}));
          READ.clear(); readJson(READ_KEY, []).forEach(x => READ.add(x));
          applyGS();
        } else if (d && !localStorage.getItem(SAVE_KEY)) {
          try { localStorage.setItem(SAVE_KEY, raw); } catch {}
        }
        if (state.onTitle) render();
      }).catch(() => {});
    }
  </script>
</body>
</html>`;
}
