import React, { useCallback, useEffect, useRef, useState } from 'react';
import { kbd } from '../utils/platform';
import { Eraser, Paintbrush, Undo2, Wand2, X } from 'lucide-react';
import {
  brush,
  buildMask,
  compose,
  loadCutoutWork,
  removeEnclosed,
  trimToDataUrl,
  wandErase,
  type CutoutWork,
} from '../utils/removeBackground';
import { tl } from '../i18n/extra';

type Tool = 'wand' | 'erase' | 'restore';

const BACKDROPS: Record<string, string> = {
  checker: 'repeating-conic-gradient(#3a4254 0 25%, #262c3a 0 50%) 0 0/22px 22px',
  dark: '#0b0f17',
  light: '#f4f1ea',
  pink: 'linear-gradient(180deg,#ffd6e7,#ff9cc9)',
  green: '#22c55e',
};

/**
 * Manual cut-out editor: automatic background removal with a sensitivity slider, plus a magic wand
 * (click a leftover area to remove it), an eraser and a restore brush. Works on the ORIGINAL upload,
 * so every change can be undone or restored.
 */
export const CutoutEditor: React.FC<{
  original: string;
  ru: boolean;
  onApply: (dataUrl: string) => void;
  onClose: () => void;
}> = ({ original, ru, onApply, onClose }) => {
  void ru;
  const L = tl;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workRef = useRef<CutoutWork | null>(null);
  const maskRef = useRef<Uint8ClampedArray | null>(null);
  const undoRef = useRef<Uint8ClampedArray[]>([]);
  const paintingRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [tolerance, setTolerance] = useState(30);
  const [tool, setTool] = useState<Tool>('wand');
  const [size, setSize] = useState(18);
  const [backdrop, setBackdrop] = useState<keyof typeof BACKDROPS>('checker');
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [, setVersion] = useState(0);

  const redraw = useCallback(() => {
    const work = workRef.current;
    const mask = maskRef.current;
    const c = canvasRef.current;
    if (!work || !mask || !c) return;
    c.width = work.w;
    c.height = work.h;
    c.getContext('2d')!.putImageData(compose(work, mask), 0, 0);
  }, []);

  useEffect(() => {
    let alive = true;
    void loadCutoutWork(original).then((w) => {
      if (!alive || !w) return;
      workRef.current = w;
      maskRef.current = buildMask(w, 30);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [original]);

  useEffect(() => {
    if (ready) redraw();
  }, [ready, redraw]);

  const pushUndo = () => {
    if (!maskRef.current) return;
    undoRef.current = [...undoRef.current.slice(-24), maskRef.current.slice()];
    setVersion((v) => v + 1);
  };
  const undo = () => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    maskRef.current = prev;
    setVersion((v) => v + 1);
    redraw();
  };
  const recompute = (tol: number) => {
    if (!workRef.current) return;
    pushUndo();
    maskRef.current = buildMask(workRef.current, tol);
    redraw();
  };

  const toImage = (e: React.MouseEvent) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height,
      scale: c.width / r.width,
    };
  };
  const onDown = (e: React.MouseEvent) => {
    const work = workRef.current;
    const mask = maskRef.current;
    if (!work || !mask) return;
    const p = toImage(e);
    pushUndo();
    if (tool === 'wand') {
      wandErase(work, mask, p.x, p.y, tolerance);
    } else {
      paintingRef.current = true;
      brush(work, mask, p.x, p.y, size * p.scale, tool === 'restore');
    }
    redraw();
  };
  const onMove = (e: React.MouseEvent) => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (r) setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
    if (!paintingRef.current || !workRef.current || !maskRef.current) return;
    const p = toImage(e);
    brush(workRef.current, maskRef.current, p.x, p.y, size * p.scale, tool === 'restore');
    redraw();
  };
  const stopPaint = () => {
    paintingRef.current = false;
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const apply = () => {
    if (!workRef.current || !maskRef.current) return;
    const url = trimToDataUrl(compose(workRef.current, maskRef.current));
    if (url) onApply(url);
  };

  const toolBtn = (id: Tool, icon: React.ReactNode, label: string, hint: string) => (
    <button
      onClick={() => setTool(id)}
      title={hint}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
        tool === id ? 'border-[#2ce8f5] bg-[#2ce8f5]/15 text-white' : 'border-[#242d3d] bg-[#0b0f17] text-slate-300 hover:border-slate-500'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-4" onMouseUp={stopPaint}>
      <div className="flex h-full max-h-[920px] w-full max-w-[1180px] flex-col rounded-2xl border border-[#242d3d] bg-[#121722] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#242d3d] px-4 py-2.5">
          <div className="text-sm font-bold text-white">✂ {L('Вырез персонажа', 'Character cut-out')}</div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#242d3d] px-4 py-2.5">
          {toolBtn('wand', <Wand2 className="h-3.5 w-3.5" />, L('Волшебная палочка', 'Magic wand'), L('Клик по остатку фона — удалит всю похожую область', 'Click leftover background to remove the whole similar area'))}
          {toolBtn('erase', <Eraser className="h-3.5 w-3.5" />, L('Ластик', 'Eraser'), L('Стереть вручную', 'Erase by hand'))}
          {toolBtn('restore', <Paintbrush className="h-3.5 w-3.5" />, L('Вернуть', 'Restore'), L('Вернуть случайно удалённое', 'Bring back what was removed by mistake'))}
          <button
            onClick={() => {
              if (!workRef.current || !maskRef.current) return;
              pushUndo();
              removeEnclosed(workRef.current, maskRef.current, tolerance);
              redraw();
            }}
            title={L('Удалить замкнутые участки цвета фона: между прядями, между рукой и телом', 'Remove enclosed background-coloured gaps: between hair strands, arm and body')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#feae34]/50 bg-[#feae34]/10 px-3 py-1.5 text-xs font-semibold text-[#fee761] cursor-pointer"
          >
            ◌ {L('Убрать просветы', 'Clear gaps')}
          </button>
          <button
            onClick={undo}
            disabled={undoRef.current.length === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-[#242d3d] bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" /> {kbd('Ctrl+Z')}
          </button>
          <label className="ml-2 flex items-center gap-2 text-[11px] text-slate-300">
            {L('Чувствительность', 'Sensitivity')}
            <input
              type="range"
              min={8}
              max={90}
              value={tolerance}
              onChange={(e) => setTolerance(Number(e.target.value))}
              onMouseUp={() => recompute(tolerance)}
              onKeyUp={() => recompute(tolerance)}
              className="w-28"
            />
            <span className="w-6 text-[#2ce8f5]">{tolerance}</span>
          </label>
          {tool !== 'wand' && (
            <label className="flex items-center gap-2 text-[11px] text-slate-300">
              {L('Кисть', 'Brush')}
              <input type="range" min={3} max={80} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-24" />
            </label>
          )}
          <div className="ml-auto flex items-center gap-1">
            {(Object.keys(BACKDROPS) as (keyof typeof BACKDROPS)[]).map((k) => (
              <button
                key={k}
                onClick={() => setBackdrop(k)}
                title={L('Фон для проверки краёв', 'Backdrop to check edges')}
                className={`h-6 w-6 rounded-md border cursor-pointer ${backdrop === k ? 'border-[#2ce8f5]' : 'border-[#242d3d]'}`}
                style={{ background: BACKDROPS[k] }}
              />
            ))}
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4" style={{ background: BACKDROPS[backdrop] }}>
          {!ready && <div className="text-sm text-slate-300">{L('Загрузка…', 'Loading…')}</div>}
          <div className="relative max-h-full" style={{ display: ready ? 'block' : 'none' }}>
            <canvas
              ref={canvasRef}
              onMouseDown={onDown}
              onMouseMove={onMove}
              onMouseLeave={() => {
                setCursor(null);
                stopPaint();
              }}
              className="block max-h-[calc(100vh-260px)] max-w-full"
              style={{ cursor: tool === 'wand' ? 'crosshair' : 'none' }}
            />
            {cursor && tool !== 'wand' && (
              <div
                className="pointer-events-none absolute rounded-full border-2"
                style={{
                  left: cursor.x - size,
                  top: cursor.y - size,
                  width: size * 2,
                  height: size * 2,
                  borderColor: tool === 'erase' ? '#ff6ab0' : '#63c74d',
                  boxShadow: '0 0 0 1px rgba(0,0,0,.6)',
                }}
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#242d3d] px-4 py-2.5">
          <span className="text-[11px] text-slate-400">
            {L(
              'Совет: палочкой кликните по белым остаткам (например, между рукой и телом), ластиком подчистите края, кистью «Вернуть» восстановите лишнее удалённое.',
              'Tip: click white leftovers (e.g. between arm and body) with the wand, clean edges with the eraser, bring back mistakes with Restore.',
            )}
          </span>
          <div className="flex shrink-0 gap-2">
            <button onClick={onClose} className="rounded-lg border border-[#242d3d] px-3 py-1.5 text-xs text-slate-300 cursor-pointer">
              {L('Отмена', 'Cancel')}
            </button>
            <button
              onClick={apply}
              disabled={!ready}
              className="rounded-lg bg-[#ff6ab0] px-4 py-1.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {L('Применить', 'Apply')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
