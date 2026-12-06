import React, { useEffect, useState } from 'react';
import { BadgeCheck, KeyRound } from 'lucide-react';
import { tl } from '../../i18n/extra';
import { getLicenseState, onLicenseChange, setLicenseState, type LicenseState } from '../../utils/license';

/** Loads the licence state once at start (App mounts it invisibly) and keeps utils/license in sync. */
export function useLicenseBootstrap() {
  useEffect(() => { window.indieForgeAPI?.licenseStatus?.().then((s) => s && setLicenseState(s)); }, []);
}

export const LicenseRow: React.FC = () => {
  const api = window.indieForgeAPI;
  const [s, setS] = useState<LicenseState>(getLicenseState());
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => onLicenseChange(setS), []);
  if (!api?.licenseStatus || s.mode === 'open') return null;

  const activate = async () => {
    const r = await api.licenseActivate!(text);
    if (r.ok && r.status) { setLicenseState(r.status); setText(''); setMsg(null); }
    else setMsg(r.error === 'SIGNATURE' ? tl('Ключ не подходит (подпись не сходится)', 'This key is not valid (signature mismatch)') : tl('Это не похоже на ключ лицензии', 'This does not look like a licence key'));
  };

  return (
    <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-2 text-[11px] text-slate-400" data-license data-license-mode={s.mode}>
      {s.mode === 'pro' ? (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-emerald-300"><BadgeCheck className="h-3.5 w-3.5" /> {tl('Лицензия {0}: {1}', 'Licence {0}: {1}').replace('{0}', (s.plan || 'pro').toUpperCase()).replace('{1}', s.name || '')}</span>
          <button onClick={async () => { const r = await api.licenseRemove!(); if (r.status) setLicenseState(r.status); }} className="rounded border border-[#242d3d] px-2 py-0.5 hover:bg-[#1f2738] cursor-pointer">{tl('Убрать', 'Remove')}</button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 text-slate-300"><KeyRound className="h-3.5 w-3.5" /> {tl('Бесплатная версия: в играх показывается заставка «Сделано в IndieForge Studio».', 'Free version: games show a "Made with IndieForge Studio" splash.')}</div>
          <textarea data-license-input rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="IFL1.…"
            className="w-full rounded border border-[#242d3d] bg-[#131823] px-2 py-1 font-mono text-[10px] text-slate-200" />
          <button data-license-activate onClick={activate} disabled={!text.trim()} className="rounded-lg bg-[#2ce8f5] px-3 py-1 font-bold text-slate-950 disabled:opacity-50 cursor-pointer">{tl('Активировать', 'Activate')}</button>
          {msg && <div className="text-rose-300">{msg}</div>}
        </>
      )}
    </div>
  );
};
