import React, { useRef, useState } from 'react';
import type { GameCharacter, SpriteArt } from '../types/game';
import { vnKit } from '../utils/vnKit';
import { optimizeImportedImageDataUrl } from '../utils/imageOptimizer';
import { tl } from '../i18n/extra';

const readFile = (f: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
const baseName = (f: File) => f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim() || 'image';

/**
 * Visual-novel sprites: body poses + faces drawn on top (same-size transparent PNGs), or simply one full image
 * per emotion (poses only). Each story line then picks a pose and a face.
 */
export const SpriteLayersEditor: React.FC<{
  character: GameCharacter;
  update: (patch: Partial<GameCharacter>) => void;
}> = ({ character, update }) => {
  const poses = character.spritePoses || [];
  const faces = character.spriteFaces || [];
  const [pose, setPose] = useState<string>('');
  const [face, setFace] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const poseInput = useRef<HTMLInputElement | null>(null);
  const faceInput = useRef<HTMLInputElement | null>(null);

  const add = async (files: FileList | null, kind: 'pose' | 'face') => {
    if (!files || !files.length) return;
    setBusy(true);
    try {
      const list: SpriteArt[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const raw = await readFile(f);
        const opt = await optimizeImportedImageDataUrl(raw, 1600, 1600);
        list.push({ id: `${kind}_${Date.now()}_${list.length}_${Math.random().toString(36).slice(2, 6)}`, name: baseName(f), dataUrl: opt.dataUrl });
      }
      if (kind === 'pose') update({ spritePoses: [...poses, ...list] });
      else update({ spriteFaces: [...faces, ...list] });
    } finally {
      setBusy(false);
    }
  };
  const rename = (kind: 'pose' | 'face', id: string, name: string) =>
    kind === 'pose'
      ? update({ spritePoses: poses.map((p) => (p.id === id ? { ...p, name } : p)) })
      : update({ spriteFaces: faces.map((p) => (p.id === id ? { ...p, name } : p)) });
  const remove = (kind: 'pose' | 'face', id: string) =>
    kind === 'pose'
      ? update({ spritePoses: poses.filter((p) => p.id !== id) })
      : update({ spriteFaces: faces.filter((p) => p.id !== id) });
  const makeFirst = (kind: 'pose' | 'face', id: string) => {
    const arr = kind === 'pose' ? poses : faces;
    const it = arr.find((p) => p.id === id);
    if (!it) return;
    const next = [it, ...arr.filter((p) => p.id !== id)];
    update(kind === 'pose' ? { spritePoses: next } : { spriteFaces: next });
  };

  const previewHtml = poses.length ? vnKit.layeredSprite(poses, faces, `L:${pose}|${face}`) : '';

  const grid = (kind: 'pose' | 'face', arr: SpriteArt[], sel: string, setSel: (v: string) => void) => (
    <div className="grid grid-cols-3 gap-1.5">
      {arr.map((a, i) => {
        const on = (sel || arr[0]?.id) === a.id;
        return (
          <div key={a.id} data-sprite-item={kind} className={`rounded-lg border p-1 space-y-1 ${on ? 'border-[#feae34] bg-[#feae34]/10' : 'border-[#242d3d] bg-[#0b0f17]'}`}>
            <button onClick={() => setSel(a.id)} className="block w-full h-16 cursor-pointer" title={tl('Показать в превью', 'Show in preview')}>
              <img src={a.dataUrl} alt="" className="w-full h-full object-contain" />
            </button>
            <input
              value={a.name}
              onChange={(e) => rename(kind, a.id, e.target.value)}
              className="w-full rounded border border-[#242d3d] bg-[#161c2a] px-1 py-0.5 text-[10px] text-white"
            />
            <div className="flex items-center justify-between text-[9px]">
              {i === 0 ? (
                <span className="text-emerald-300">{tl('по умолчанию', 'default')}</span>
              ) : (
                <button onClick={() => makeFirst(kind, a.id)} className="text-slate-400 hover:text-white cursor-pointer">
                  {tl('сделать основной', 'make default')}
                </button>
              )}
              <button onClick={() => remove(kind, a.id)} className="text-slate-500 hover:text-rose-400 cursor-pointer">
                ✕
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div data-sprite-layers="" className="rounded-xl border border-[#b55088]/35 bg-[#b55088]/5 p-3 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#f4a7d3]">{tl('Спрайты для новеллы: позы и лица', 'Novel sprites: poses & faces')}</div>
        {busy && <span className="text-[10px] text-slate-400">{tl('Загрузка…', 'Loading…')}</span>}
      </div>
      <p className="text-[10px] text-slate-400 leading-relaxed">
        {tl(
          'Позы — картинки персонажа целиком (руки вниз, руки вверх, наклон…). Лица — картинки того же размера с прозрачным фоном, где нарисовано только лицо: они кладутся поверх позы. Лица можно не загружать — тогда каждая поза это готовая эмоция. В каждом шаге сюжета вы выбираете позу и лицо.',
          'Poses are full images of the character (arms down, arms up, leaning…). Faces are same-size transparent images with only the face — they are drawn on top of the pose. Faces are optional: without them every pose is a ready emotion. Each story step picks a pose and a face.',
        )}
      </p>
      <div className="grid grid-cols-[1fr_150px] gap-3">
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                {tl('Позы', 'Poses')} <span className="text-slate-500">({poses.length})</span>
              </span>
              <button data-add-poses="" onClick={() => poseInput.current?.click()} className="rounded-lg border border-[#b55088]/50 px-2 py-0.5 text-[10px] text-[#f4a7d3] hover:bg-[#b55088]/15 cursor-pointer">
                + {tl('Загрузить позы (можно несколько файлов)', 'Upload poses (several files at once)')}
              </button>
            </div>
            {poses.length ? grid('pose', poses, pose, setPose) : <div className="text-[10px] text-slate-500">{tl('Пока нет — персонаж рисуется обычным портретом.', 'None yet — the character uses the regular portrait.')}</div>}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                {tl('Лица', 'Faces')} <span className="text-slate-500">({faces.length})</span>
              </span>
              <button data-add-faces="" onClick={() => faceInput.current?.click()} disabled={!poses.length} className="rounded-lg border border-[#b55088]/50 px-2 py-0.5 text-[10px] text-[#f4a7d3] hover:bg-[#b55088]/15 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                + {tl('Загрузить лица', 'Upload faces')}
              </button>
            </div>
            {faces.length ? grid('face', faces, face, setFace) : <div className="text-[10px] text-slate-500">{tl('Необязательно.', 'Optional.')}</div>}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-[10px] text-slate-400">{tl('Как выглядит', 'Preview')}</div>
          <div className="vnk-cha relative h-56 rounded-lg border border-[#242d3d] bg-[repeating-conic-gradient(#1b2232_0%_25%,#141a26_0%_50%)] [background-size:16px_16px]" dangerouslySetInnerHTML={{ __html: previewHtml }} />
        </div>
      </div>
      <input ref={poseInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void add(e.target.files, 'pose'); e.target.value = ''; }} />
      <input ref={faceInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void add(e.target.files, 'face'); e.target.value = ''; }} />
    </div>
  );
};

/** Pose / face picker for a story step (only for characters that have layered sprites). */
export const SpriteLayerPicker: React.FC<{
  character: GameCharacter;
  pose?: string;
  face?: string;
  onChange: (p: { pose?: string; face?: string }) => void;
}> = ({ character, pose, face, onChange }) => {
  const poses = character.spritePoses || [];
  const faces = character.spriteFaces || [];
  const chip = (kind: 'pose' | 'face', a: SpriteArt | null, on: boolean) => (
    <button
      key={a ? a.id : 'keep'}
      data-pick={kind}
      onClick={() => onChange(kind === 'pose' ? { pose: a?.id, face } : { pose, face: a?.id })}
      title={a ? a.name : tl('Как в прошлой реплике, пока персонаж на сцене; если он только появился — основная', 'Same as the previous line while the character stays on stage; the default one when they just appear')}
      className={`flex flex-col items-center rounded-md border p-0.5 w-14 cursor-pointer ${on ? 'border-[#feae34] bg-[#feae34]/15' : 'border-[#242d3d] bg-[#0b0f17] hover:border-slate-500'}`}
    >
      {a ? <img src={a.dataUrl} alt="" className="h-10 w-full object-contain" /> : <span className="h-10 flex items-center text-[16px] text-slate-500">↺</span>}
      <span className="w-full truncate text-center text-[9px] text-slate-300">{a ? a.name : tl('как было', 'keep')}</span>
    </button>
  );
  return (
    <div data-layer-picker="" className="space-y-1.5">
      <div className="text-[10px] text-slate-400">{tl('Поза', 'Pose')}</div>
      <div className="flex flex-wrap gap-1">
        {chip('pose', null, !pose)}
        {poses.map((a) => chip('pose', a, pose === a.id))}
      </div>
      {faces.length > 0 && (
        <>
          <div className="text-[10px] text-slate-400">{tl('Лицо', 'Face')}</div>
          <div className="flex flex-wrap gap-1">
            {chip('face', null, !face)}
            {faces.map((a) => chip('face', a, face === a.id))}
          </div>
        </>
      )}
    </div>
  );
};
