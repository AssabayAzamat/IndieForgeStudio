import React, { useState } from 'react';
import { AlertTriangle, Bug, FolderOpen, X } from 'lucide-react';
import type { GameProject } from '../types/game';
import { tl } from '../i18n/extra';

/** Sends a line to the on-disk error log (desktop app only). */
export function logToDisk(kind: string, message: string) {
  try {
    window.indieForgeAPI?.logError?.(kind, message);
  } catch {
    /* ignore */
  }
}

let handlersInstalled = false;
/** Global error capture for the closed beta: every uncaught error ends up in logs/indieforge.log. */
export function installGlobalErrorLogging() {
  if (handlersInstalled || typeof window === 'undefined') return;
  handlersInstalled = true;
  window.addEventListener('error', (e) => {
    logToDisk('renderer-error', `${e.message} @ ${e.filename}:${e.lineno}:${e.colno}\n${e.error?.stack || ''}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    logToDisk('renderer-rejection', r instanceof Error ? r.stack || r.message : String(r));
  });
}

/** Keeps a crash in one studio section from blanking the whole window. */
export class SectionErrorBoundary extends React.Component<
  { name: string; ru: boolean; onReport: () => void; children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logToDisk('section-crash', `[${this.props.name}] ${error.stack || error.message}\n${info.componentStack || ''}`);
  }
  componentDidUpdate(prev: { name: string }) {
    if (prev.name !== this.props.name && this.state.error) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-lg rounded-2xl border border-rose-500/40 bg-rose-950/20 p-6 space-y-3 text-sm text-slate-200">
          <div className="flex items-center gap-2 text-rose-300 font-bold">
            <AlertTriangle className="h-5 w-5" />
            {tl('В этом разделе произошла ошибка', 'This section hit an error')}
          </div>
          <p className="text-slate-300">
            {tl('Ваш проект в безопасности — он автосохранён. Попробуйте открыть раздел снова. Если ошибка повторяется, отправьте отчёт — это очень поможет бета-тесту.', 'Your project is safe (autosaved). Try reopening the section. If it keeps happening, please send a bug report.')}
          </p>
          <pre className="max-h-32 overflow-auto rounded-lg bg-black/40 p-2 text-[11px] text-rose-200 whitespace-pre-wrap">{error.message}</pre>
          <div className="flex gap-2">
            <button onClick={() => this.setState({ error: null })} className="rounded-lg bg-[#0099db] px-3 py-1.5 text-xs font-bold text-white cursor-pointer">
              {tl('Открыть раздел снова', 'Reopen section')}
            </button>
            <button onClick={this.props.onReport} className="rounded-lg border border-rose-400/50 px-3 py-1.5 text-xs font-bold text-rose-200 cursor-pointer">
              {tl('Сообщить об ошибке', 'Report bug')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export const BugReportModal: React.FC<{ project: GameProject; ru: boolean; activeTab: string; onClose: () => void }> = ({ project, ru, activeTab, onClose }) => {
  const [what, setWhat] = useState('');
  const [steps, setSteps] = useState('');
  const [attach, setAttach] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  void ru;
  const L = tl;
  const save = async () => {
    const stats = `Project: "${project.title}" • genre ${project.genre} • ${project.characters.length} chars • ${project.scenes.length} scenes • ${project.plotNodes.length} steps • tab ${activeTab}`;
    const text = `IndieForge Studio — ${L('отчёт об ошибке', 'bug report')} (${new Date().toLocaleString()})\nVersion: ${__APP_VERSION__}\n${stats}\n\n== ${L('Что случилось', 'What happened')} ==\n${what || '-'}\n\n== ${L('Как повторить', 'Steps to reproduce')} ==\n${steps || '-'}\n`;
    const api = window.indieForgeAPI;
    if (api?.saveBugReport) {
      const res = await api.saveBugReport({
        text,
        projectJson: attach ? JSON.stringify(project) : undefined,
        suggestedName: `indieforge-bug-${new Date().toISOString().slice(0, 10)}`,
      });
      if (res?.ok) {
        setStatus(L(`Сохранено: ${res.filePath}. Отправьте файл(ы) организатору бета-теста.`, `Saved: ${res.filePath}. Send the file(s) to the beta organiser.`));
      }
    } else {
      const blob = new Blob([text], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'indieforge-bug-report.txt';
      a.click();
      setStatus(L('Отчёт скачан.', 'Report downloaded.'));
    }
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl border border-[#242d3d] bg-[#111622] p-5 space-y-3 text-sm text-slate-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-white">
            <Bug className="h-4 w-4 text-rose-300" /> {L('Сообщить об ошибке', 'Report a bug')}
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs text-slate-400">
          {L(
            'Опишите проблему — программа сохранит отчёт с журналом ошибок и данными о системе. Ничего не отправляется в интернет: вы сами передаёте файл организатору.',
            'Describe the problem — a report with the error log and system info is saved to a file. Nothing is uploaded automatically.',
          )}
        </p>
        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">{L('Что случилось?', 'What happened?')}</span>
          <textarea data-testid="bug-what" rows={3} value={what} onChange={(e) => setWhat(e.target.value)} className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-2 text-white" />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">{L('Как это повторить? (шаги)', 'How to reproduce? (steps)')}</span>
          <textarea rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-2 text-white" />
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
          {L('Приложить копию проекта (чтобы разработчик мог повторить ошибку)', 'Attach a copy of the project')}
        </label>
        {status && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 break-all">{status}</div>}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <button onClick={() => void window.indieForgeAPI?.openLogsFolder?.()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#242d3d] px-3 py-1.5 text-xs text-slate-300 hover:border-[#2ce8f5] cursor-pointer">
            <FolderOpen className="h-3.5 w-3.5" /> {L('Папка журналов', 'Logs folder')}
          </button>
          <button onClick={() => void save()} className="rounded-lg bg-rose-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-rose-400 cursor-pointer">
            {L('Сохранить отчёт', 'Save report')}
          </button>
        </div>
      </div>
    </div>
  );
};
