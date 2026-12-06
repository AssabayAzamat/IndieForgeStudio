import React from 'react';
import { GS_CSS, GS_TABS, GS_WORDS, gsPanelHtml, type GSDef } from '../utils/gameSettings';

let cssDone = false;
function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const st = document.createElement('style');
  st.setAttribute('data-gs-css', '');
  st.textContent = GS_CSS;
  document.head.appendChild(st);
}

/**
 * The player's Settings screen — same markup as the exported game (utils/gameSettings.gsPanelHtml).
 * onAction receives: gs-tab / gs-set / gs-toggle / gs-step / gs-bar (data = 0..1 click position) / gs-reset / close-settings.
 */
export const GameSettingsPanel: React.FC<{
  schema: GSDef[];
  values: Record<string, unknown>;
  lang: string;
  tab: string | null;
  onAction: (act: string, key: string, data: string) => void;
  className?: string;
}> = ({ schema, values, lang, tab, onAction, className }) => {
  ensureCss();
  const html = gsPanelHtml({ schema, tabs: GS_TABS, words: GS_WORDS, values, lang, tab });
  return (
    <div
      className={className}
      style={{ position: 'absolute', inset: 0 }}
      onClick={(e) => {
        const t = e.target as HTMLElement;
        const bar = t.closest('.gs-bar') as HTMLElement | null;
        if (bar) {
          const r = bar.getBoundingClientRect();
          onAction('gs-bar', bar.dataset.k || '', String(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))));
          return;
        }
        const el = t.closest('[data-action]') as HTMLElement | null;
        if (!el) return;
        e.stopPropagation();
        onAction(el.dataset.action || '', el.dataset.k || '', el.dataset.v ?? el.dataset.d ?? '');
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
