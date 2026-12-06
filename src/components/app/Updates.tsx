import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { tl } from '../../i18n/extra';
import type { UpdateEvent } from '../../types/electron';

// Editor updates: a toast when a new version is out, and the settings row in the About dialog.

export const UpdateToast: React.FC = () => {
  const api = window.indieForgeAPI;
  const [ev, setEv] = useState<UpdateEvent | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => api?.onUpdateEvent?.((e) => { if (e.type !== 'none' && e.type !== 'unavailable' && e.type !== 'error') { setEv(e); setHidden(false); } }), [api]);
  if (!ev || hidden) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[70] w-80 rounded-xl border border-[#2ce8f5]/40 bg-[#0f141f] p-3 text-xs text-slate-200 shadow-2xl" data-update-toast>
      <div className="flex items-start gap-2">
        <Download className="h-4 w-4 text-[#2ce8f5] shrink-0 mt-0.5" />
        <div className="flex-1 space-y-2">
          {ev.type === 'ready' ? (
            <>
              <div className="font-semibold">{tl('Обновление {0} готово', 'Update {0} is ready').replace('{0}', ev.version || '')}</div>
              <button onClick={() => api?.updateInstall?.()} className="rounded-lg bg-[#2ce8f5] px-3 py-1.5 font-bold text-slate-950 cursor-pointer">
                {tl('Перезапустить и обновить', 'Restart and update')}
              </button>
            </>
          ) : ev.type === 'progress' ? (
            <div>{tl('Скачиваю обновление… {0}%', 'Downloading the update… {0}%').replace('{0}', String(ev.percent ?? 0))}</div>
          ) : (
            <>
              <div className="font-semibold">{tl('Вышла новая версия {0}', 'Version {0} is out').replace('{0}', ev.version || '')}</div>
              {ev.auto ? (
                <div className="text-slate-400">{tl('Скачиваю в фоне, проект можно не закрывать.', 'Downloading in the background, keep working.')}</div>
              ) : (
                <button onClick={() => api?.updateOpenPage?.()} className="rounded-lg border border-[#2ce8f5]/50 px-3 py-1.5 font-bold text-white cursor-pointer">
                  {tl('Открыть страницу загрузки', 'Open the download page')}
                </button>
              )}
            </>
          )}
        </div>
        <button onClick={() => setHidden(true)} className="text-slate-500 hover:text-white cursor-pointer"><X className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
};

export const UpdateSettingsRow: React.FC = () => {
  const api = window.indieForgeAPI;
  const [s, setS] = useState<{ auto: boolean; version: string; enabled: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { api?.updateGetSettings?.().then(setS); }, [api]);
  useEffect(() => api?.onUpdateEvent?.((e) => {
    if (e.type === 'none') setMsg(tl('У вас последняя версия', 'You have the latest version'));
    else if (e.type === 'unavailable') setMsg(tl('Обновления проверяются только в установленном редакторе', 'Updates are checked in the installed editor only'));
    else if (e.type === 'error') setMsg(tl('Не удалось проверить обновления', 'Could not check for updates'));
    else if (e.type === 'available') setMsg(tl('Вышла новая версия {0}', 'Version {0} is out').replace('{0}', e.version || ''));
  }), [api]);
  if (!api?.updateGetSettings || !s) return null;
  return (
    <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3 space-y-2 text-[11px] text-slate-400" data-update-settings>
      <div className="flex items-center justify-between gap-2">
        <span>{tl('Версия редактора', 'Editor version')}: <b className="text-slate-200">{s.version}</b></span>
        <button onClick={() => { setMsg(tl('Проверяю…', 'Checking…')); api.updateCheck?.(); }} className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] px-2 py-1 text-slate-200 hover:bg-[#1f2738] cursor-pointer">
          <RefreshCw className="h-3 w-3" /> {tl('Проверить обновления', 'Check for updates')}
        </button>
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={s.auto} onChange={(e) => { const auto = e.target.checked; setS({ ...s, auto }); api.updateSetAuto?.(auto); }} />
        {tl('Проверять при запуске (GitHub Releases)', 'Check at start (GitHub Releases)')}
      </label>
      {msg && <div className="text-[#2ce8f5]">{msg}</div>}
    </div>
  );
};
