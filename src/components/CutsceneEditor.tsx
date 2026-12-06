import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clapperboard,
  Film,
  ImagePlus,
  Music,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  CameraEffect,
  CharacterExpression,
  Cutscene,
  CutsceneFrame,
  GameProject,
} from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { SceneBackdrop } from './SceneBackdrop';
import { CharacterAvatar } from './CharacterAvatar';
import { pickImageAsset } from '../utils/ipcBridge';
import { audioEngine } from '../utils/audioEngine';

interface CutsceneEditorProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
}

const CAMERA_EFFECT_KEYS: CameraEffect[] = ['none', 'zoom-in', 'pan-left', 'pan-right', 'fade', 'shake'];

export function getCameraClass(effect: CameraEffect): string {
  switch (effect) {
    case 'zoom-in':
      return 'scale-110 transition-transform duration-[3000ms] ease-out';
    case 'pan-left':
      return '-translate-x-4 scale-105 transition-transform duration-[3000ms] ease-in-out';
    case 'pan-right':
      return 'translate-x-4 scale-105 transition-transform duration-[3000ms] ease-in-out';
    case 'fade':
      return 'opacity-90 transition-opacity duration-1000';
    case 'shake':
      return 'animate-pulse';
    default:
      return '';
  }
}

export const CutsceneEditor: React.FC<CutsceneEditorProps> = ({
  project,
  t,
  onUpdateProject,
}) => {
  const [selectedId, setSelectedId] = useState<string>(project.cutscenes[0]?.id || '');
  const [selectedFrameIdx, setSelectedFrameIdx] = useState<number>(0);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  const selected = project.cutscenes.find((c) => c.id === selectedId) || project.cutscenes[0];
  const activeFrame = selected?.frames[selectedFrameIdx] || selected?.frames[0];

  useEffect(() => {
    return () => {
      audioEngine.stop();
    };
  }, []);

  useEffect(() => {
    if (!isPlayingPreview || !selected) return;
    const frame = selected.frames[selectedFrameIdx];
    if (!frame) {
      setIsPlayingPreview(false);
      audioEngine.stop();
      return;
    }

    const timer = window.setTimeout(() => {
      if (selectedFrameIdx + 1 < selected.frames.length) {
        setSelectedFrameIdx((i) => i + 1);
      } else {
        setIsPlayingPreview(false);
        audioEngine.stop();
      }
    }, Math.max(1, frame.durationSec || 3) * 1000);

    return () => window.clearTimeout(timer);
  }, [isPlayingPreview, selected, selectedFrameIdx]);

  const updateCutscene = (patch: Partial<Cutscene>) => {
    if (!selected) return;
    onUpdateProject((prev) => ({
      ...prev,
      cutscenes: prev.cutscenes.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)),
    }));
  };

  const updateFrame = (frameId: string, patch: Partial<CutsceneFrame>) => {
    if (!selected) return;
    updateCutscene({
      frames: selected.frames.map((f) => (f.id === frameId ? { ...f, ...patch } : f)),
    });
  };

  const addCutscene = () => {
    const newCutscene: Cutscene = {
      id: `cut_${Date.now()}`,
      title: `${t.locCatCutscene} #${project.cutscenes.length + 1}`,
      description: t.cutsceneSubDesc,
      musicTrackId: project.musicTracks[0]?.id,
      frames: [
        {
          id: `frame_${Date.now()}`,
          sceneId: project.scenes[0]?.id,
          expression: 'neutral',
          caption: '',
          cameraEffect: 'zoom-in',
          durationSec: 4,
        },
      ],
    };
    onUpdateProject((prev) => ({
      ...prev,
      cutscenes: [...prev.cutscenes, newCutscene],
    }));
    setSelectedId(newCutscene.id);
    setSelectedFrameIdx(0);
  };

  const deleteCutscene = (id: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      cutscenes: prev.cutscenes.filter((c) => c.id !== id),
    }));
    const next = project.cutscenes.find((c) => c.id !== id);
    setSelectedId(next?.id || '');
    setSelectedFrameIdx(0);
  };

  const addFrame = () => {
    if (!selected) return;
    const newFrame: CutsceneFrame = {
      id: `frame_${Date.now()}`,
      sceneId: project.scenes[0]?.id,
      characterId: project.characters[0]?.id,
      expression: 'neutral',
      caption: t.cutsceneNextCaption,
      cameraEffect: 'pan-right',
      durationSec: 3,
    };
    updateCutscene({ frames: [...selected.frames, newFrame] });
    setSelectedFrameIdx(selected.frames.length);
  };

  const moveFrame = (idx: number, dir: -1 | 1) => {
    if (!selected) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= selected.frames.length) return;
    const copy = [...selected.frames];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    updateCutscene({ frames: copy });
    setSelectedFrameIdx(nextIdx);
  };

  const removeFrame = (idx: number) => {
    if (!selected || selected.frames.length <= 1) return;
    const copy = selected.frames.filter((_, i) => i !== idx);
    updateCutscene({ frames: copy });
    setSelectedFrameIdx(Math.max(0, idx - 1));
  };

  const togglePreview = () => {
    if (!selected) return;
    if (isPlayingPreview) {
      setIsPlayingPreview(false);
      audioEngine.stop();
    } else {
      setSelectedFrameIdx(0);
      setIsPlayingPreview(true);
      const track = project.musicTracks.find((m) => m.id === selected.musicTrackId);
      audioEngine.playTrack(track || null);
    }
  };

  const handleUploadFrameImage = async () => {
    if (!activeFrame) return;
    const res = await pickImageAsset();
    if (res.ok && res.dataUrl) {
      updateFrame(activeFrame.id, { customImageDataUrl: res.dataUrl });
    }
  };

  const frameScene = activeFrame?.sceneId
    ? project.scenes.find((s) => s.id === activeFrame.sceneId)
    : project.scenes[0];
  const frameChar = activeFrame?.characterId
    ? project.characters.find((c) => c.id === activeFrame.characterId)
    : undefined;

  return (
    <div className="h-full grid grid-cols-12 overflow-hidden bg-[#0d1117]">
      {/* Cutscenes List */}
      <aside className="col-span-12 md:col-span-3 border-r border-[#242d3d] bg-[#121722] p-4 flex flex-col gap-3 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              {t.cutscenesTitle} ({project.cutscenes.length})
            </h2>
            <p className="text-[11px] text-slate-400">{t.cutsceneSubDesc}</p>
          </div>
          <button
            onClick={addCutscene}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0099db] px-2.5 py-1.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.btnAdd}
          </button>
        </div>

        <div className="space-y-2">
          {project.cutscenes.map((cut) => {
            const active = cut.id === selected?.id;
            return (
              <div
                key={cut.id}
                onClick={() => {
                  setSelectedId(cut.id);
                  setSelectedFrameIdx(0);
                  setIsPlayingPreview(false);
                  audioEngine.stop();
                }}
                className={`group rounded-xl border p-3 transition cursor-pointer ${
                  active
                    ? 'border-[#2ce8f5] bg-[#182334]'
                    : 'border-[#242d3d] bg-[#0b0f17] hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Film className="h-4 w-4 text-amber-400 shrink-0" />
                    <span className="truncate text-xs font-semibold text-white">{cut.title}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteCutscene(cut.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  {cut.frames.length} {t.cutsceneShotsUnit}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Center Cinematic Preview & Shot Timeline */}
      {selected && activeFrame ? (
        <>
          <section className="col-span-12 md:col-span-6 border-r border-[#242d3d] p-5 flex flex-col gap-4 overflow-y-auto bg-[#0d1117]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <Clapperboard className="h-4 w-4" />
                {selected.title}
              </div>
              <button
                onClick={togglePreview}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer transition ${
                  isPlayingPreview
                    ? 'bg-rose-500 text-white'
                    : 'bg-[#63c74d] text-slate-950 hover:brightness-110'
                }`}
              >
                {isPlayingPreview ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlayingPreview ? t.btnStop : t.previewCutscene}
              </button>
            </div>

            {/* Letterboxed 16:9 Cinema Stage */}
            <div className="relative aspect-video w-full rounded-2xl border border-[#242d3d] bg-black overflow-hidden shadow-2xl">
              {/* Top & Bottom Cinema Letterbox Bars */}
              <div className="absolute top-0 left-0 right-0 h-6 bg-black/95 z-20 flex items-center px-3 justify-between text-[10px] tracking-widest text-amber-300/80 font-semibold">
                <span>{t.cutsceneBadge}</span>
                <span>
                  {t.cutsceneShotLabel} {selectedFrameIdx + 1} / {selected.frames.length}
                </span>
              </div>
              <div className="absolute bottom-0 left-0 right-0 h-5 bg-black/95 z-20" />

              {/* Animated Backdrop */}
              <div className={`absolute inset-0 ${getCameraClass(activeFrame.cameraEffect)}`}>
                {activeFrame.customImageDataUrl ? (
                  <img
                    src={activeFrame.customImageDataUrl}
                    alt="Cutscene shot"
                    className="h-full w-full object-cover"
                  />
                ) : frameScene ? (
                  <SceneBackdrop scene={frameScene} className="h-full w-full" />
                ) : null}
              </div>

              {/* Character & Subtitle */}
              <div className="absolute inset-x-0 bottom-7 z-10 px-6 flex items-end gap-4">
                {frameChar && (
                  <CharacterAvatar
                    character={frameChar}
                    expression={activeFrame.expression}
                    size={96}
                    className="shrink-0 drop-shadow-2xl"
                  />
                )}
                <div className="flex-1 rounded-xl bg-slate-950/85 border border-white/15 px-4 py-3 backdrop-blur-md">
                  {frameChar && (
                    <div
                      className="text-xs font-bold mb-1"
                      style={{ color: frameChar.themeColor }}
                    >
                      {frameChar.name}
                    </div>
                  )}
                  <p className="text-sm text-white leading-relaxed">{activeFrame.caption}</p>
                </div>
              </div>
            </div>

            {/* Shot Timeline */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">{t.cutsceneFrames}</span>
                <button
                  onClick={addFrame}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-white hover:bg-white/15 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.addFrame}
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {selected.frames.map((fr, idx) => (
                  <div
                    key={fr.id}
                    onClick={() => setSelectedFrameIdx(idx)}
                    className={`min-w-[140px] rounded-xl border p-2.5 cursor-pointer transition space-y-1.5 ${
                      idx === selectedFrameIdx
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-white/10 bg-slate-900/80 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-white">#{idx + 1}</span>
                      <span className="text-slate-400">{fr.durationSec}s</span>
                    </div>
                    <div className="line-clamp-2 text-[11px] text-slate-300">{fr.caption}</div>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            moveFrame(idx, -1);
                          }}
                          className="rounded bg-white/10 p-0.5 hover:bg-white/20"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            moveFrame(idx, 1);
                          }}
                          className="rounded bg-white/10 p-0.5 hover:bg-white/20"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                      {selected.frames.length > 1 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFrame(idx);
                          }}
                          className="text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Right Cutscene & Shot Inspector */}
          <aside className="col-span-12 md:col-span-3 p-5 overflow-y-auto space-y-4 bg-[#121722]">
            <h3 className="text-sm font-semibold text-white">{t.cutsceneSettingsTitle}</h3>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300">{t.cutsceneTitleLabel}</span>
              <input
                type="text"
                value={selected.title}
                onChange={(e) => updateCutscene({ title: e.target.value })}
                className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-sm text-white"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="flex items-center gap-1.5 text-slate-300">
                <Music className="h-3.5 w-3.5 text-emerald-400" />
                {t.cutsceneMusicLabel}
              </span>
              <select
                value={selected.musicTrackId || ''}
                onChange={(e) => updateCutscene({ musicTrackId: e.target.value || undefined })}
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

            <div className="border-t border-[#242d3d] pt-3 space-y-3">
              <div className="text-xs font-semibold text-amber-300">
                {t.cutsceneShotDetails} #{selectedFrameIdx + 1}
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">{t.cutsceneBackdropLabel}</span>
                <select
                  value={activeFrame.sceneId || ''}
                  onChange={(e) =>
                    updateFrame(activeFrame.id, {
                      sceneId: e.target.value,
                      customImageDataUrl: undefined,
                    })
                  }
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-2.5 py-2 text-xs text-white"
                >
                  {project.scenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <button
                onClick={handleUploadFrameImage}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#181f2e] px-3 py-2 text-xs text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {t.cutsceneUploadArt}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">{t.cutsceneCharacterLabel}</span>
                  <select
                    value={activeFrame.characterId || ''}
                    onChange={(e) =>
                      updateFrame(activeFrame.id, { characterId: e.target.value || undefined })
                    }
                    className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-2 py-2 text-xs text-white"
                  >
                    <option value="">{t.cutsceneNoneNarrator}</option>
                    {project.characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">{t.cutsceneExpressionLabel}</span>
                  <select
                    value={activeFrame.expression || 'neutral'}
                    onChange={(e) =>
                      updateFrame(activeFrame.id, {
                        expression: e.target.value as CharacterExpression,
                      })
                    }
                    className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-2 py-2 text-xs text-white"
                  >
                    {(['neutral', 'happy', 'sad', 'angry', 'surprised'] as CharacterExpression[]).map(
                      (exp) => (
                        <option key={exp} value={exp}>
                          {t.expressionNames[exp]}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">{t.cameraEffect}</span>
                  <select
                    value={activeFrame.cameraEffect}
                    onChange={(e) =>
                      updateFrame(activeFrame.id, {
                        cameraEffect: e.target.value as CameraEffect,
                      })
                    }
                    className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-2 py-2 text-xs text-white"
                  >
                    {CAMERA_EFFECT_KEYS.map((ef) => (
                      <option key={ef} value={ef}>
                        {t.cameraEffectNames[ef]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">{t.frameDuration}</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={activeFrame.durationSec}
                    onChange={(e) =>
                      updateFrame(activeFrame.id, {
                        durationSec: Math.max(1, Number(e.target.value) || 3),
                      })
                    }
                    className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-2.5 py-2 text-xs text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">{t.frameCaption}</span>
                <textarea
                  rows={3}
                  placeholder={t.cutsceneDefaultCaption}
                  value={activeFrame.caption}
                  onChange={(e) => updateFrame(activeFrame.id, { caption: e.target.value })}
                  className="w-full rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
          </aside>
        </>
      ) : (
        <div className="col-span-9 flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm text-slate-400">{t.cutsceneEmptyMsg}</p>
          <button
            onClick={addCutscene}
            className="rounded-xl bg-[#0099db] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            + {t.newCutscene}
          </button>
        </div>
      )}
    </div>
  );
};
