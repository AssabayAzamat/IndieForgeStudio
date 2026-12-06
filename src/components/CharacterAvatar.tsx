import React from 'react';
import type { CharacterExpression, GameCharacter } from '../types/game';
import { CharacterStickerGraphic } from './CanvasObjects';

interface CharacterAvatarProps {
  character: GameCharacter;
  expression?: CharacterExpression;
  size?: number;
  className?: string;
  /** No card background: a cut-out bust for visual-novel stages. */
  bare?: boolean;
}

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character,
  expression,
  size = 120,
  className = '',
  bare = false,
}) => {
  const activeExpression = expression || character.defaultExpression || 'neutral';

  const renderStickers = () =>
    (character.stickers || []).map((st) => (
      <div
        key={st.id}
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
        style={{
          left: `${st.xPct}%`,
          top: `${st.yPct}%`,
          transform: `translate(-50%, -50%) scale(${st.scale})`,
        }}
      >
        <CharacterStickerGraphic type={st.stickerType} size={Math.max(18, Math.round(size * 0.34))} />
      </div>
    ));

  const customPortrait =
    character.faceImageDataUrl ||
    (character.avatarMode === 'custom' ? character.customImageDataUrl : undefined);
  if (customPortrait) {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 flex items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <img
          src={customPortrait}
          alt={character.name}
          className="h-full w-full object-contain"
        />
        {renderStickers()}
      </div>
    );
  }

  const {
    skinTone,
    hairStyle,
    hairColor,
    eyeColor,
    outfitStyle,
    outfitColor,
    accentColor,
    accessory,
  } = character.avatar;

  const renderMouth = () => {
    switch (activeExpression) {
      case 'happy':
        return <path d="M51 64 Q60 72 69 64" fill="none" stroke="#3f1d1d" strokeWidth="2.6" strokeLinecap="round" />;
      case 'sad':
        return <path d="M52 68 Q60 61 68 68" fill="none" stroke="#3f1d1d" strokeWidth="2.5" strokeLinecap="round" />;
      case 'angry':
        return <path d="M52 67 L60 64 L68 67" fill="none" stroke="#3f1d1d" strokeWidth="2.6" strokeLinecap="round" />;
      case 'surprised':
        return <ellipse cx="60" cy="66" rx="4.2" ry="5.5" fill="#7f1d1d" stroke="#3f1d1d" strokeWidth="1.5" />;
      default:
        return <path d="M53 65 Q60 67 67 65" fill="none" stroke="#3f1d1d" strokeWidth="2.4" strokeLinecap="round" />;
    }
  };

  const renderBrows = () => {
    switch (activeExpression) {
      case 'angry':
        return (
          <>
            <path d="M43 43 L54 47" stroke={hairColor} strokeWidth="2.8" strokeLinecap="round" />
            <path d="M77 43 L66 47" stroke={hairColor} strokeWidth="2.8" strokeLinecap="round" />
          </>
        );
      case 'sad':
        return (
          <>
            <path d="M43 47 L54 43" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M77 47 L66 43" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
      case 'surprised':
        return (
          <>
            <path d="M43 41 Q49 38 54 41" fill="none" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M66 41 Q71 38 77 41" fill="none" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
      default:
        return (
          <>
            <path d="M44 44 Q49 42 54 44" fill="none" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M66 44 Q71 42 76 44" fill="none" stroke={hairColor} strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
    }
  };

  return (
    <div
      className={`relative inline-block select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 120 120"
        width={size}
        height={size}
        className="block"
        role="img"
        aria-label={`${character.name} (${activeExpression})`}
      >
      <defs>
        <radialGradient id={`bg-${character.id}`} cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor={character.themeColor} stopOpacity="0.32" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.92" />
        </radialGradient>
      </defs>

      {!bare && (
        <rect x="2" y="2" width="116" height="116" rx="22" fill={`url(#bg-${character.id})`} stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
      )}

      {/* Back Hair */}
      {hairStyle === 'long' && (
        <path d="M31 44 Q26 84 35 104 L85 104 Q94 84 89 44 Q82 18 60 18 Q38 18 31 44Z" fill={hairColor} />
      )}
      {hairStyle === 'bob' && (
        <path d="M32 45 Q29 74 40 80 L80 80 Q91 74 88 45 Q82 18 60 18 Q38 18 32 45Z" fill={hairColor} />
      )}
      {hairStyle === 'hood' && (
        <path d="M24 98 Q26 24 60 18 Q94 24 96 98 Z" fill={outfitColor} stroke={accentColor} strokeWidth="2" />
      )}

      {/* Outfit & Shoulders */}
      <path d="M22 118 Q24 83 45 79 L75 79 Q96 83 98 118 Z" fill={outfitColor} />
      {outfitStyle === 'jacket' && (
        <>
          <path d="M47 80 L60 118 L73 80 Z" fill="#e2e8f0" />
          <path d="M45 80 L55 96 L48 118" fill="none" stroke={accentColor} strokeWidth="3" />
          <path d="M75 80 L65 96 L72 118" fill="none" stroke={accentColor} strokeWidth="3" />
        </>
      )}
      {outfitStyle === 'robe' && (
        <path d="M46 80 L60 105 L74 80" fill="none" stroke={accentColor} strokeWidth="3.5" strokeLinecap="round" />
      )}
      {outfitStyle === 'armor' && (
        <>
          <path d="M26 88 Q36 77 48 82 L44 96 Z" fill={accentColor} />
          <path d="M94 88 Q84 77 72 82 L76 96 Z" fill={accentColor} />
          <circle cx="60" cy="94" r="5" fill={accentColor} />
        </>
      )}
      {outfitStyle === 'cloak' && (
        <path d="M28 88 Q60 102 92 88 L98 118 L22 118 Z" fill={accentColor} opacity="0.85" />
      )}

      {/* Neck */}
      <rect x="53" y="70" width="14" height="14" rx="5" fill={skinTone} />

      {/* Scarf accessory */}
      {accessory === 'scarf' && (
        <path d="M41 78 Q60 90 79 78 L82 91 Q60 99 38 91 Z" fill={accentColor} />
      )}

      {/* Face */}
      <rect x="37" y="27" width="46" height="49" rx="22" fill={skinTone} />

      {/* Happy blush */}
      {activeExpression === 'happy' && (
        <>
          <ellipse cx="44" cy="59" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.45" />
          <ellipse cx="76" cy="59" rx="4.5" ry="2.5" fill="#fb7185" opacity="0.45" />
        </>
      )}

      {/* Eyes */}
      <g>
        <ellipse cx="49" cy="52" rx="4.2" ry={activeExpression === 'happy' ? 2.5 : 4.8} fill="#ffffff" />
        <ellipse cx="71" cy="52" rx="4.2" ry={activeExpression === 'happy' ? 2.5 : 4.8} fill="#ffffff" />
        <circle cx="49" cy="52" r={activeExpression === 'surprised' ? 2.4 : 3.0} fill={eyeColor} />
        <circle cx="71" cy="52" r={activeExpression === 'surprised' ? 2.4 : 3.0} fill={eyeColor} />
        <circle cx="50.2" cy="50.7" r="1.1" fill="#ffffff" />
        <circle cx="72.2" cy="50.7" r="1.1" fill="#ffffff" />
      </g>

      {renderBrows()}
      {renderMouth()}

      {/* Front Hair */}
      {hairStyle === 'short' && (
        <path d="M35 45 Q35 20 60 20 Q85 20 85 45 Q77 32 66 36 Q56 28 45 37 Z" fill={hairColor} />
      )}
      {hairStyle === 'spiky' && (
        <path d="M34 45 L30 28 L44 33 L52 16 L62 29 L73 16 L80 32 L91 27 L86 46 Q74 34 60 36 Q46 33 34 45 Z" fill={hairColor} />
      )}
      {(hairStyle === 'long' || hairStyle === 'bob') && (
        <path d="M35 44 Q37 21 60 21 Q83 21 85 44 Q73 31 60 35 Q47 31 35 44 Z" fill={hairColor} />
      )}

      {/* Accessories */}
      {accessory === 'glasses' && (
        <g stroke="#e2e8f0" strokeWidth="2" fill="rgba(56,189,248,0.14)">
          <rect x="41" y="46" width="16" height="11" rx="3" />
          <rect x="63" y="46" width="16" height="11" rx="3" />
          <line x1="57" y1="51" x2="63" y2="51" />
        </g>
      )}
      {accessory === 'visor' && (
        <rect x="40" y="46" width="40" height="10" rx="5" fill={accentColor} opacity="0.72" stroke="#ffffff" strokeWidth="1.2" />
      )}
      {accessory === 'headband' && (
        <path d="M37 35 Q60 29 83 35 L83 40 Q60 34 37 40 Z" fill={accentColor} />
      )}
      {accessory === 'crown' && (
        <path d="M44 26 L47 13 L55 21 L60 11 L65 21 L73 13 L76 26 Z" fill="#fbbf24" stroke="#f59e0b" strokeWidth="1.5" />
      )}
      </svg>
      {renderStickers()}
    </div>
  );
};
