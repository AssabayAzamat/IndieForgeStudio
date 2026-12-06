import React, { useRef, useState } from 'react';
import { FolderOpen, ImagePlus, Music, Package, PackageOpen, Trash2, Upload } from 'lucide-react';
import type { GameAssetItem, GameProject, MusicTrack } from '../types/game';
import type { TranslationStrings } from '../i18n/translations';
import { exportZipArchive, pickAudioAsset, pickImageAsset } from '../utils/ipcBridge';
import { buildAssetPack, readAssetPack } from '../utils/assetPack';
import { tl } from '../i18n/extra';
import { slugify } from '../utils/webExport';

interface AssetsPanelProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
}

export const AssetsPanel: React.FC<AssetsPanelProps> = ({
  project,
  t,
  onUpdateProject,
}) => {
  const [targetSceneId, setTargetSceneId] = useState<string>(project.scenes[0]?.id || '');
  const [targetCharId, setTargetCharId] = useState<string>(project.characters[0]?.id || '');
  const [toast, setToast] = useState<string | null>(null);

  const assets = project.assets || [];
  const packInput = useRef<HTMLInputElement>(null);

  const importPack = async (file: File) => {
    try {
      const { manifest, assets: added } = await readAssetPack(new Uint8Array(await file.arrayBuffer()));
      onUpdateProject((p) => ({ ...p, assets: [...(p.assets || []), ...added] }));
      setToast(tl('Набор «{0}»: добавлено {1}', 'Pack "{0}": {1} added').replace('{0}', manifest.name).replace('{1}', String(added.length)) + (manifest.license ? ` · ${manifest.license}` : ''));
    } catch {
      setToast(tl('Это не набор IndieForge (.ifpack)', 'This is not an IndieForge pack (.ifpack)'));
    }
    setTimeout(() => setToast(null), 4000);
  };

  const exportPack = async () => {
    if (!assets.length) return;
    const name = project.title || 'Assets';
    const bytes = buildAssetPack(assets, { name, author: project.storeListing?.developerName || project.author, license: project.storeListing?.website ? `See ${project.storeListing.website}` : undefined });
    const slug = slugify(name) || 'assets';
    await exportZipArchive(bytes, slug, `${slug}.ifpack`, tl('Сохранить набор ассетов (.ifpack)', 'Save the asset pack (.ifpack)'));
  };

  const importImage = async () => {
    const res = await pickImageAsset();
    if (res.ok && res.dataUrl) {
      const item: GameAssetItem = {
        id: `ast_${Date.now()}`,
        name: res.fileName || `Image ${assets.length + 1}`,
        kind: 'image',
        dataUrl: res.dataUrl,
      };
      onUpdateProject((p) => ({ ...p, assets: [...(p.assets || []), item] }));
    }
  };

  const importAudio = async () => {
    const res = await pickAudioAsset();
    if (res.ok && res.dataUrl) {
      const cleanName = (res.fileName || `Audio ${assets.length + 1}`).replace(/\.[^.]+$/, '');
      const item: GameAssetItem = {
        id: `ast_${Date.now()}`,
        name: cleanName,
        kind: 'audio',
        dataUrl: res.dataUrl,
      };
      const track: MusicTrack = {
        id: `bgm_ast_${Date.now()}`,
        name: cleanName,
        source: 'custom',
        customAudioDataUrl: res.dataUrl,
        description: 'Imported in Assets Library',
      };
      onUpdateProject((p) => ({
        ...p,
        assets: [...(p.assets || []), item],
        musicTracks: [...p.musicTracks, track],
      }));
    }
  };

  const applyToScene = (asset: GameAssetItem) => {
    if (!targetSceneId) return;
    onUpdateProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) =>
        s.id === targetSceneId
          ? { ...s, visualMode: 'custom', customImageDataUrl: asset.dataUrl }
          : s,
      ),
    }));
    setToast(`Applied ${asset.name} to scene`);
    setTimeout(() => setToast(null), 2500);
  };

  const applyToHero = (asset: GameAssetItem) => {
    if (!targetCharId) return;
    onUpdateProject((p) => ({
      ...p,
      characters: p.characters.map((c) =>
        c.id === targetCharId
          ? { ...c, avatarMode: 'custom', customImageDataUrl: asset.dataUrl }
          : c,
      ),
    }));
    setToast(`Applied ${asset.name} to character`);
    setTimeout(() => setToast(null), 2500);
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5 bg-[#0d1117]">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="rounded-2xl border border-[#242d3d] bg-[#121722] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <FolderOpen className="h-4 w-4 text-[#2ce8f5]" />
              {t.assetsLibraryTitle}
            </div>
            <p className="text-xs text-slate-400">{t.assetsEmptyMsg}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={importImage}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0099db] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              {t.assetsImportImage}
            </button>
            <button
              onClick={importAudio}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#63c74d] px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              {t.assetsImportAudio}
            </button>
            <button data-pack-import onClick={() => packInput.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#161c2a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f2738] cursor-pointer">
              <PackageOpen className="h-4 w-4 text-[#2ce8f5]" />
              {tl('Импорт набора (.ifpack)', 'Import pack (.ifpack)')}
            </button>
            <button data-pack-export onClick={exportPack} disabled={!assets.length}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#161c2a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f2738] disabled:opacity-50 cursor-pointer">
              <Package className="h-4 w-4 text-[#2ce8f5]" />
              {tl('Сохранить как набор', 'Save as a pack')}
            </button>
            <input ref={packInput} type="file" accept=".ifpack,.zip" className="hidden" data-pack-file
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importPack(f); e.target.value = ''; }} />
          </div>
        </div>

        {/* Quick Target Selectors */}
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#242d3d] bg-[#121722] px-4 py-2.5 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-slate-400">{t.assetsApplyScene}:</span>
            <select
              value={targetSceneId}
              onChange={(e) => setTargetSceneId(e.target.value)}
              className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1 text-white"
            >
              {project.scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-slate-400">{t.assetsApplyHero}:</span>
            <select
              value={targetCharId}
              onChange={(e) => setTargetCharId(e.target.value)}
              className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1 text-white"
            >
              {project.characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {toast && <span className="text-[#63c74d] font-semibold">{toast}</span>}
        </div>

        {assets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#242d3d] bg-[#121722]/50 p-12 text-center text-xs text-slate-400">
            {t.assetsEmptyMsg}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-2xl border border-[#242d3d] bg-[#121722] p-3 space-y-2.5 flex flex-col justify-between"
              >
                {asset.kind === 'image' ? (
                  <img
                    src={asset.dataUrl}
                    alt={asset.name}
                    className="h-32 w-full rounded-xl object-contain bg-[#0b0f17] border border-[#242d3d]"
                  />
                ) : (
                  <div className="h-32 w-full rounded-xl bg-[#0b0f17] border border-[#242d3d] flex flex-col items-center justify-center gap-2">
                    <Music className="h-8 w-8 text-[#63c74d]" />
                    <audio controls src={asset.dataUrl} className="w-11/12 h-8" />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-white">{asset.name}</span>
                  <button
                    onClick={() =>
                      onUpdateProject((p) => ({
                        ...p,
                        assets: (p.assets || []).filter((a) => a.id !== asset.id),
                      }))
                    }
                    className="text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {asset.kind === 'image' && (
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <button
                      onClick={() => applyToScene(asset)}
                      className="rounded-lg bg-white/10 py-1.5 text-slate-200 hover:bg-white/15 cursor-pointer"
                    >
                      {t.assetsApplyScene}
                    </button>
                    <button
                      onClick={() => applyToHero(asset)}
                      className="rounded-lg bg-white/10 py-1.5 text-slate-200 hover:bg-white/15 cursor-pointer"
                    >
                      {t.assetsApplyHero}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
