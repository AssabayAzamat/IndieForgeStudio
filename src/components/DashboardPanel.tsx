import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FolderOpen,
  HardDrive,
  ImagePlus,
  Music,
  Play,
  ShieldCheck,
  Trash2,
  Variable,
} from 'lucide-react';
import type { GameGenre, GameProject, LanguageCode, StudioTab } from '../types/game';
import type { SystemSpecs } from '../types/electron';
import { LANGUAGE_OPTIONS, type TranslationStrings } from '../i18n/translations';
import { SceneBackdrop } from './SceneBackdrop';
import { validateProject } from '../utils/projectValidation';
import {
  formatBytes,
  type HardwarePerformanceMode,
  type HardwareProfile,
} from '../utils/hardwareProfile';
import { isElectronEnv, openLocalWorkspaceFolder, pickImageAsset } from '../utils/ipcBridge';
import { resolveEffectiveUI } from '../utils/uiTheme';
import { tl } from '../i18n/extra';
import { GS_WORDS } from '../utils/gameSettings';
import { getUiLang } from '../i18n/extra';

interface DashboardPanelProps {
  project: GameProject;
  t: TranslationStrings;
  systemSpecs?: SystemSpecs | null;
  hardwareProfile: HardwareProfile;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
  onNavigate: (tab: StudioTab, nodeId?: string) => void;
}

export const DashboardPanel: React.FC<DashboardPanelProps> = ({
  project,
  t,
  systemSpecs,
  hardwareProfile,
  onUpdateProject,
  onNavigate,
}) => {
  const issues = validateProject(project, t).filter((i) => !i.release);
  const coverScene =
    project.scenes.find((s) => s.id === (project.titleBgSceneId || project.startingSceneId)) ||
    project.scenes[0];
  const gameLogo = project.uiSettings?.customLogoDataUrl;

  const handlePickGameLogo = async () => {
    const res = await pickImageAsset();
    if (!res.ok || !res.dataUrl) return;
    onUpdateProject((p) => ({
      ...p,
      uiSettings: {
        ...resolveEffectiveUI(p),
        customLogoDataUrl: res.dataUrl,
      },
    }));
  };

  const handleClearGameLogo = () => {
    onUpdateProject((p) => ({
      ...p,
      uiSettings: {
        ...resolveEffectiveUI(p),
        customLogoDataUrl: undefined,
      },
    }));
  };

  const fontPreviewClass =
    project.fontStyle === 'serif'
      ? 'font-serif'
      : project.fontStyle === 'mono'
      ? 'font-mono'
      : 'font-sans';

  return (
    <div className="h-full overflow-y-auto p-5 bg-[#0d1117]">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 max-w-[1440px] mx-auto">
        {/* Left 8 Columns: Title Screen Settings + Game Settings + Variables Table */}
        <div className="xl:col-span-8 space-y-5">
          <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#242d3d] pb-3">
              <h2 className="text-sm font-bold text-white">{t.gameIdentityTitle}</h2>
              <span className="text-[11px] text-slate-400">
                {project.resolution || '1920x1080'} •{' '}
                {project.genre === 'topdown-rpg' ? t.modeTopDownRpg : t.modeVisualNovel}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <label className="space-y-1 text-xs">
                <span className="text-slate-300 font-medium">{t.gameTitleLabel}</span>
                <input
                  type="text"
                  value={project.title}
                  onChange={(e) => onUpdateProject((p) => ({ ...p, title: e.target.value }))}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-300 font-medium">{t.authorLabel}</span>
                <input
                  type="text"
                  value={project.author}
                  onChange={(e) => onUpdateProject((p) => ({ ...p, author: e.target.value }))}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-sm text-white"
                />
              </label>

              <label className="space-y-1 text-xs md:col-span-2">
                <span className="text-slate-300 font-medium">{t.taglineLabel}</span>
                <input
                  type="text"
                  value={project.subtitle}
                  onChange={(e) => onUpdateProject((p) => ({ ...p, subtitle: e.target.value }))}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-sm text-white"
                />
              </label>

              {/* Game Logo / Icon Picker right on Home/Dashboard */}
              <div className="md:col-span-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-12 w-12 rounded-xl border border-[#242d3d] bg-[#131823] flex items-center justify-center overflow-hidden shrink-0">
                    {gameLogo ? (
                      <img src={gameLogo} alt="Game Logo" className="h-full w-full object-contain p-1" />
                    ) : (
                      <ImagePlus className="h-5 w-5 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{t.gameLogoLabel}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      PNG / WebP / SVG • {project.title}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handlePickGameLogo}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#2ce8f5]/45 bg-[#2ce8f5]/15 px-3 py-1.5 text-xs font-semibold text-[#2ce8f5] hover:bg-[#2ce8f5]/25 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {gameLogo ? t.changeLogoBtn : t.uploadLogoBtn}
                  </button>
                  {gameLogo && (
                    <button
                      onClick={handleClearGameLogo}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.removeLogoBtn}
                    </button>
                  )}
                </div>
              </div>

              <label className="space-y-1 text-xs">
                <span className="text-slate-300 font-medium">{t.gameplayModeLabel}</span>
                <select
                  value={project.genre}
                  onChange={(e) =>
                    onUpdateProject((p) => ({ ...p, genre: e.target.value as GameGenre }))
                  }
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white"
                >
                  <option value="visual-novel">{t.modeVisualNovel}</option>
                  <option value="topdown-rpg">{t.modeTopDownRpg}</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-300 font-medium">{t.startingSceneLabel}</span>
                <select
                  value={project.startingSceneId}
                  onChange={(e) =>
                    onUpdateProject((p) => ({ ...p, startingSceneId: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white"
                >
                  {project.scenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-300 font-medium">{t.titleCoverLabel}</span>
                <select
                  value={project.titleBgSceneId || project.startingSceneId}
                  onChange={(e) =>
                    onUpdateProject((p) => ({ ...p, titleBgSceneId: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white"
                >
                  {project.scenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="flex items-center gap-1.5 text-[#63c74d] font-medium">
                  <Music className="h-3.5 w-3.5" />
                  {t.titleMusicLabel}
                </span>
                <select
                  value={project.titleMusicTrackId || ''}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      titleMusicTrackId: e.target.value || undefined,
                    }))
                  }
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white"
                >
                  <option value="">{t.noMusic}</option>
                  {project.musicTracks.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>

              {/* UI & Game Settings */}
              <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#242d3d]">
                <label className="space-y-1 text-xs">
                  <span className="text-slate-400">{t.resolutionLabel}</span>
                  <select
                    value={project.resolution || '1920x1080'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        resolution: e.target.value as '1920x1080' | '1280x720',
                      }))
                    }
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="1920x1080">1920×1080 (16:9)</option>
                    <option value="1280x720">1280×720 (HD)</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-400">{t.fontStyleLabel}</span>
                  <select
                    value={project.fontStyle || 'sans'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        fontStyle: e.target.value as 'sans' | 'serif' | 'mono',
                      }))
                    }
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="sans">Modern Sans</option>
                    <option value="serif">Story Serif</option>
                    <option value="mono">Retro Pixel Mono</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-400">{t.textSpeedLabel}</span>
                  <select
                    value={project.textSpeed || 'normal'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        textSpeed: e.target.value as 'slow' | 'normal' | 'fast',
                      }))
                    }
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="slow">{tl('Медленно', 'Slow')}</option>
                    <option value="normal">{tl('Обычно', 'Normal')}</option>
                    <option value="fast">{tl('Быстро', 'Fast')}</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-400" title={tl('На этом языке написан текст игры. Язык кнопок редактора меняется глобусом в шапке.', 'The language your game text is written in. The editor’s own language is the globe in the header.')}>{t.gameLanguageLabel} <span className="text-slate-600">{tl('(не язык редактора)', '(not the editor language)')}</span></span>
                  <select
                    value={project.gameLanguage || 'ru'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({
                        ...p,
                        gameLanguage: e.target.value as LanguageCode,
                      }))
                    }
                    className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white"
                  >
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.native}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span>{t.dialogueColorLabel}:</span>
                  <input
                    type="color"
                    value={project.dialogueBoxColor || '#090d18'}
                    onChange={(e) =>
                      onUpdateProject((p) => ({ ...p, dialogueBoxColor: e.target.value }))
                    }
                    className="h-6 w-9 rounded border border-[#242d3d] cursor-pointer bg-transparent"
                  />
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={project.autoSaveEnabled ?? true}
                    onChange={(e) =>
                      onUpdateProject((p) => ({ ...p, autoSaveEnabled: e.target.checked }))
                    }
                  />
                  {t.autoSaveLabel}
                </label>
              </div>
            </div>
          </section>

          {/* On-Premise PC Hardware & Local Disk Workspace */}
          <details data-hw="" className="rounded-2xl border border-[#242d3d] bg-[#121722] px-5 py-4 [&[open]>summary]:mb-4 [&[open]>summary]:border-b [&[open]>summary]:pb-3 space-y-4">
            <summary className="list-none cursor-pointer flex flex-wrap items-center justify-between gap-3 border-[#242d3d]">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#2ce8f5]" />
                <h2 className="text-sm font-bold text-white">{t.hardwarePanelTitle}</h2>
                <span className="text-[10px] text-slate-500">{tl('— для опытных, нажмите чтобы открыть', '— advanced, click to open')}</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#63c74d]/15 border border-[#63c74d]/35 px-2.5 py-0.5 text-[11px] font-bold text-[#63c74d]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t.onPremiseBadge}
              </span>
            </summary>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-1">
                <div className="text-[10px] uppercase text-slate-400">{t.cpuLabel}</div>
                <div className="font-semibold text-white truncate" title={systemSpecs?.cpuModel}>
                  {systemSpecs?.cpuCores || navigator.hardwareConcurrency || 4} {tl('ядер', 'Cores')}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {systemSpecs?.cpuModel || 'Local CPU'}
                </div>
              </div>

              <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-1">
                <div className="text-[10px] uppercase text-slate-400">{t.ramLabel}</div>
                <div className="font-semibold text-[#2ce8f5]">
                  {systemSpecs
                    ? `${(systemSpecs.freeRamMb / 1024).toFixed(1)} / ${(systemSpecs.totalRamMb / 1024).toFixed(1)} GB`
                    : `${hardwareProfile.tier.toUpperCase()}`}
                </div>
                <div className="text-[10px] text-slate-500">{systemSpecs?.arch || 'x64'}</div>
              </div>

              <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-1">
                <div className="text-[10px] uppercase text-slate-400">{t.projectSizeLabel}</div>
                <div className="font-semibold text-[#fee761]">
                  {formatBytes(new Blob([JSON.stringify(project)]).size)}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {isElectronEnv() ? tl('Локальный диск SSD', 'Local Disk SSD') : tl('Локальная память', 'Local Memory')}
                </div>
              </div>

              <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-1">
                <div className="text-[10px] uppercase text-slate-400">{t.undoLimitLabel}</div>
                <div className="font-semibold text-[#63c74d]">
                  {hardwareProfile.maxUndoSteps}
                </div>
                <div className="text-[10px] text-slate-500">
                  {hardwareProfile.autosaveDebounceMs}ms • FX {hardwareProfile.maxWeatherParticles}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs">
                <span className="text-slate-300 font-medium">{t.perfModeLabel}:</span>
                <select
                  value={project.performanceMode || 'auto'}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      performanceMode: e.target.value as HardwarePerformanceMode,
                    }))
                  }
                  className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-white"
                >
                  {(['auto', 'eco', 'balanced', 'ultra'] as const).map((m) => (
                    <option key={m} value={m}>
                      {t.perfModes[m]}
                    </option>
                  ))}
                </select>
              </label>

              {isElectronEnv() && (
                <button
                  onClick={() => openLocalWorkspaceFolder()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#2ce8f5]" />
                  {t.openWorkspaceBtn}
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-[11px] text-slate-300">
              {t.steamSysReqText}
            </div>
            {systemSpecs?.dataDir && (
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 truncate">
                <HardDrive className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{systemSpecs.dataDir}</span>
              </div>
            )}
          </details>

          {/* Compact Summary Link to Items & Story Flags (no duplicate table) */}
          <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-[#feae34]/15 border border-[#feae34]/30 p-2.5">
                <Variable className="h-5 w-5 text-[#feae34]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">{t.navItems}</h2>
                <p className="text-xs text-slate-400">
                  {t.flagsTitle}: {project.variables.length} • {t.itemsCatalogTitle}:{' '}
                  {(project.items || []).length}
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('items')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0099db] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              {t.navItems}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        </div>

        {/* Right 4 Columns: Live Title Screen Preview + Project Validator */}
        <div className="xl:col-span-4 space-y-5">
          {/* Live Title Screen Preview */}
          <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#2ce8f5]">
                {t.titlePreviewTitle}
              </h2>
              <span className="text-[10px] text-slate-400">16:9</span>
            </div>

            <div
              className={`relative aspect-video w-full rounded-xl overflow-hidden border border-[#242d3d] flex flex-col items-center justify-center p-4 text-center ${fontPreviewClass}`}
            >
              {coverScene && <SceneBackdrop scene={coverScene} className="absolute inset-0 h-full w-full" />}
              <div className="relative z-10 rounded-xl bg-slate-950/65 backdrop-blur-sm px-5 py-4 border border-white/10 space-y-2 max-w-[90%]">
                {gameLogo && (
                  <img
                    src={gameLogo}
                    alt="Game Logo"
                    className="h-12 mx-auto object-contain drop-shadow-lg"
                  />
                )}
                <div className="text-[10px] uppercase tracking-widest text-[#2ce8f5]">
                  {project.author}
                </div>
                <div className="text-lg font-extrabold text-white leading-tight">
                  {project.title}
                </div>
                <div className="text-[11px] text-slate-300 line-clamp-2">{project.subtitle}</div>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#2ce8f5] px-3 py-1 text-[11px] font-bold text-slate-950">
                    <Play className="h-3 w-3 fill-current" />
                    {t.btnNewGame}
                  </span>
                  {project.autoSaveEnabled !== false && (
                    <span className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] text-white">
                      {GS_WORDS.continueGame[getUiLang()] || GS_WORDS.continueGame.en}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Project Validation & Real Errors */}
          <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                {t.valTitle}
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  issues.length === 0
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-[#feae34]/20 text-[#fee761]'
                }`}
              >
                {issues.length}
              </span>
            </div>

            {issues.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {t.valAllGood}
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {issues.map((issue) => (
                  <button
                    key={issue.id}
                    onClick={() => onNavigate(issue.targetTab, issue.nodeId)}
                    className={`w-full text-left rounded-xl border p-2.5 flex items-start gap-2 text-xs transition cursor-pointer ${
                      issue.severity === 'error'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                        : 'border-[#feae34]/40 bg-[#feae34]/10 text-[#fee761] hover:bg-[#feae34]/20'
                    }`}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>{issue.message}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
