import React, { useEffect, useMemo, useRef } from 'react';
import type { CharacterAvatarConfig } from '../types/game';
import { chibiSheet } from '../engine3d/chibi';

/** Animated preview of the 32×32 chibi used on maps (cycles idle → walk down → walk side). */
export const ChibiPreview: React.FC<{ avatar: CharacterAvatarConfig; size?: number }> = ({ avatar, size = 64 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const sheet = useMemo(() => chibiSheet(avatar), [avatar]);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const c = ref.current;
      if (!c) return;
      const g = c.getContext('2d')!;
      const t = (now - t0) / 1000;
      const phase = Math.floor(t / 2.4) % 3; // idle, walk down, walk side
      const row = phase === 0 ? 0 : phase === 1 ? 1 : 3;
      const col = Math.floor(t * (phase === 0 ? 3 : 7)) % 4;
      g.clearRect(0, 0, c.width, c.height);
      g.imageSmoothingEnabled = false;
      g.drawImage(sheet, col * 32, row * 32, 32, 32, 0, 0, c.width, c.height);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sheet]);
  return <canvas ref={ref} width={size} height={size} style={{ width: size, height: size, imageRendering: 'pixelated' }} />;
};
