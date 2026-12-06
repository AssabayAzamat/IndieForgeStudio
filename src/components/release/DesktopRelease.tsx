import React, { useEffect, useState } from 'react';
import { Monitor, Package } from 'lucide-react';
import type { GameProject } from '../../types/game';
import type { TranslationStrings } from '../../i18n/translations';
import type { GameTarget } from '../../types/electron';
import { tl } from '../../i18n/extra';
import { buildSteamExportPayload, makeIconPng, makeLetterIconPng } from '../../utils/steamExport';

// Game for Windows, macOS and Linux from any OS, and a Steam package with one depot per OS.
// The editor downloads the official engine for each OS once (~100 MB each), then builds offline.

const TARGETS: { id: GameTarget; label: string }[] = [
  { id: 'win32-x64', label: 'Windows' },
  { id: 'darwin-arm64', label: 'macOS (Apple Silicon)' },
  { id: 'darwin-x64', label: 'macOS (Intel)' },
  { id: 'linux-x64', label: 'Linux / Steam Deck' },
];

interface Props {
  project: GameProject;
  t: TranslationStrings;
  buildVersion: string;
  steamAppId: string;
  steamDepotId: string;
  onStatus: (s: string | null) => void;
}

export const DesktopRelease: React.FC<Props> = ({ project, t, buildVersion, steamAppId, steamDepotId, onStatus }) => {
  const api = window.indieForgeAPI;
  const [picked, setPicked] = useState<Record<GameTarget, boolean>>({ 'win32-x64': true, 'darwin-arm64': true, 'darwin-x64': false, 'linux-x64': true });
  const [depots, setDepots] = useState<Record<GameTarget, string>>(() => {
    const base = parseInt(steamDepotId || '481', 10) || 481;
    return { 'win32-x64': String(base), 'darwin-arm64': String(base + 1), 'darwin-x64': String(base + 2), 'linux-x64': String(base + 3) };
  });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => api?.onGameExportProgress?.((p) => {
    const name = TARGETS.find((x) => x.id === p.target)?.label || p.target;
    setProgress(p.stage === 'download'
      ? tl('Скачиваю движок для {0}… {1}%', 'Downloading the engine for {0}… {1}%').replace('{0}', name).replace('{1}', String(p.percent))
      : tl('Собираю {0}… {1}%', 'Building {0}… {1}%').replace('{0}', name).replace('{1}', String(p.percent)));
  }), [api]);

  if (!api?.exportGameTargets) return null;
  const chosen = TARGETS.filter((x) => picked[x.id]).map((x) => x.id);

  const payload = async () => {
    const p = buildSteamExportPayload({ ...project, buildVersion, steamAppId: steamAppId || '480', steamDepotId: steamDepotId || '481' }, t);
    p.iconPngDataUrl = (await makeIconPng(project.uiSettings?.customLogoDataUrl)) || makeLetterIconPng(project.title, project.uiSettings?.dialogueBorderColor);
    return p;
  };

  const run = async (steam: boolean) => {
    if (busy || !chosen.length) return;
    setBusy(true);
    setProgress(null);
    try {
      const p = await payload();
      const res = steam
        ? await api.exportSteamMulti!({ appId: steamAppId || '480', depots: chosen.map((target) => ({ target, depotId: depots[target] })), payload: p })
        : await api.exportGameTargets!({ targets: chosen, payload: p });
      if (res.ok) {
        const files = 'files' in res && res.files ? res.files.map((f) => f.file.split(/[\\/]/).pop()).join(', ') : ('filePath' in res ? res.filePath : '');
        onStatus(`${steam ? tl('Steam-пакет для всех ОС сохранён', 'Steam package for all OSes saved') : tl('Игры сохранены', 'Games saved')}: ${files}`);
      } else if (!res.canceled) {
        onStatus(`${tl('Не получилось', 'Failed')}: ${res.error || ''}`);
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-2" data-desktop-release>
      <div className="grid grid-cols-2 gap-1.5">
        {TARGETS.map((x) => (
          <label key={x.id} className="flex items-center gap-1.5 rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-[11px] text-slate-300 cursor-pointer">
            <input type="checkbox" data-target={x.id} checked={picked[x.id]} onChange={(e) => setPicked({ ...picked, [x.id]: e.target.checked })} />
            <span className="flex-1">{x.label}</span>
          </label>
        ))}
      </div>
      <p className="text-[10px] text-slate-500 leading-relaxed">
        {tl('Для каждой ОС редактор один раз скачивает официальный движок Electron (~100 МБ) и дальше собирает без интернета. Сборка для Mac не подписана Apple: через Steam она запускается сразу, а скачанную с сайта macOS может назвать «повреждённой» — тогда игроку нужно один раз выполнить в Терминале xattr -cr и путь к игре.',
          'For each OS the editor downloads the official Electron engine once (~100 MB), then builds offline. The Mac build is not signed by Apple: through Steam it starts right away; downloaded from a website, macOS may call it "damaged" — the player then runs xattr -cr with the game path in Terminal once.')}
      </p>
      <button data-export-targets disabled={busy || !chosen.length} onClick={() => run(false)}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#242d3d] bg-[#161c2a] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1f2738] disabled:opacity-60 cursor-pointer">
        <Monitor className="h-4 w-4 text-[#2ce8f5]" />
        {tl('Скачать игру для выбранных ОС (.zip)', 'Download the game for the selected OSes (.zip)')}
      </button>
      <details className="rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5">
        <summary className="text-[11px] text-slate-300 cursor-pointer">{tl('Steam: депо для каждой ОС', 'Steam: one depot per OS')}</summary>
        <div className="mt-2 space-y-1.5">
          {TARGETS.filter((x) => picked[x.id]).map((x) => (
            <label key={x.id} className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="w-36">{x.label}</span>
              <input data-depot={x.id} value={depots[x.id]} onChange={(e) => setDepots({ ...depots, [x.id]: e.target.value.replace(/\D/g, '') })}
                className="w-24 rounded border border-[#242d3d] bg-[#131823] px-1.5 py-0.5 text-slate-200" />
            </label>
          ))}
          <button data-export-steam-multi disabled={busy || !chosen.length} onClick={() => run(true)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2ce8f5] px-3 py-2 text-[11px] font-bold text-slate-950 disabled:opacity-60 cursor-pointer">
            <Package className="h-3.5 w-3.5" />
            {tl('Steam-пакет для всех выбранных ОС', 'Steam package for all selected OSes')}
          </button>
          <p className="text-[10px] text-slate-500">{tl('Номера депо возьмите в Steamworks → SteamPipe → Депо. В пакете есть инструкция, какие настройки выставить для каждой ОС.', 'Take depot numbers from Steamworks → SteamPipe → Depots. The package includes a guide for the settings of each OS.')}</p>
        </div>
      </details>
      {progress && <div className="text-[11px] text-[#2ce8f5]" data-export-progress>{progress}</div>}
    </div>
  );
};
