import React, { useEffect, useState } from 'react';
import {
  Film,
  Map as MapIcon,
  Music,
  Play,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { GameProject, MusicTrack } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { audioEngine } from '../utils/audioEngine';
import { pickAudioAsset } from '../utils/ipcBridge';

interface MusicEditorProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
}

export const MusicEditor: React.FC<MusicEditorProps> = ({
  project,
  t,
  onUpdateProject,
}) => {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [volume, setVolume] = useState<number>(0.35);

  useEffect(() => {
    return () => {
      audioEngine.stop();
    };
  }, []);

  const togglePreview = (track: MusicTrack) => {
    if (playingId === track.id) {
      audioEngine.stop();
      setPlayingId(null);
    } else {
      audioEngine.setMuted(false);
      audioEngine.setVolume(volume);
      audioEngine.playTrack(track);
      setPlayingId(track.id);
    }
  };

  const handleImportAudio = async () => {
    const res = await pickAudioAsset();
    if (res.ok && res.dataUrl) {
      const cleanName = (res.fileName || 'Custom Track').replace(/\.[^.]+$/, '');
      const newTrack: MusicTrack = {
        id: `bgm_custom_${Date.now()}`,
        name: cleanName,
        source: 'custom',
        customAudioDataUrl: res.dataUrl,
        description: `Imported audio (${res.fileName || 'custom'})`,
      };
      onUpdateProject((prev) => ({
        ...prev,
        musicTracks: [...prev.musicTracks, newTrack],
      }));
    }
  };

  const deleteCustomTrack = (id: string) => {
    if (playingId === id) {
      audioEngine.stop();
      setPlayingId(null);
    }
    onUpdateProject((prev) => ({
      ...prev,
      musicTracks: prev.musicTracks.filter((m) => m.id !== id),
    }));
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 bg-[#0d1117]">
      {/* Header */}
      <div className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#2ce8f5] font-semibold text-base">
            <Music className="h-5 w-5" />
            {t.musicLibraryTitle}
          </div>
          <p className="text-xs text-slate-300">{t.musicAssignHint}</p>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-2 text-xs">
            <Volume2 className="h-4 w-4 text-[#63c74d]" />
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                audioEngine.setVolume(v);
              }}
              className="w-24 accent-[#63c74d]"
            />
          </div>

          <button
            onClick={handleImportAudio}
            className="inline-flex items-center gap-2 rounded-xl bg-[#63c74d] px-4 py-2.5 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            {t.importAudioBtn}
          </button>
        </div>
      </div>

      {/* Music Tracks Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {project.musicTracks.map((track) => {
          const isPlaying = playingId === track.id;
          return (
            <div
              key={track.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                isPlaying
                  ? 'border-[#63c74d] bg-[#63c74d]/10'
                  : 'border-[#242d3d] bg-[#121722]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{track.name}</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                    {track.source === 'custom' ? t.musicCustomAudio : `${track.bpm || 90} BPM`}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{track.description}</p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#242d3d]">
                <button
                  onClick={() => togglePreview(track)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    isPlaying
                      ? 'bg-rose-500 text-white'
                      : 'bg-white/10 text-white hover:bg-white/15'
                  }`}
                >
                  {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlaying ? t.btnStop : t.btnPlay}
                </button>

                {track.source === 'custom' && (
                  <button
                    onClick={() => deleteCustomTrack(track.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Music Assignment Matrix (Episodes/Maps + Cutscenes + Title) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <MapIcon className="h-4 w-4 text-[#2ce8f5]" />
            {t.musicEpisodesTitle}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3">
            <span className="text-xs font-medium text-amber-200">{t.titleMusicLabel}</span>
            <select
              value={project.titleMusicTrackId || ''}
              onChange={(e) =>
                onUpdateProject((p) => ({
                  ...p,
                  titleMusicTrackId: e.target.value || undefined,
                }))
              }
              className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="">{t.noMusic}</option>
              {project.musicTracks.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {project.scenes.map((scene) => (
            <div
              key={scene.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3"
            >
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">{scene.name}</div>
                <div className="truncate text-[11px] text-slate-400">{scene.description}</div>
              </div>
              <select
                value={scene.musicTrackId || ''}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    scenes: prev.scenes.map((s) =>
                      s.id === scene.id ? { ...s, musicTrackId: e.target.value || undefined } : s,
                    ),
                  }))
                }
                className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-white shrink-0"
              >
                <option value="">{t.noMusic}</option>
                {project.musicTracks.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Film className="h-4 w-4 text-amber-400" />
            {t.musicCutscenesTitle}
          </div>

          {project.cutscenes.length === 0 ? (
            <p className="text-xs text-slate-400">{t.musicNoCutscenes}</p>
          ) : (
            project.cutscenes.map((cut) => (
              <div
                key={cut.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">{cut.title}</div>
                  <div className="truncate text-[11px] text-slate-400">
                    {cut.frames.length} {t.cutsceneShotsUnit}
                  </div>
                </div>
                <select
                  value={cut.musicTrackId || ''}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      cutscenes: prev.cutscenes.map((c) =>
                        c.id === cut.id ? { ...c, musicTrackId: e.target.value || undefined } : c,
                      ),
                    }))
                  }
                  className="rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-xs text-white shrink-0"
                >
                  <option value="">{t.noMusic}</option>
                  {project.musicTracks.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
};
