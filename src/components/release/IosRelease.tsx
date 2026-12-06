import React, { useState } from 'react';
import { Apple, ExternalLink } from 'lucide-react';
import type { GameProject } from '../../types/game';
import type { TranslationStrings } from '../../i18n/translations';
import { tl } from '../../i18n/extra';
import { buildAppGameHtml, slugify } from '../../utils/webExport';
import { iosIcon, suggestPackageId } from '../../utils/androidExport';

// iPhone / iPad: an Xcode project with the game + a cloud build workflow (GitHub Actions or Codemagic) that
// uploads to TestFlight with the author's App Store Connect key. No Mac needed; an Apple Developer account is.

interface Props {
  project: GameProject;
  t: TranslationStrings;
  buildVersion: string;
  compressImages: boolean;
  onProjectChange?: (updater: (p: GameProject) => GameProject) => void;
  onStatus: (s: string | null) => void;
}

export function bundleIdIssue(id: string): string | null {
  if (!id) return tl('Укажите Bundle ID', 'Enter a bundle ID');
  if (!/^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/.test(id)) return tl('Формат: com.studio.game (латиница, цифры, точки и дефисы)', 'Format: com.studio.game (Latin letters, digits, dots and hyphens)');
  if (id.startsWith('com.example.') || id.startsWith('com.indieforge.')) return tl('Придумайте свой Bundle ID', 'Choose your own bundle ID');
  return null;
}

export const IosRelease: React.FC<Props> = ({ project, t, buildVersion, compressImages, onProjectChange, onStatus }) => {
  const api = window.indieForgeAPI;
  const [busy, setBusy] = useState(false);
  const bundleId = project.iosBundleId ?? (project.androidPackageId || suggestPackageId(project)).replace(/_/g, '-');
  const issue = bundleIdIssue(bundleId);
  if (!api?.iosBuild) return null;

  const run = async () => {
    if (busy || issue) return;
    setBusy(true);
    try {
      const { html } = await buildAppGameHtml({ ...project, buildVersion }, t, compressImages);
      const icon = await iosIcon(project);
      const build = (project.iosBuild || 0) + 1;
      const res = await api.iosBuild!({
        html, title: project.title || 'Game', slug: slugify(project.title || 'game') || 'game', bundleId,
        version: buildVersion || '1.0', build,
        orientation: (project.uiSettings?.mobileOrientation || 'landscape') === 'any' ? 'any' : 'landscape',
        icon: icon || undefined,
      });
      if (res.ok) {
        onProjectChange?.((p) => ({ ...p, iosBundleId: bundleId, iosBuild: build }));
        onStatus(`${tl('Проект iOS сохранён', 'iOS project saved')}: ${res.filePath}`);
      } else if (!res.canceled) onStatus(`${tl('Не получилось', 'Failed')}: ${res.error || ''}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2" data-ios-release>
      <label className="block text-[11px] text-slate-400">
        Bundle ID
        <input data-ios-bundle value={bundleId} onChange={(e) => { const v = e.target.value.trim(); onProjectChange?.((p) => ({ ...p, iosBundleId: v })); }}
          className="mt-1 w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-xs text-slate-200" />
      </label>
      {issue && <div className="text-[11px] text-amber-300">{issue}</div>}
      <button data-ios-export disabled={busy || !!issue} onClick={run}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#242d3d] bg-[#161c2a] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1f2738] disabled:opacity-60 cursor-pointer">
        <Apple className="h-4 w-4 text-[#2ce8f5]" />
        {tl('Проект для iPhone и iPad (.zip)', 'Project for iPhone and iPad (.zip)')}
      </button>
      <div className="rounded-lg border border-[#242d3d] bg-[#0b0f17] p-2 text-[10px] leading-relaxed text-slate-400 space-y-1">
        <div>{tl('Mac не нужен: в архиве готовый сценарий, который соберёт игру на облачном Mac (GitHub Actions или Codemagic) и отправит в TestFlight. Пошаговая инструкция — в README.md внутри.', 'No Mac needed: the zip has a ready workflow that builds the game on a cloud Mac (GitHub Actions or Codemagic) and uploads it to TestFlight. Step-by-step guide in README.md inside.')}</div>
        <div>{tl('Нужен аккаунт Apple Developer ($99 в год) и ключ App Store Connect API. Номер сборки растёт сам.', 'You need an Apple Developer account ($99/year) and an App Store Connect API key. The build number goes up by itself.')}</div>
        <div>{tl('Без аккаунта игру на iPhone можно открыть как сайт: «Скачать zip для сайта / itch.io» → Safari → «На экран Домой».', 'Without an account, the game runs on iPhone as a website: "Download zip for a website / itch.io" → Safari → Add to Home Screen.')}</div>
      </div>
      <div className="inline-flex items-center gap-1 text-[10px] text-slate-500 select-all">
        <ExternalLink className="h-3 w-3" /> developer.apple.com/programs
      </div>
    </div>
  );
};
