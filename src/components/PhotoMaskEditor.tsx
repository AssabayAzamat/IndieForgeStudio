import React, { useEffect, useRef, useState } from 'react';
import { BoxSelect, Brush, Eraser, RotateCcw } from 'lucide-react';
import { tl } from '../i18n/extra';
import type { MaskResult, PhotoWork } from '../utils/voxelConvert';

type MTool = 'rect' | 'obj' | 'bg';

/** Draws the photo with the background dimmed and the object outlined (used for previews and the editor). */
export function drawMaskPreview(cv: HTMLCanvasElement, p: PhotoWork, m: MaskResult, opts: { rect?: boolean } = {}) {
  cv.width = p.W;
  cv.height = p.H;
  const g = cv.getContext('2d')!;
  const img = new ImageData(new Uint8ClampedArray(p.px), p.W, p.H);
  const d = img.data;
  for (let i = 0; i < p.W * p.H; i++) {
    if (!m.fg[i]) {
      // background: dark, desaturated, striped
      const x = i % p.W, y = (i / p.W) | 0;
      const l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
      const k = (x + y) % 8 < 4 ? 0.22 : 0.32;
      d[i * 4] = l * k + 20; d[i * 4 + 1] = l * k + 24; d[i * 4 + 2] = l * k + 38; d[i * 4 + 3] = 255;
    } else {
      d[i * 4 + 3] = 255;
      // outline
      const x = i % p.W, y = (i / p.W) | 0;
      const edge = x === 0 || y === 0 || x === p.W - 1 || y === p.H - 1 || !m.fg[i - 1] || !m.fg[i + 1] || !m.fg[i - p.W] || !m.fg[i + p.W];
      if (edge) { d[i * 4] = 254; d[i * 4 + 1] = 231; d[i * 4 + 2] = 97; }
    }
  }
  g.putImageData(img, 0, 0);
  if (opts.rect) {
    const [x0, y0, x1, y1] = p.rect;
    g.strokeStyle = '#2ce8f5';
    g.lineWidth = Math.max(1, p.W / 240);
    g.setLineDash([6, 4]);
    g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0);
  }
}

export const MaskPreview: React.FC<{ photo: PhotoWork; mask: MaskResult; className?: string }> = ({ photo, mask, className }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (ref.current) drawMaskPreview(ref.current, photo, mask);
  }, [photo, mask]);
  return <canvas ref={ref} className={className} style={{ imageRendering: 'auto' }} />;
};

export const problemText = (pr: MaskResult['problem']) =>
  pr === 'no_bg'
    ? tl('Фон не отделился: объектом считается почти весь кадр. Обведите объект рамкой или закрасьте фон кистью.', 'The background was not separated: almost the whole picture counts as the object. Draw a box around the object or paint the background.')
    : pr === 'edges'
      ? tl('Объект упирается в края кадра — скорее всего, фон захвачен. Обведите объект рамкой.', 'The object touches the picture edges — the background was probably included. Draw a box around the object.')
      : pr === 'ragged'
        ? tl('Контур получился рваным — объект и фон похожи по цвету или фон пёстрый. Обведите объект рамкой и поправьте кистью.', 'The outline is ragged — the object and background have similar colours or the background is busy. Draw a box around the object and fix it with the brush.')
      : pr === 'empty'
        ? tl('Объект не найден. Уменьшите «Отделение от фона» или отметьте объект кистью.', 'No object found. Lower “Background removal” or mark the object with the brush.')
        : '';

/**
 * Full mask editor: drag a box around the object, paint “object” / “background” strokes, tune the
 * background tolerance. Every change recomputes the mask so the user sees exactly what will be built.
 */
export const PhotoMaskEditor: React.FC<{
  photo: PhotoWork;
  mask: MaskResult;
  onChange: (p: PhotoWork) => void;
  title: string;
}> = ({ photo, mask, onChange, title }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<MTool>('rect');
  const [size, setSize] = useState(10);
  const drag = useRef<null | { x: number; y: number; paint?: Uint8Array }>(null);
  const [live, setLive] = useState<[number, number, number, number] | null>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    drawMaskPreview(cv, photo, mask, { rect: true });
    if (live) {
      const g = cv.getContext('2d')!;
      g.strokeStyle = '#fee761';
      g.setLineDash([4, 3]);
      g.lineWidth = Math.max(1, photo.W / 200);
      g.strokeRect(live[0], live[1], live[2] - live[0], live[3] - live[1]);
    }
  }, [photo, mask, live]);

  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [
      Math.max(0, Math.min(photo.W - 1, Math.floor(((e.clientX - r.left) / r.width) * photo.W))),
      Math.max(0, Math.min(photo.H - 1, Math.floor(((e.clientY - r.top) / r.height) * photo.H))),
    ] as const;
  };
  const dab = (paint: Uint8Array, x: number, y: number) => {
    const rad = Math.max(1, Math.round((size / 100) * Math.max(photo.W, photo.H) * 0.25));
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (dx * dx + dy * dy > rad * rad) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= photo.W || yy >= photo.H) continue;
      paint[yy * photo.W + xx] = tool === 'obj' ? 1 : 2;
    }
  };
  const down = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    if (tool === 'rect') { drag.current = { x, y }; setLive([x, y, x, y]); return; }
    const paint = photo.paint.slice();
    dab(paint, x, y);
    drag.current = { x, y, paint };
    onChange({ ...photo, paint });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const [x, y] = pos(e);
    if (tool === 'rect') { setLive([Math.min(drag.current.x, x), Math.min(drag.current.y, y), Math.max(drag.current.x, x), Math.max(drag.current.y, y)]); return; }
    const paint = drag.current.paint!;
    // fill the gap between pointer events
    const steps = Math.max(1, Math.ceil(Math.hypot(x - drag.current.x, y - drag.current.y)));
    for (let k = 1; k <= steps; k++) dab(paint, Math.round(drag.current.x + ((x - drag.current.x) * k) / steps), Math.round(drag.current.y + ((y - drag.current.y) * k) / steps));
    drag.current.x = x; drag.current.y = y;
    onChange({ ...photo, paint: paint.slice() });
  };
  const up = () => {
    if (tool === 'rect' && live && live[2] - live[0] > 4 && live[3] - live[1] > 4) onChange({ ...photo, rect: live });
    drag.current = null;
    setLive(null);
  };

  const b = 'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer';
  const on = `${b} border-[#feae34] bg-[#feae34]/15 text-[#fee761]`;
  const off = `${b} border-[#242d3d] bg-[#181f2e] text-slate-200 hover:border-slate-500`;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#242d3d] bg-[#0b0f17] p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 font-semibold text-white">{title}</span>
        <button className={tool === 'rect' ? on : off} onClick={() => setTool('rect')}><BoxSelect className="h-3.5 w-3.5" />{tl('Рамка', 'Box')}</button>
        <button className={tool === 'obj' ? on : off} onClick={() => setTool('obj')}><Brush className="h-3.5 w-3.5" />{tl('Кисть: объект', 'Brush: object')}</button>
        <button className={tool === 'bg' ? on : off} onClick={() => setTool('bg')}><Eraser className="h-3.5 w-3.5" />{tl('Кисть: фон', 'Brush: background')}</button>
        {tool !== 'rect' && (
          <label className="flex items-center gap-1 text-slate-400">
            {tl('Размер', 'Size')}
            <input type="range" min={2} max={40} value={size} onChange={(e) => setSize(+e.target.value)} />
          </label>
        )}
        <button className={`${off} ml-auto`} onClick={() => onChange({ ...photo, rect: [0, 0, photo.W - 1, photo.H - 1], paint: new Uint8Array(photo.W * photo.H) })}>
          <RotateCcw className="h-3.5 w-3.5" />{tl('Сбросить', 'Reset')}
        </button>
      </div>
      <div className="flex justify-center">
        <canvas
          ref={ref}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          className="max-h-[46vh] max-w-full cursor-crosshair rounded-lg"
          style={{ aspectRatio: `${photo.W} / ${photo.H}`, touchAction: 'none' }}
        />
      </div>
      <label className="flex items-center gap-2">
        <span className="text-slate-400">{tl('Отделение от фона', 'Background removal')}</span>
        <input type="range" min={10} max={140} value={photo.tolerance} disabled={photo.hasAlpha} onChange={(e) => onChange({ ...photo, tolerance: +e.target.value })} />
        <span>{photo.hasAlpha ? tl('прозрачный фон', 'transparent background') : photo.tolerance}</span>
        <span className="ml-auto text-slate-500">{tl('объект', 'object')}: {Math.round(mask.frac * 100)}%</span>
      </label>
      <div className="text-[10px] text-slate-500">
        {tl('Жёлтый контур — то, что станет объектом. Тёмное с полосками — фон. Рамка ограничивает область объекта, кисти исправляют ошибки.', 'Yellow outline = what becomes the object. Dark striped = background. The box limits where the object is; the brushes fix mistakes.')}
      </div>
    </div>
  );
};
