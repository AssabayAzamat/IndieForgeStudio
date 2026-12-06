import React from 'react';
import type { CharacterStickerType, ScenePropType } from '../types/game';
import {
  SCENE_PROP_CATALOG,
  SCENE_PROP_CATEGORIES,
  SCENE_PROP_SVG_MAP,
} from '../utils/scenePropCatalog';

export { SCENE_PROP_CATALOG, SCENE_PROP_CATEGORIES, SCENE_PROP_SVG_MAP };

export const CHARACTER_STICKER_CATALOG: {
  type: CharacterStickerType;
  label: string;
  color: string;
}[] = [
  { type: 'sword', label: 'Hero Sword', color: '#38bdf8' },
  { type: 'staff', label: 'Magic Staff', color: '#c084fc' },
  { type: 'shield', label: 'Knight Shield', color: '#94a3b8' },
  { type: 'book', label: 'Spell Book', color: '#f59e0b' },
  { type: 'orb', label: 'Floating Orb', color: '#22d3ee' },
  { type: 'cat', label: 'Spirit Cat', color: '#fb923c' },
  { type: 'wings', label: 'Angel Wings', color: '#e2e8f0' },
  { type: 'sparkles', label: 'Aura Sparkles', color: '#fde047' },
];

export const ScenePropGraphic: React.FC<{
  type: ScenePropType;
  customImageDataUrl?: string;
  size?: number;
}> = ({ type, customImageDataUrl, size = 96 }) => {
  if (type === 'custom' && customImageDataUrl) {
    return (
      <img
        src={customImageDataUrl}
        alt="Object"
        style={{ width: size, height: size }}
        className="object-contain pointer-events-none select-none"
      />
    );
  }
  const svgInner =
    type !== 'custom' && SCENE_PROP_SVG_MAP[type]
      ? SCENE_PROP_SVG_MAP[type]
      : SCENE_PROP_SVG_MAP.crystal;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      dangerouslySetInnerHTML={{ __html: svgInner }}
    />
  );
};

export const CharacterStickerGraphic: React.FC<{
  type: CharacterStickerType;
  size?: number;
}> = ({ type, size = 40 }) => {
  switch (type) {
    case 'sword':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <path d="M36 6 L42 12 L20 34 L14 28 Z" fill="#e2e8f0" stroke="#38bdf8" strokeWidth="1.5" />
          <path d="M11 25 L23 37" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
          <path d="M13 35 L8 40" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'staff':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <line x1="24" y1="14" x2="24" y2="44" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
          <circle cx="24" cy="11" r="7" fill="#a855f7" stroke="#f0abfc" strokeWidth="2" />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <path d="M10 10 L38 10 L38 25 Q38 37 24 43 Q10 37 10 25 Z" fill="#475569" stroke="#fbbf24" strokeWidth="2.5" />
          <circle cx="24" cy="23" r="5" fill="#38bdf8" />
        </svg>
      );
    case 'book':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <rect x="10" y="10" width="28" height="28" rx="4" fill="#7c2d12" stroke="#fbbf24" strokeWidth="2" />
          <line x1="16" y1="10" x2="16" y2="38" stroke="#fbbf24" strokeWidth="2" />
          <circle cx="26" cy="24" r="5" fill="#fde047" />
        </svg>
      );
    case 'orb':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <circle cx="24" cy="24" r="14" fill="#06b6d4" opacity="0.3" />
          <circle cx="24" cy="24" r="9" fill="#22d3ee" stroke="#ecfeff" strokeWidth="2" />
        </svg>
      );
    case 'cat':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <polygon points="12,18 16,8 22,16" fill="#fb923c" />
          <polygon points="36,18 32,8 26,16" fill="#fb923c" />
          <circle cx="24" cy="26" r="12" fill="#fb923c" />
          <circle cx="20" cy="24" r="2" fill="#0f172a" />
          <circle cx="28" cy="24" r="2" fill="#0f172a" />
          <path d="M21 29 Q24 32 27 29" fill="none" stroke="#0f172a" strokeWidth="1.5" />
        </svg>
      );
    case 'wings':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <path d="M22 24 Q10 10 4 18 Q8 30 22 30 Z" fill="#f8fafc" opacity="0.9" />
          <path d="M26 24 Q38 10 44 18 Q40 30 26 30 Z" fill="#f8fafc" opacity="0.9" />
        </svg>
      );
    case 'sparkles':
      return (
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <path d="M24 6 L27 19 L40 22 L27 25 L24 38 L21 25 L8 22 L21 19 Z" fill="#fde047" />
          <circle cx="37" cy="11" r="2.5" fill="#fef08a" />
        </svg>
      );
  }
};
