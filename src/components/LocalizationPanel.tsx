import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Rocket,
  ShieldCheck,
} from 'lucide-react';
import type { GameProject, LanguageCode } from '../types/game';
import { LANGUAGE_OPTIONS, type TranslationStrings } from '../i18n/translations';
import { validateProject } from '../utils/projectValidation';
import { generateAppBuildVdf, generateDepotBuildVdf } from '../utils/steamExport';
import { tl } from '../i18n/extra';

interface LocalizationPanelProps {
  project: GameProject;
  t: TranslationStrings;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
}

interface LocRow {
  key: string;
  category: string;
  source: string;
}

export const LocalizationPanel: React.FC<LocalizationPanelProps> = ({
  project,
  t,
  onUpdateProject,
}) => {
  const [targetLang, setTargetLang] = useState<LanguageCode>('en');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showVdfPreview, setShowVdfPreview] = useState<boolean>(false);

  const translations = project.gameTranslations || {};
  const issues = useMemo(() => validateProject(project, t), [project, t]);

  const rows = useMemo<LocRow[]>(() => {
    const list: LocRow[] = [];
    list.push({ key: 'game.title', category: t.locCatTitle, source: project.title });
    if (project.subtitle) {
      list.push({ key: 'game.subtitle', category: t.locCatSubtitle, source: project.subtitle });
    }
    project.characters.forEach((c) => {
      list.push({ key: `char.${c.id}`, category: t.locCatCharacter, source: c.name });
    });
    (project.items || []).forEach((it) => {
      list.push({ key: `item.${it.id}`, category: t.locCatItem, source: it.name });
    });
    project.scenes.forEach((s) => {
      list.push({ key: `scene.${s.id}`, category: t.locCatScene, source: s.name });
    });
    project.cutscenes.forEach((c) => {
      list.push({ key: `cutscene.${c.id}`, category: t.locCatCutscene, source: c.title });
      c.frames.forEach((fr, idx) => {
        if (fr.caption.trim()) {
          list.push({
            key: `cutframe.${fr.id}`,
            category: `${t.locCatCutscene} #${idx + 1}`,
            source: fr.caption,
          });
        }
      });
    });
    project.plotNodes.forEach((n) => {
      if (n.text.trim()) {
        list.push({ key: `node.${n.id}`, category: t.nodeTypeNames[n.type], source: n.text });
      }
      if (n.endingTitle?.trim()) {
        list.push({ key: `ending.${n.id}`, category: t.locCatEnding, source: n.endingTitle });
      }
      n.wordGame?.words.forEach((w) => {
        if (w.text.trim()) list.push({ key: `mgword.${w.id}`, category: n.title || t.nodeTypeNames.minigame, source: w.text });
      });
      if (n.displayName?.trim()) {
        list.push({ key: `dname.${n.id}`, category: n.title || t.nodeTypeNames[n.type], source: n.displayName });
      }
      n.choices?.forEach((ch) => {
        if (ch.text.trim()) {
          list.push({ key: `choice.${ch.id}`, category: n.title || t.nodeTypeNames.choice, source: ch.text });
        }
      });
    });
    return list;
  }, [project, t]);

  const setCell = (key: string, lang: LanguageCode, value: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      gameTranslations: {
        ...(prev.gameTranslations || {}),
        [key]: {
          ...(prev.gameTranslations?.[key] || {}),
          [lang]: value,
        },
      },
    }));
  };

  // ── CSV: hand the table to a translator (Excel / Google Sheets) and read it back ──
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [csvMsg, setCsvMsg] = useState('');
  const NL = String.fromCharCode(10);
  const CR = String.fromCharCode(13);
  const BOM = String.fromCharCode(0xfeff);
  const csvCell = (v: string) => (v.includes('"') || v.includes(',') || v.includes(';') || v.includes(NL) || v.includes(CR) ? `"${v.replace(/"/g, '""')}"` : v);
  const exportCsv = () => {
    const langs = LANGUAGE_OPTIONS.map((l) => l.code);
    const lines = [['key', 'category', 'source', ...langs].join(',')];
    rows.forEach((r) => lines.push([r.key, r.category, r.source, ...langs.map((l) => translations[r.key]?.[l] || '')].map(csvCell).join(',')));
    const blob = new Blob([BOM + lines.join(CR + NL)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(project.title || 'game').replace(/[\/:*?"<>|]+/g, '_')}-translations.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setCsvMsg(`${tl('Выгружено строк', 'Rows exported')}: ${rows.length}`);
  };
  const parseCsv = (text: string): string[][] => {
    const out: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let q = false;
    const src = text.startsWith(BOM) ? text.slice(1) : text;
    const firstLine = src.split(NL)[0];
    const delim = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (q) {
        if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === NL || ch === CR) {
        if (ch === CR && src[i + 1] === NL) i++;
        row.push(cell); out.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); out.push(row); }
    return out.filter((r) => r.some((c) => c.trim()));
  };
  const importCsv = async (file: File) => {
    const table = parseCsv(await file.text());
    const head = (table[0] || []).map((h) => h.trim().toLowerCase());
    const keyCol = head.indexOf('key');
    const langCols = LANGUAGE_OPTIONS.map((l) => [l.code, head.indexOf(l.code)] as const).filter(([, i]) => i >= 0);
    if (keyCol < 0 || langCols.length === 0) {
      setCsvMsg(tl('Не похоже на файл перевода: нужна колонка key и колонки языков (en, ru, …).', 'Not a translation file: needs a "key" column and language columns (en, ru, …).'));
      return;
    }
    const known = new Set(rows.map((r) => r.key));
    let changed = 0;
    const patchMap: Record<string, Partial<Record<LanguageCode, string>>> = {};
    table.slice(1).forEach((r) => {
      const key = (r[keyCol] || '').trim();
      if (!known.has(key)) return;
      langCols.forEach(([code, i]) => {
        const v = (r[i] || '').trim();
        if (v && v !== (translations[key]?.[code] || '')) {
          patchMap[key] = { ...(patchMap[key] || {}), [code]: v };
          changed++;
        }
      });
    });
    onUpdateProject((prev) => {
      const next = { ...(prev.gameTranslations || {}) };
      Object.entries(patchMap).forEach(([k, v]) => (next[k] = { ...(next[k] || {}), ...v }));
      return { ...prev, gameTranslations: next };
    });
    setCsvMsg(`${tl('Загружено переводов', 'Translations imported')}: ${changed}`);
  };

  const countTranslated = (lang: LanguageCode) =>
    rows.filter((r) => Boolean(translations[r.key]?.[lang]?.trim())).length;

  const translatedCount = countTranslated(targetLang);
  const progressPct = rows.length > 0 ? Math.round((translatedCount / rows.length) * 100) : 0;

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.source.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (translations[r.key]?.[targetLang] || '').toLowerCase().includes(q),
    );
  }, [rows, searchQuery, translations, targetLang]);

  const cleanAppId = (project.steamAppId || '480').trim() || '480';
  const cleanDepotId = (project.steamDepotId || '481').trim() || '481';
  const hasCustomAppId = cleanAppId !== '480' && /^\d+$/.test(cleanAppId);
  const hasZeroValidationErrors = issues.length === 0;
  const hasContent = project.scenes.length > 0 && project.characters.length > 0;
  const hasTranslations = translatedCount > 0;

  const appVdfText = useMemo(() => generateAppBuildVdf(project), [project]);
  const depotVdfText = useMemo(() => generateDepotBuildVdf(project), [project]);

  return (
    <div className="h-full overflow-y-auto p-6 bg-[#0b0f17]">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Top Header + Steam App/Depot Identifiers */}
        <div className="rounded-2xl border border-[#242d3d] bg-[#131823] p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Globe className="h-5 w-5 text-[#2ce8f5]" />
              {t.locTableTitle}
            </h1>
            <p className="text-xs text-slate-400 mt-1">{t.locTableDesc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-1.5">
              <span className="text-slate-400">{t.steamAppIdLabel}:</span>
              <input
                type="text"
                value={project.steamAppId || '480'}
                onChange={(e) =>
                  onUpdateProject((prev) => ({ ...prev, steamAppId: e.target.value.replace(/[^0-9]/g, '') }))
                }
                placeholder="480"
                className="w-24 bg-transparent font-mono font-bold text-[#2ce8f5] focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-1.5">
              <span className="text-slate-400">{t.steamDepotIdLabel}:</span>
              <input
                type="text"
                value={project.steamDepotId || '481'}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    steamDepotId: e.target.value.replace(/[^0-9]/g, ''),
                  }))
                }
                placeholder="481"
                className="w-24 bg-transparent font-mono font-bold text-[#63c74d] focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] px-3 py-1.5">
              <span className="text-slate-400">{t.gameLanguageLabel}:</span>
              <select
                value={project.gameLanguage || 'en'}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    gameLanguage: e.target.value as LanguageCode,
                  }))
                }
                className="bg-transparent text-white font-semibold focus:outline-none cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code} className="bg-slate-900">
                    {l.native}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Steam Publishing Knowledge Base & Pre-Push Checklist */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Pre-Push Readiness + Push Workflow Steps */}
          <section className="rounded-2xl border border-[#242d3d] bg-[#131823] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Rocket className="h-4 w-4 text-[#63c74d]" />
                {t.steamGuideTitle}
              </h2>
              <span className="rounded-full border border-[#2ce8f5]/35 bg-[#2ce8f5]/10 px-2.5 py-0.5 text-[11px] font-mono text-[#2ce8f5]">
                App {cleanAppId} / Depot {cleanDepotId}
              </span>
            </div>

            {/* Live Pre-Push Checklist */}
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] p-3.5 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#feae34]" />
                {t.steamChecklistTitle}
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                {[
                  { ok: hasCustomAppId, label: t.steamCheckAppId },
                  {
                    ok: hasZeroValidationErrors,
                    label: `${t.steamCheckValidation} (${issues.length})`,
                  },
                  { ok: hasContent, label: t.steamCheckAssets },
                  {
                    ok: hasTranslations,
                    label: `${t.steamCheckTranslations} (${translatedCount}/${rows.length})`,
                  },
                ].map((chk, i) => (
                  <div key={i} className="flex items-center gap-2">
                    {chk.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-[#63c74d] shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-[#feae34] shrink-0" />
                    )}
                    <span className={chk.ok ? 'text-slate-200' : 'text-[#fee761]'}>{chk.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Step-by-step instructions to push to Steam */}
            <ol className="space-y-2 text-xs text-slate-300 leading-relaxed">
              {t.steamStepsList.map((step, idx) => (
                <li
                  key={idx}
                  className="rounded-lg border border-[#242d3d]/70 bg-[#0b0f17]/70 px-3 py-2"
                >
                  {step}
                </li>
              ))}
            </ol>
          </section>

          {/* Store Asset Specs, Cross-Platform Hardware Targets & Generated VDF */}
          <section className="rounded-2xl border border-[#242d3d] bg-[#131823] p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-[#feae34]" />
              {t.steamRequirementsTitle}
            </h2>

            {/* Low-spec Cross-Platform Compatibility Banner */}
            <div className="rounded-xl border border-[#63c74d]/35 bg-[#63c74d]/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-100">
              <Cpu className="h-4 w-4 text-[#63c74d] shrink-0 mt-0.5" />
              <div>{t.steamSysReqText}</div>
            </div>

            {/* Required Store Capsules & Legal Requirements */}
            <ul className="space-y-1.5 text-xs text-slate-300">
              {t.steamAssetSpecs.map((spec, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-[#242d3d] bg-[#0b0f17] px-3 py-2"
                >
                  <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#2ce8f5] shrink-0" />
                  <span>{spec}</span>
                </li>
              ))}
            </ul>

            {/* Toggleable VDF Config Preview */}
            <div className="rounded-xl border border-[#242d3d] bg-[#0b0f17] overflow-hidden">
              <button
                onClick={() => setShowVdfPreview((s) => !s)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[#2ce8f5] hover:bg-[#181f2e] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FileCode2 className="h-4 w-4" />
                  {t.steamVdfPreviewTitle} (app_build_{cleanAppId}.vdf / depot_build_{cleanDepotId}.vdf)
                </span>
                <span>{showVdfPreview ? '▲' : '▼'}</span>
              </button>
              {showVdfPreview && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-3 border-t border-[#242d3d] text-[10px] font-mono text-slate-300">
                  <pre className="rounded-lg bg-[#131823] p-2.5 overflow-x-auto">{appVdfText}</pre>
                  <pre className="rounded-lg bg-[#131823] p-2.5 overflow-x-auto">{depotVdfText}</pre>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Steam Language Tabs & Progress */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {LANGUAGE_OPTIONS.map((lang) => {
              const cnt = countTranslated(lang.code);
              return (
                <button
                  key={lang.code}
                  onClick={() => setTargetLang(lang.code)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition cursor-pointer ${
                    targetLang === lang.code
                      ? 'border-[#2ce8f5] bg-[#0099db]/25 text-white'
                      : 'border-[#242d3d] bg-[#131823] text-slate-400 hover:text-white'
                  }`}
                >
                  {lang.native} ({cnt}/{rows.length})
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tl('Поиск…', 'Search…')}
            className="rounded-xl border border-[#242d3d] bg-[#131823] px-3 py-1.5 text-xs text-white focus:border-[#2ce8f5] focus:outline-none w-56"
          />
          <div className="flex items-center gap-1.5">
            <button
              data-csv-export=""
              onClick={exportCsv}
              title={tl('Скачать таблицу всех строк для переводчика (открывается в Excel / Google Таблицах)', 'Download every string as a table for a translator (opens in Excel / Google Sheets)')}
              className="rounded-xl border border-[#242d3d] bg-[#131823] px-3 py-1.5 text-xs text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
            >
              ⬇ CSV
            </button>
            <button
              data-csv-import=""
              onClick={() => csvInputRef.current?.click()}
              title={tl('Загрузить заполненную таблицу перевода', 'Load a filled-in translation table')}
              className="rounded-xl border border-[#242d3d] bg-[#131823] px-3 py-1.5 text-xs text-slate-200 hover:border-[#2ce8f5] cursor-pointer"
            >
              ⬆ CSV
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importCsv(f);
                e.target.value = '';
              }}
            />
            {csvMsg && <span data-csv-msg="" className="text-[11px] text-emerald-300">{csvMsg}</span>}
          </div>
        </div>

        {/* Translation Progress Bar */}
        <div className="rounded-xl border border-[#242d3d] bg-[#131823] px-4 py-2.5 flex items-center gap-3 text-xs">
          <span className="font-semibold text-slate-300">{progressPct}%</span>
          <div className="flex-1 h-2 rounded-full bg-[#0b0f17] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#0099db] to-[#63c74d] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="text-slate-400 font-mono">
            {translatedCount} / {rows.length}
          </span>
        </div>

        {/* Translation Table */}
        <div className="rounded-2xl border border-[#242d3d] bg-[#131823] overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#242d3d] bg-[#0e131d] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 w-36">{t.locTypeCol}</th>
                <th className="px-4 py-3 w-1/3">{t.locSourceText}</th>
                <th className="px-4 py-3">
                  {LANGUAGE_OPTIONS.find((l) => l.code === targetLang)?.native}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#242d3d]/60">
              {filteredRows.map((row) => {
                const value = translations[row.key]?.[targetLang] || '';
                return (
                  <tr key={row.key} className="hover:bg-[#181f2e]/60">
                    <td className="px-4 py-2.5 font-medium text-[#2ce8f5] align-top">
                      {row.category}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300 align-top whitespace-pre-wrap">
                      {row.source}
                    </td>
                    <td className="px-4 py-2">
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => setCell(row.key, targetLang, e.target.value)}
                        placeholder={row.source}
                        className="w-full rounded-lg border border-[#242d3d] bg-[#0b0f17] px-3 py-1.5 text-xs text-white focus:border-[#2ce8f5] focus:outline-none"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
