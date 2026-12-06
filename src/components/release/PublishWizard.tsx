import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Images, XCircle } from 'lucide-react';
import type { GameProject, StoreListing } from '../../types/game';
import { tl } from '../../i18n/extra';
import { buildStoreKit, publishChecks } from '../../utils/storeKit';
import { exportZipArchive } from '../../utils/ipcBridge';
import { getLicenseState } from '../../utils/license';

// Release → "Before publishing": what stores will reject, the store page texts, rating answers and a kit with
// every image size + privacy policy. Uploads themselves: Google Play (Android section), TestFlight (iOS project
// workflow), Steam (upload scripts in the Steam package).

interface Props {
  project: GameProject;
  onProjectChange?: (updater: (p: GameProject) => GameProject) => void;
  onStatus: (s: string | null) => void;
}

const field = 'w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-xs text-slate-200';

export const PublishWizard: React.FC<Props> = ({ project, onProjectChange, onStatus }) => {
  const L: StoreListing = project.storeListing || {};
  const checks = useMemo(() => publishChecks(project), [project]);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<StoreListing>) => onProjectChange?.((p) => ({ ...p, storeListing: { ...(p.storeListing || {}), ...patch } }));
  const setRating = (patch: Partial<NonNullable<StoreListing['rating']>>) => set({ rating: { ...(L.rating || {}), ...patch } });
  const fails = checks.filter((c) => c.level === 'fail').length;

  const kit = async () => {
    if (busy) return;
    setBusy(true);
    onStatus(tl('Рисую картинки для магазинов…', 'Drawing the store images…'));
    try {
      const { zip, name } = await buildStoreKit(project);
      const res = await exportZipArchive(zip, name, `${name}.zip`, tl('Картинки и тексты для магазинов (.zip)', 'Store images and texts (.zip)'));
      onStatus(res.ok ? `${tl('Комплект для магазинов сохранён', 'Store kit saved')}: ${res.filePath || name}` : res.error || null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-publish-wizard>
      <ul className="space-y-1" data-publish-checks>
        {checks.map((c) => (
          <li key={c.id} data-check={c.id} data-level={c.level} className="flex items-start gap-1.5 text-[11px]">
            {c.level === 'ok' ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              : c.level === 'warn' ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                : <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />}
            <span className={c.level === 'ok' ? 'text-slate-400' : 'text-slate-200'}>
              {c.label}
              {c.level !== 'ok' && c.hint && <span className="block text-[10px] text-slate-500">{c.hint}</span>}
            </span>
          </li>
        ))}
      </ul>
      {fails > 0 && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-[10px] text-rose-200">
          {tl('Исправьте пункты с ✕ до отправки в Google Play и App Store: с ними игру, скорее всего, отклонят. Для itch.io и сайта это не обязательно.', 'Fix the ✕ items before sending to Google Play and the App Store: they are the usual rejection reasons. Not required for itch.io or a website.')}
        </div>
      )}

      <label className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer" data-made-with>
        <input type="checkbox" className="mt-0.5" disabled={getLicenseState().mode === 'free'} checked={getLicenseState().mode === 'free' || !!project.madeWithSplash}
          onChange={(e) => { const v = e.target.checked; onProjectChange?.((p) => ({ ...p, madeWithSplash: v })); }} />
        <span>
          {tl('Заставка «Сделано в IndieForge Studio» при запуске игры (2 секунды)', '"Made with IndieForge Studio" splash at game start (2 seconds)')}
          {getLicenseState().mode === 'free' && <span className="block text-[10px] text-slate-500">{tl('В бесплатной версии включена всегда; лицензия — в «О программе».', 'Always on in the free version; licence — in About.')}</span>}
        </span>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-slate-400">{tl('Разработчик / студия', 'Developer / studio')}
          <input data-listing="developer" className={field} value={L.developerName ?? project.author ?? ''} onChange={(e) => set({ developerName: e.target.value })} />
        </label>
        <label className="text-[11px] text-slate-400">{tl('Почта для связи', 'Contact e-mail')}
          <input data-listing="email" type="email" className={field} value={L.contactEmail || ''} onChange={(e) => set({ contactEmail: e.target.value.trim() })} />
        </label>
      </div>
      <label className="block text-[11px] text-slate-400">{tl('Сайт (необязательно)', 'Website (optional)')}
        <input data-listing="website" className={field} value={L.website || ''} onChange={(e) => set({ website: e.target.value.trim() })} />
      </label>
      <label className="block text-[11px] text-slate-400">
        {tl('Краткое описание', 'Short description')} <span className="text-slate-600">{(L.shortDescription || '').length}/80</span>
        <input data-listing="short" maxLength={80} className={field} value={L.shortDescription || ''} onChange={(e) => set({ shortDescription: e.target.value })} />
      </label>
      <label className="block text-[11px] text-slate-400">
        {tl('Полное описание', 'Full description')} <span className="text-slate-600">{(L.fullDescription || '').length}/4000</span>
        <textarea data-listing="full" rows={5} maxLength={4000} className={field} value={L.fullDescription || ''} onChange={(e) => set({ fullDescription: e.target.value })} />
      </label>

      <div className="rounded-lg border border-[#242d3d] bg-[#0b0f17] p-2 space-y-1.5 text-[11px] text-slate-300">
        <div className="font-semibold text-slate-200">{tl('Возрастной рейтинг: что есть в игре', 'Age rating: what is in the game')}</div>
        <label className="flex items-center gap-2">{tl('Насилие', 'Violence')}
          <select className="rounded border border-[#242d3d] bg-[#131823] px-1.5 py-0.5" value={L.rating?.violence || 'none'} onChange={(e) => setRating({ violence: e.target.value as 'none' | 'cartoon' | 'realistic' })}>
            <option value="none">{tl('нет', 'none')}</option>
            <option value="cartoon">{tl('мультяшное / фэнтези', 'cartoon / fantasy')}</option>
            <option value="realistic">{tl('реалистичное', 'realistic')}</option>
          </select>
        </label>
        {([['scary', tl('Страшные сцены', 'Scary scenes')], ['romance', tl('Романтика', 'Romance')], ['language', tl('Грубые слова', 'Crude language')], ['gambling', tl('Азартные мини-игры', 'Simulated gambling')]] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={!!L.rating?.[k]} onChange={(e) => setRating({ [k]: e.target.checked })} /> {label}
          </label>
        ))}
        <div className="text-[10px] text-slate-500">{tl('Эти ответы попадут в store-listing.txt — по ним удобно заполнить анкеты IARC (Google Play, Steam) и Apple.', 'These answers go into store-listing.txt to fill in the IARC (Google Play, Steam) and Apple questionnaires.')}</div>
      </div>

      <button data-store-kit onClick={kit} disabled={busy}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#242d3d] bg-[#161c2a] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1f2738] disabled:opacity-60 cursor-pointer">
        <Images className="h-4 w-4 text-[#2ce8f5]" />
        {tl('Картинки и тексты для магазинов (.zip)', 'Store images and texts (.zip)')}
      </button>
      <p className="text-[10px] leading-relaxed text-slate-500">
        {tl('Внутри: иконки 512 и 1024, графика Google Play 1024×500, все капсулы Steam, обложка itch.io, тексты страницы, ответы для рейтинга и политика конфиденциальности (игра не собирает данные). Загрузка: Google Play — кнопкой в разделе Android, App Store — сценарием в проекте iOS, Steam — скриптом upload в Steam-пакете.',
          'Inside: 512 and 1024 icons, the Google Play 1024×500 graphic, every Steam capsule, an itch.io cover, page texts, rating answers and a privacy policy (the game collects no data). Uploads: Google Play — button in the Android section, App Store — workflow in the iOS project, Steam — upload script in the Steam package.')}
      </p>
    </div>
  );
};
