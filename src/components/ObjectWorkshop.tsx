import React, { useEffect, useMemo, useRef, useState } from 'react';
import { kbd } from '../utils/platform';
import {
  Box, Brush, Camera, Copy, Eraser, FileBox, FlipHorizontal2, Image as ImageIcon, MapPin, Pipette, Plus, Redo2, Save, Trash2, Undo2, X,
} from 'lucide-react';
import type { GameProject, VoxelModel } from '../types/game';
import { STYLE_PALETTE } from '../engine3d/voxel';
import { tl } from '../i18n/extra';
import { VoxelCanvas, voxelView, type VoxelTool } from './VoxelCanvas';
import { MaskPreview, PhotoMaskEditor, problemText } from './PhotoMaskEditor';
import {
  MAX_H, computeMask, countVoxels, draftToModel, glbToDraft, loadImage, modelToDraft, photosToDraft, preparePhoto, renderVoxelThumb,
  resizeDraft, templateDraft, voxToDraft, type ColorMode, type MaskResult, type PhotoSet, type PhotoWork, type VoxelDraft,
} from '../utils/voxelConvert';

interface Props {
  project: GameProject;
  onUpdateProject: (updater: (prev: GameProject) => GameProject) => void;
  onClose: () => void;
  /** Save + pick this object for placing on the 3D map. */
  onPlace: (m: VoxelModel) => void;
  initialId?: string | null;
}

type ImportKind = 'image' | 'photos' | 'glb' | 'vox';
const VIEWS = ['front', 'back', 'left', 'right', 'top'] as const;
type View = (typeof VIEWS)[number];

const btn = 'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition disabled:opacity-40 disabled:cursor-default';
const ghost = `${btn} border-[#242d3d] bg-[#181f2e] text-slate-200 hover:border-slate-500`;
const accent = `${btn} border-[#feae34] bg-[#feae34]/15 text-[#fee761] hover:bg-[#feae34]/25`;
const primary = `${btn} border-[#63c74d] bg-[#63c74d] text-[#0b0f17] hover:brightness-110`;
const numIn = 'w-14 rounded-md border border-[#242d3d] bg-[#0b0f17] px-1.5 py-1 text-[11px] text-white';

export const ObjectWorkshop: React.FC<Props> = ({ project, onUpdateProject, onClose, onPlace, initialId }) => {
  const models = project.customModels || [];
  const [editingId, setEditingId] = useState<string | null>(initialId ?? models[0]?.id ?? null);
  const editing = models.find((m) => m.id === editingId) || null;
  const [name, setName] = useState(editing?.name || tl('Новый объект', 'New object'));
  const [solid, setSolid] = useState(editing?.solid ?? true);
  const [draft, setDraft] = useState<VoxelDraft>(() => (editing ? modelToDraft(editing) : templateDraft('crate')));
  const [dirty, setDirty] = useState(!editing);
  const undo = useRef<VoxelDraft[]>([]);
  const redo = useRef<VoxelDraft[]>([]);
  const [, force] = useState(0);
  const [tool, setTool] = useState<VoxelTool>('add');
  const [color, setColor] = useState(1);
  const [mirror, setMirror] = useState(false);
  const [brush, setBrush] = useState(1);
  const [importKind, setImportKind] = useState<ImportKind | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const stageRef = useRef<HTMLDivElement | null>(null);

  const load = (m: VoxelModel | null, d?: VoxelDraft, nm?: string) => {
    setEditingId(m?.id || null);
    setName(nm || m?.name || tl('Новый объект', 'New object'));
    setSolid(m?.solid ?? true);
    setDraft(d || (m ? modelToDraft(m) : templateDraft('crate')));
    setDirty(!m || !!d);
    undo.current = [];
    redo.current = [];
    setColor(1);
  };

  const pushUndo = (d: VoxelDraft) => {
    undo.current.push({ ...d, cells: d.cells.slice(), palette: d.palette.slice() });
    if (undo.current.length > 80) undo.current.shift();
    redo.current = [];
  };
  const change = (next: VoxelDraft) => {
    pushUndo(draft);
    setDraft(next);
    setDirty(true);
  };
  const doUndo = () => {
    const prev = undo.current.pop();
    if (!prev) return;
    redo.current.push(draft);
    setDraft(prev);
    setDirty(true);
    force((n) => n + 1);
  };
  const doRedo = () => {
    const nx = redo.current.pop();
    if (!nx) return;
    undo.current.push(draft);
    setDraft(nx);
    setDirty(true);
    force((n) => n + 1);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // the workshop owns the keyboard while open: map / app hotkeys underneath must not fire
      e.stopImmediatePropagation();
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
      else if (e.key === '1') setTool('add');
      else if (e.key === '2') setTool('erase');
      else if (e.key === '3') setTool('paint');
      else if (e.key === '4') setTool('pick');
      else if (e.key.toLowerCase() === 'm') setMirror((v) => !v);
      else if (e.key === 'Escape' && !importKind) onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const save = (): VoxelModel => {
    const model = draftToModel(draft, { ...(editing || {}), id: editing?.id, name: name.trim() || tl('Объект', 'Object'), solid });
    model.thumb = renderVoxelThumb(model) || editing?.thumb;
    onUpdateProject((p) => {
      const list = p.customModels || [];
      const has = list.some((m) => m.id === model.id);
      return { ...p, customModels: has ? list.map((m) => (m.id === model.id ? model : m)) : [...list, model] };
    });
    setEditingId(model.id);
    setDirty(false);
    return model;
  };

  const confirmLeave = () => !dirty || window.confirm(tl('Есть несохранённые изменения. Продолжить без сохранения?', 'You have unsaved changes. Continue without saving?'));

  const remove = (m: VoxelModel) => {
    const used = project.scenes.reduce((n, s) => n + (s.objects3d || []).filter((o) => o.customModelId === m.id).length, 0);
    const msg = used
      ? tl(`Объект «${m.name}» стоит на картах (${used} шт.). Удалить его и все копии с карт?`, `"${m.name}" is placed on maps (${used}). Delete it and all its copies?`)
      : tl(`Удалить «${m.name}»?`, `Delete "${m.name}"?`);
    if (!window.confirm(msg)) return;
    onUpdateProject((p) => ({
      ...p,
      customModels: (p.customModels || []).filter((x) => x.id !== m.id),
      scenes: p.scenes.map((s) => (s.objects3d?.some((o) => o.customModelId === m.id) ? { ...s, objects3d: s.objects3d.filter((o) => o.customModelId !== m.id) } : s)),
    }));
    if (m.id === editingId) load(null, templateDraft('empty'));
  };

  const duplicate = () => {
    const copy = draftToModel(draft, { name: `${name} ${tl('копия', 'copy')}`, solid });
    copy.thumb = renderVoxelThumb(copy);
    onUpdateProject((p) => ({ ...p, customModels: [...(p.customModels || []), copy] }));
    load(copy);
  };

  // size controls (in tiles + voxel height)
  const fw = Math.ceil(draft.sx / draft.res), fd = Math.ceil(draft.sz / draft.res);
  const setSize = (w: number, d: number, h: number) => {
    w = Math.max(1, Math.min(4, w)); d = Math.max(1, Math.min(4, d)); h = Math.max(2, Math.min(MAX_H, h));
    change(resizeDraft(draft, w * draft.res, h, d * draft.res));
  };

  const voxels = useMemo(() => countVoxels(draft), [draft]);
  const usedColors = useMemo(() => {
    const s = new Set<number>();
    draft.cells.forEach((v) => v && s.add(v));
    return s;
  }, [draft]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#0b0f17] text-slate-200">
      {/* header */}
      <div className="flex items-center gap-3 border-b border-[#242d3d] px-4 py-2.5">
        <Box className="h-5 w-5 text-[#feae34]" />
        <div>
          <div className="text-sm font-bold text-white">{tl('Мастерская объектов', 'Object Workshop')}</div>
          <div className="text-[10px] text-slate-500">{tl('Всё, что вы создаёте или загружаете, превращается в объект в стиле IndieForge и появляется в «Мои объекты» на 2.5D / 3D картах.', 'Everything you build or import becomes an IndieForge-style object and appears under "My objects" on 2.5D / 3D maps.')}</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button className={ghost} onClick={() => { if (confirmLeave()) onClose(); }}><X className="h-3.5 w-3.5" />{tl('Закрыть', 'Close')}</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* library + create */}
        <div className="flex w-60 shrink-0 flex-col gap-3 overflow-y-auto border-r border-[#242d3d] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{tl('Создать', 'Create')}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {([
              ['empty', tl('Пустой', 'Empty')], ['crate', tl('Ящик', 'Crate')], ['barrel', tl('Бочка', 'Barrel')], ['tree', tl('Дерево', 'Tree')],
              ['house', tl('Домик 2×2', 'House 2×2')], ['lamp', tl('Фонарь', 'Lamp')], ['rock', tl('Камень', 'Rock')],
            ] as const).map(([k, label]) => (
              <button key={k} className={ghost} onClick={() => { if (confirmLeave()) load(null, templateDraft(k), label); }}>
                <Plus className="h-3 w-3" />{label}
              </button>
            ))}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{tl('Импорт → в стиль IndieForge', 'Import → IndieForge style')}</div>
          <div className="flex flex-col gap-1.5">
            <button className={accent} onClick={() => setImportKind('photos')}><Camera className="h-3.5 w-3.5" />{tl('Из фото (1–5 сторон)', 'From photos (1–5 sides)')}</button>
            <button className={accent} onClick={() => setImportKind('image')}><ImageIcon className="h-3.5 w-3.5" />{tl('Из картинки / PNG', 'From an image / PNG')}</button>
            <button className={accent} onClick={() => setImportKind('glb')}><FileBox className="h-3.5 w-3.5" />{tl('Из Blender (.glb / .gltf)', 'From Blender (.glb / .gltf)')}</button>
            <button className={accent} onClick={() => setImportKind('vox')}><Box className="h-3.5 w-3.5" />MagicaVoxel (.vox)</button>
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{tl('Мои объекты', 'My objects')} ({models.length})</div>
          <div className="grid grid-cols-2 gap-1.5">
            {models.map((m) => (
              <button
                key={m.id}
                onClick={() => { if (m.id !== editingId && confirmLeave()) load(m); }}
                className={`group relative flex flex-col items-center gap-1 rounded-xl border p-1.5 cursor-pointer ${m.id === editingId ? 'border-[#feae34] bg-[#feae34]/15' : 'border-[#242d3d] bg-[#181f2e] hover:border-slate-500'}`}
              >
                {m.thumb ? <img src={m.thumb} alt="" className="h-14 w-14 object-contain" /> : <Box className="h-14 w-8 text-slate-500" />}
                <span className="w-full truncate text-center text-[10px]">{m.name}</span>
                <span className="text-[9px] text-slate-500">{m.footprintW}×{m.footprintH}</span>
              </button>
            ))}
            {!models.length && <div className="col-span-2 text-[10px] text-slate-500">{tl('Пока пусто — создайте объект или импортируйте его.', 'Empty — create or import an object.')}</div>}
          </div>
        </div>

        {/* stage */}
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['add', <Plus key="a" className="h-3.5 w-3.5" />, tl('Добавить', 'Add'), '1'],
              ['erase', <Eraser key="e" className="h-3.5 w-3.5" />, tl('Стереть', 'Erase'), '2'],
              ['paint', <Brush key="p" className="h-3.5 w-3.5" />, tl('Покрасить', 'Paint'), '3'],
              ['pick', <Pipette key="k" className="h-3.5 w-3.5" />, tl('Пипетка', 'Pick colour'), '4'],
            ] as const).map(([k, icon, label, hk]) => (
              <button key={k} title={`${label} (${hk})`} onClick={() => setTool(k)} className={tool === k ? accent : ghost}>{icon}{label}</button>
            ))}
            <span className="mx-1 h-5 w-px bg-[#242d3d]" />
            <button title="M" onClick={() => setMirror((v) => !v)} className={mirror ? accent : ghost}><FlipHorizontal2 className="h-3.5 w-3.5" />{tl('Зеркало', 'Mirror')}</button>
            <span className="text-[10px] text-slate-500">{tl('Кисть', 'Brush')}</span>
            {[1, 2, 3, 5].map((b) => (
              <button key={b} onClick={() => setBrush(b)} className={brush === b ? accent : ghost}>{b}</button>
            ))}
            <span className="mx-1 h-5 w-px bg-[#242d3d]" />
            <button title={kbd('Ctrl+Z')} className={ghost} disabled={!undo.current.length} onClick={doUndo}><Undo2 className="h-3.5 w-3.5" /></button>
            <button title={kbd('Ctrl+Y')} className={ghost} disabled={!redo.current.length} onClick={doRedo}><Redo2 className="h-3.5 w-3.5" /></button>
            <span className="mx-1 h-5 w-px bg-[#242d3d]" />
            {[tl('Спереди', 'Front'), tl('Справа', 'Right'), tl('Сзади', 'Back'), tl('Слева', 'Left'), tl('Сверху', 'Top')].map((v, i) => (
              <button key={v} className={ghost} onClick={() => voxelView(stageRef.current, i)}>{v}</button>
            ))}
          </div>
          <div ref={stageRef} className="relative min-h-0 flex-1 rounded-xl border border-[#242d3d]">
            <VoxelCanvas
              draft={draft}
              tool={tool}
              color={color}
              mirror={mirror}
              brush={brush}
              onEdit={(cells, begin) => {
                if (begin) pushUndo(draft);
                setDraft((d) => ({ ...d, cells }));
                setDirty(true);
              }}
              onPick={(c) => { setColor(c); setTool('paint'); }}
            />
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-[10px] text-slate-300">
              {tl('ЛКМ — инструмент · ПКМ-тянуть — вращать · Shift/колёсико-тянуть — сдвиг · колесо — зум · 1–4 инструменты · M зеркало', 'Left — tool · Right-drag — orbit · Shift/middle-drag — pan · Wheel — zoom · 1–4 tools · M mirror')}
            </div>
            <div className="pointer-events-none absolute right-2 top-2 rounded-md bg-black/60 px-2 py-1 text-[10px] text-slate-300">
              {draft.sx}×{draft.sz}×{draft.sy} · {voxels} {tl('кубиков', 'voxels')}
            </div>
          </div>
        </div>

        {/* properties */}
        <div className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-l border-[#242d3d] p-3 text-[11px]">
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">{tl('Название', 'Name')}</span>
            <input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} className="rounded-md border border-[#242d3d] bg-[#0b0f17] px-2 py-1.5 text-white" />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-slate-400">{tl('Размер на карте (клетки) и высота', 'Size on the map (tiles) and height')}</span>
            <div className="flex items-center gap-1.5">
              <input type="number" min={1} max={4} value={fw} onChange={(e) => setSize(+e.target.value || 1, fd, draft.sy)} className={numIn} />
              ×
              <input type="number" min={1} max={4} value={fd} onChange={(e) => setSize(fw, +e.target.value || 1, draft.sy)} className={numIn} />
              <span className="text-slate-500">↕</span>
              <input type="number" min={2} max={MAX_H} value={draft.sy} onChange={(e) => setSize(fw, fd, +e.target.value || 2)} className={numIn} />
            </div>
            <span className="text-[10px] text-slate-500">{tl(`1 клетка = ${draft.res} кубиков`, `1 tile = ${draft.res} voxels`)}</span>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={solid} onChange={(e) => { setSolid(e.target.checked); setDirty(true); }} />
            {tl('Непроходимый (герой не проходит сквозь)', 'Solid (the hero can’t walk through)')}
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-slate-400">{tl('Палитра', 'Palette')}</span>
            <div className="grid grid-cols-8 gap-1">
              {draft.palette.map((c, i) => (
                <button
                  key={i}
                  title={c}
                  onClick={() => { setColor(i + 1); if (tool === 'erase' || tool === 'pick') setTool('add'); }}
                  className={`relative h-6 rounded border cursor-pointer ${color === i + 1 ? 'border-white ring-2 ring-[#feae34]' : 'border-black/40'}`}
                  style={{ background: c }}
                >
                  {usedColors.has(i + 1) && <span className="absolute bottom-0.5 right-0.5 h-1 w-1 rounded-full bg-black/60" />}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={draft.palette[color - 1] || '#ffffff'}
                onChange={(e) => {
                  const pal = draft.palette.slice();
                  pal[color - 1] = e.target.value;
                  setDraft({ ...draft, palette: pal });
                  setDirty(true);
                }}
                className="h-7 w-10 cursor-pointer rounded border border-[#242d3d] bg-transparent"
              />
              <span className="text-[10px] text-slate-500">{tl('изменить выбранный цвет', 'edit selected colour')}</span>
              <button
                className={`${ghost} ml-auto`}
                disabled={draft.palette.length >= 64}
                onClick={() => { setDraft({ ...draft, palette: [...draft.palette, '#ffffff'] }); setColor(draft.palette.length + 1); }}
              ><Plus className="h-3 w-3" /></button>
            </div>
            <button className={ghost} onClick={() => { const pal = STYLE_PALETTE.slice(); change({ ...draft, palette: draft.palette.map((c, i) => pal[i] || c) }); }}>
              {tl('Вернуть палитру IndieForge', 'Reset to IndieForge palette')}
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-slate-400">{tl('Быстрые действия', 'Quick actions')}</span>
            <button className={ghost} onClick={() => {
              const cells = draft.cells.slice();
              for (let z = 0; z < draft.sz; z++) for (let x = 0; x < draft.sx; x++) cells[z * draft.sx + x] = color;
              change({ ...draft, cells });
            }}>{tl('Залить пол текущим цветом', 'Fill the floor with this colour')}</button>
            <button className={ghost} onClick={() => {
              const cells = draft.cells.slice();
              for (let y = 0; y < draft.sy; y++) for (let z = 0; z < draft.sz; z++) for (let x = 0; x < draft.sx / 2; x++) {
                const a = (y * draft.sz + z) * draft.sx + x, b = (y * draft.sz + z) * draft.sx + (draft.sx - 1 - x);
                if (cells[a] && !cells[b]) cells[b] = cells[a];
                else if (cells[b] && !cells[a]) cells[a] = cells[b];
              }
              change({ ...draft, cells });
            }}>{tl('Сделать симметричным', 'Make symmetrical')}</button>
            <button className={ghost} onClick={() => {
              const { sx, sy, sz } = draft;
              const cells = new Uint8Array(sx * sy * sz);
              // rotate 90° around Y (needs square footprint; otherwise swap sizes)
              const nd = { ...draft, sx: sz, sz: sx, cells };
              for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
                cells[(y * nd.sz + x) * nd.sx + (sz - 1 - z)] = draft.cells[(y * sz + z) * sx + x];
              }
              change(nd);
            }}>{tl('Повернуть на 90°', 'Rotate 90°')}</button>
            <button className={ghost} onClick={() => { if (window.confirm(tl('Очистить объект?', 'Clear the object?'))) change({ ...draft, cells: new Uint8Array(draft.cells.length) }); }}>
              <Trash2 className="h-3 w-3" />{tl('Очистить', 'Clear')}
            </button>
          </div>

          <div className="mt-auto flex flex-col gap-1.5 border-t border-[#242d3d] pt-3">
            <button className={primary} disabled={!voxels} onClick={() => { const m = save(); onPlace(m); }}>
              <MapPin className="h-3.5 w-3.5" />{tl('Сохранить и поставить на карту', 'Save & place on the map')}
            </button>
            <button className={accent} disabled={!voxels} onClick={() => save()}><Save className="h-3.5 w-3.5" />{tl('Сохранить', 'Save')} {dirty ? '•' : ''}</button>
            <div className="flex gap-1.5">
              <button className={`${ghost} flex-1 justify-center`} disabled={!voxels} onClick={duplicate}><Copy className="h-3 w-3" />{tl('Копия', 'Duplicate')}</button>
              <button className={`${ghost} flex-1 justify-center`} disabled={!editing} onClick={() => editing && remove(editing)}><Trash2 className="h-3 w-3" />{tl('Удалить', 'Delete')}</button>
            </div>
          </div>
        </div>
      </div>

      {importKind && (
        <ImportDialog
          kind={importKind}
          busy={busy}
          err={err}
          onClose={() => { setImportKind(null); setErr(''); }}
          onRun={async (run, label) => {
            if (!confirmLeave()) return;
            setBusy(tl('Преобразую…', 'Converting…'));
            setErr('');
            try {
              await new Promise((r) => setTimeout(r, 30));
              const d = await run();
              load(null, d, label);
              setImportKind(null);
            } catch (e) {
              setErr(tl('Не получилось преобразовать файл: ', 'Could not convert the file: ') + String((e as Error)?.message || e));
            } finally {
              setBusy('');
            }
          }}
        />
      )}
    </div>
  );
};

// ───────────────────────── import dialog ─────────────────────────
const ImportDialog: React.FC<{
  kind: ImportKind;
  busy: string;
  err: string;
  onClose: () => void;
  onRun: (run: () => Promise<VoxelDraft>, name: string) => void;
}> = ({ kind, busy, err, onClose, onRun }) => {
  const [photos, setPhotos] = useState<Partial<Record<View, { photo: PhotoWork; mask: MaskResult }>>>({});
  const [editView, setEditView] = useState<View | null>(null);
  const [forced, setForced] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fw, setFw] = useState(kind === 'glb' ? 2 : 1);
  const [fd, setFd] = useState(kind === 'glb' ? 2 : 1);
  const [res, setRes] = useState(8);
  const [depth, setDepth] = useState(3);
  const [maxH, setMaxH] = useState(32);
  const [colors, setColors] = useState<ColorMode>('style');
  const viewName: Record<View, string> = {
    front: tl('Спереди *', 'Front *'), back: tl('Сзади', 'Back'), left: tl('Слева', 'Left'), right: tl('Справа', 'Right'), top: tl('Сверху', 'Top'),
  };
  const title = {
    photos: tl('Объект из фотографий', 'Object from photos'),
    image: tl('Объект из картинки', 'Object from an image'),
    glb: tl('Объект из Blender', 'Object from Blender'),
    vox: tl('Объект из MagicaVoxel', 'Object from MagicaVoxel'),
  }[kind];
  const hint = {
    photos: tl('Сфотографируйте предмет на однотонном фоне (или загрузите PNG с прозрачным фоном): спереди обязательно, остальные стороны — по желанию. Чем больше сторон, тем точнее форма. Сквозные дыры и вогнутости (кружка, арка) лучше доделать вручную в редакторе.', 'Photograph the item on a plain background (or use PNGs with transparency): front is required, other sides are optional. More sides = more accurate shape. Holes and hollows (a mug, an arch) are best finished by hand in the editor.'),
    image: tl('Картинка превращается в объёмный объект нужной толщины. Лучше всего — PNG с прозрачным фоном или рисунок на однотонном фоне.', 'The picture becomes a 3D object of the chosen thickness. Works best with a transparent PNG or a drawing on a plain background.'),
    glb: tl('В Blender: File → Export → glTF 2.0 (.glb). Модель уменьшается под клетки карты, перекрашивается в палитру и собирается из кубиков, как встроенные объекты.', 'In Blender: File → Export → glTF 2.0 (.glb). The model is scaled to map tiles, recoloured to the palette and rebuilt from voxels like the built-in objects.'),
    vox: tl('Файл MagicaVoxel открывается как есть (до 64 кубиков по каждой стороне).', 'MagicaVoxel files open as they are (up to 64 voxels per side).'),
  }[kind];

  const pickPhoto = async (v: View, f: File | undefined) => {
    if (!f) return;
    const img = await loadImage(f);
    const photo = preparePhoto(img);
    setPhotos((p) => ({ ...p, [v]: { photo, mask: computeMask(photo) } }));
    setEditView(v);
    setForced(false);
  };
  const updatePhoto = (v: View, photo: PhotoWork) => {
    setPhotos((p) => ({ ...p, [v]: { photo, mask: computeMask(photo) } }));
    setForced(false);
  };
  const usedViews = (kind === 'photos' ? VIEWS : (['front'] as const)).filter((v) => photos[v]);
  const problems = usedViews.filter((v) => photos[v]!.mask.problem);
  const accept = kind === 'glb' ? '.glb,.gltf' : kind === 'vox' ? '.vox' : 'image/*';
  const ready = kind === 'photos' || kind === 'image' ? !!photos.front : !!file;
  const baseName = (file?.name || tl('Объект', 'Object')).replace(/\.[^.]+$/, '');

  const run = () => {
    if (kind === 'photos' || kind === 'image') {
      if (problems.length && !forced) {
        setForced(true);
        setEditView(problems[0]);
        return;
      }
      const set: PhotoSet = {
        front: photos.front!,
        ...(kind === 'photos' ? { back: photos.back, left: photos.left, right: photos.right, top: photos.top } : {}),
      };
      onRun(async () => photosToDraft(set, { fw, fd, res, colors, depth }), kind === 'photos' ? tl('Объект из фото', 'Photo object') : tl('Объект из картинки', 'Image object'));
    } else if (kind === 'glb') {
      onRun(async () => {
        let buf = await file!.arrayBuffer();
        if (file!.name.toLowerCase().endsWith('.gltf')) {
          const txt = new TextDecoder().decode(buf);
          if (/"uri"\s*:\s*"(?!data:)/.test(txt)) throw new Error(tl('этот .gltf ссылается на внешние файлы — экспортируйте из Blender в один файл .glb', 'this .gltf references external files — export a single .glb from Blender'));
          buf = new TextEncoder().encode(txt).buffer as ArrayBuffer;
        }
        return glbToDraft(buf, { fw, fd, res, colors, maxH });
      }, baseName);
    } else {
      onRun(async () => voxToDraft(await file!.arrayBuffer(), { colors, res }), baseName);
    }
  };

  const sizeRow = kind !== 'vox' && (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-slate-400">{tl('Размер на карте', 'Size on map')}</span>
      <input type="number" min={1} max={4} value={fw} onChange={(e) => setFw(Math.max(1, Math.min(4, +e.target.value || 1)))} className={numIn} />×
      <input type="number" min={1} max={4} value={fd} onChange={(e) => setFd(Math.max(1, Math.min(4, +e.target.value || 1)))} className={numIn} />
      <span className="text-slate-400">{tl('Детализация', 'Detail')}</span>
      <select value={res} onChange={(e) => setRes(+e.target.value)} className="rounded-md border border-[#242d3d] bg-[#0b0f17] px-1.5 py-1 text-white">
        <option value={8}>{tl('Обычная (8 на клетку)', 'Normal (8 per tile)')}</option>
        <option value={12}>{tl('Высокая (12 на клетку)', 'High (12 per tile)')}</option>
        <option value={16}>{tl('Очень высокая (16 на клетку)', 'Very high (16 per tile)')}</option>
      </select>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="flex max-h-full w-[860px] max-w-full flex-col gap-3 overflow-y-auto rounded-2xl border border-[#242d3d] bg-[#121826] p-4 text-[11px] text-slate-200">
        <div className="flex items-center">
          <div className="text-sm font-bold text-white">{title}</div>
          <button className={`${ghost} ml-auto`} disabled={!!busy} onClick={onClose}><X className="h-3.5 w-3.5" /></button>
        </div>
        <div className="text-slate-400">{hint}</div>

        {(kind === 'photos' || kind === 'image') && (
          <div className={`grid gap-2 ${kind === 'photos' ? 'grid-cols-5' : 'grid-cols-2'}`}>
            {(kind === 'photos' ? VIEWS : (['front'] as const)).map((v) => (
              <div
                key={v}
                data-photo-slot={v}
                className={`flex flex-col items-center gap-1 rounded-xl border p-2 ${
                  editView === v ? 'border-[#feae34] bg-[#feae34]/10' : photos[v]?.mask.problem ? 'border-[#e43b44]/70 bg-[#0b0f17]' : photos[v] ? 'border-[#63c74d]/60 bg-[#0b0f17]' : 'border-dashed border-[#3a4466] bg-[#0b0f17]'
                }`}
              >
                <span className="font-semibold">{kind === 'image' ? tl('Картинка *', 'Image *') : viewName[v]}</span>
                {photos[v] ? (
                  <button className="w-full cursor-pointer" title={tl('Проверить и поправить', 'Check and fix')} onClick={() => setEditView(v)}>
                    <MaskPreview photo={photos[v]!.photo} mask={photos[v]!.mask} className="h-20 w-full object-contain" />
                  </button>
                ) : (
                  <label className="flex h-20 w-full cursor-pointer items-center justify-center hover:text-[#feae34]">
                    <Camera className="h-8 w-8 text-slate-600" />
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(v, e.target.files?.[0])} />
                  </label>
                )}
                {photos[v] && (
                  <div className="flex w-full items-center justify-between gap-1 text-[10px]">
                    <span className={photos[v]!.mask.problem ? 'text-[#f6757a]' : 'text-[#63c74d]'}>{photos[v]!.mask.problem ? tl('⚠ проверьте', '⚠ check') : tl('✓ объект найден', '✓ object found')}</span>
                    <label className="cursor-pointer text-slate-400 hover:text-white">
                      {tl('заменить', 'replace')}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(v, e.target.files?.[0])} />
                    </label>
                    {v !== 'front' && <button className="cursor-pointer text-slate-400 hover:text-white" onClick={() => { setPhotos((p) => { const n = { ...p }; delete n[v]; return n; }); if (editView === v) setEditView(null); }}>✕</button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {(kind === 'photos' || kind === 'image') && editView && photos[editView] && (
          <>
            {photos[editView]!.mask.problem && (
              <div className="rounded-lg border border-[#e43b44]/50 bg-[#e43b44]/10 p-2 text-[#f6757a]">⚠ {problemText(photos[editView]!.mask.problem)}</div>
            )}
            <PhotoMaskEditor
              title={kind === 'image' ? tl('Картинка', 'Image') : viewName[editView].replace(' *', '')}
              photo={photos[editView]!.photo}
              mask={photos[editView]!.mask}
              onChange={(p) => updatePhoto(editView, p)}
            />
          </>
        )}
        {(kind === 'glb' || kind === 'vox') && (
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#3a4466] bg-[#0b0f17] p-3 hover:border-[#feae34]">
            <FileBox className="h-5 w-5 text-[#feae34]" />
            <span>{file ? file.name : tl('Выберите файл…', 'Choose a file…')}</span>
            <input type="file" accept={accept} className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
        )}

        {sizeRow}
        {kind === 'image' && (
          <label className="flex items-center gap-2">
            <span className="text-slate-400">{tl('Толщина (кубиков)', 'Thickness (voxels)')}</span>
            <input type="range" min={1} max={fd * res} value={Math.min(depth, fd * res)} onChange={(e) => setDepth(+e.target.value)} />
            <span>{Math.min(depth, fd * res)}</span>
          </label>
        )}
        {kind === 'glb' && (
          <label className="flex items-center gap-2">
            <span className="text-slate-400">{tl('Макс. высота (кубиков)', 'Max height (voxels)')}</span>
            <input type="range" min={4} max={MAX_H} value={maxH} onChange={(e) => setMaxH(+e.target.value)} />
            <span>{maxH}</span>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-400">{tl('Цвета', 'Colours')}</span>
          <label className="flex items-center gap-1"><input type="radio" checked={colors === 'style'} onChange={() => setColors('style')} />{tl('Палитра IndieForge (как встроенные объекты)', 'IndieForge palette (like built-in objects)')}</label>
          <label className="flex items-center gap-1"><input type="radio" checked={colors === 'original'} onChange={() => setColors('original')} />{tl('Свои цвета (16 оттенков)', 'Original colours (16 shades)')}</label>
        </div>
        {err && <div className="rounded-lg border border-[#e43b44]/50 bg-[#e43b44]/10 p-2 text-[#f6757a]">{err}</div>}
        <div className="flex items-center justify-end gap-2">
          {busy && <span className="text-slate-400">{busy}</span>}
          {problems.length > 0 && !busy && (
            <span className="text-[#f6757a]">
              {forced
                ? tl('Фон отделён не на всех фото — результат может быть неточным.', 'The background is not separated on every photo — the result may be inaccurate.')
                : tl(`Проблемы на фото: ${problems.map((v) => viewName[v].replace(' *', '')).join(', ')}`, `Problems on: ${problems.map((v) => viewName[v].replace(' *', '')).join(', ')}`)}
            </span>
          )}
          <button className={problems.length && forced ? `${btn} border-[#e43b44] bg-[#e43b44]/20 text-[#f6757a]` : primary} disabled={!ready || !!busy} onClick={run}>
            {problems.length && forced ? tl('Всё равно создать', 'Create anyway') : problems.length ? tl('Проверить фото', 'Review photos') : tl('Создать объект', 'Create object')}
          </button>
        </div>
      </div>
    </div>
  );
};
