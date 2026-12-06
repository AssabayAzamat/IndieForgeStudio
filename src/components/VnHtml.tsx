import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CharacterExpression, GameCharacter } from '../types/game';
import { vnKit } from '../utils/vnKit';
import { CharacterAvatar } from './CharacterAvatar';

let cssInjected = false;
function ensureVnCss() {
  if (cssInjected || typeof document === 'undefined') return;
  cssInjected = true;
  const st = document.createElement('style');
  st.setAttribute('data-vnkit', '1');
  st.textContent = vnKit.css();
  document.head.appendChild(st);
}

const portraitCache = new WeakMap<GameCharacter, Map<string, string>>();
/** Cut-out bust (custom art or generated avatar) as static HTML for the VN stage. */
export function vnPortraitHtml(character: GameCharacter | undefined, expression?: CharacterExpression | string): string {
  if (!character) return '';
  // layered visual-novel sprite (pose + face) wins over everything else
  if (character.spritePoses?.length) return vnKit.layeredSprite(character.spritePoses, character.spriteFaces || [], expression);
  let m = portraitCache.get(character);
  if (!m) {
    m = new Map();
    portraitCache.set(character, m);
  }
  const key = expression || character.defaultExpression || 'neutral';
  let html = m.get(key);
  if (html === undefined) {
    // Full-body art first (it is what stands on stage); the face crop is only a fallback.
    const art =
      (character.avatarMode === 'custom' ? character.customImageDataUrl : undefined) || character.faceImageDataUrl;
    html = art
      ? `<img src="${art.replace(/"/g, '&quot;')}" alt="" style="width:100%;height:100%;object-fit:contain">`
      : renderToStaticMarkup(<CharacterAvatar character={character} expression={(/^L:/.test(key) ? 'neutral' : key) as CharacterExpression} size={256} bare />);
    m.set(key, html);
  }
  return html;
}

/**
 * Hosts a VN-kit HTML string. Clicks on `[data-act]` are forwarded to onAct; panels marked
 * `data-stop` swallow clicks so overlays don't close when clicking inside them.
 */
export const VnHtml: React.FC<{
  html: string;
  onAct?: (act: string, el: HTMLElement) => void;
  onMouseDown?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onRendered?: (root: HTMLDivElement) => void;
  className?: string;
  style?: React.CSSProperties;
}> = ({ html, onAct, onMouseDown, onRendered, className, style }) => {
  ensureVnCss();
  const ref = useRef<HTMLDivElement | null>(null);
  const renderedRef = useRef(onRendered);
  renderedRef.current = onRendered;
  useLayoutEffect(() => {
    if (ref.current) renderedRef.current?.(ref.current);
  }, [html]);
  useEffect(() => {
    const el = ref.current?.querySelector('[data-scroll-end]');
    if (el) el.scrollTop = el.scrollHeight;
  }, [html]);
  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'absolute', inset: 0, ...style }}
      onMouseDown={onMouseDown}
      onClick={(e) => {
        const el = (e.target as HTMLElement).closest('[data-act],[data-stop]') as HTMLElement | null;
        if (!el || !el.hasAttribute('data-act')) return;
        e.stopPropagation();
        onAct?.(el.getAttribute('data-act') || '', el);
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

/** A character placed inside a scene, drawn as a cut-out sprite (same markup as the exported game). */
export const PlacedCharacterSprite: React.FC<{
  character: GameCharacter;
  placement: { characterId?: string; xPct: number; yPct: number; scale: number; expression?: CharacterExpression };
  speaker?: SceneSpeaker;
}> = ({ character, placement, speaker }) => {
  const st = vnKit.placedState(placement, speaker);
  return (
    <div
      className="contents"
      dangerouslySetInnerHTML={{
        __html: vnKit.placed(placement, vnPortraitHtml(character, st.expr || character.defaultExpression), st.dim),
      }}
    />
  );
};

/** Who is talking right now: their placed sprite takes the line's expression, the others can dim. */
export interface SceneSpeaker {
  characterId?: string;
  expression?: CharacterExpression;
  dim?: boolean;
}
