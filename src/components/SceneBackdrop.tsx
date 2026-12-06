import React from 'react';
import type { GameCharacter, GameScene } from '../types/game';
import { ScenePropGraphic } from './CanvasObjects';
import { PlacedCharacterSprite, type SceneSpeaker } from './VnHtml';

interface SceneBackdropProps {
  scene: GameScene;
  characters?: GameCharacter[];
  className?: string;
  hidePlacedProps?: boolean;
  speaker?: SceneSpeaker;
}

export const SceneBackdrop: React.FC<SceneBackdropProps> = ({
  scene,
  characters = [],
  className = '',
  hidePlacedProps = false,
  speaker,
}) => {
  const renderPlacedProps = () => {
    if (hidePlacedProps) return null;
    const propsEl = (scene.placedProps || []).map((prop) => (
      <div
        key={prop.id}
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 drop-shadow-xl"
        style={{
          left: `${prop.xPct}%`,
          top: `${prop.yPct}%`,
          transform: `translate(-50%, -50%) scale(${prop.scale})`,
        }}
      >
        <ScenePropGraphic type={prop.propType} customImageDataUrl={prop.customImageDataUrl} size={96} />
      </div>
    ));
    const charsEl = (scene.placedCharacters || []).map((sc) => {
      const charObj = characters.find((c) => c.id === sc.characterId);
      if (!charObj) return null;
      return <PlacedCharacterSprite key={sc.id} character={charObj} placement={sc} speaker={speaker} />;
    });
    if (propsEl.length === 0 && charsEl.length === 0) return null;
    return (
      <>
        {propsEl}
        {charsEl}
      </>
    );
  };

  if (scene.visualMode === 'custom' && scene.customImageDataUrl) {
    return (
      <div className={`relative overflow-hidden bg-slate-950 ${className}`}>
        <img src={scene.customImageDataUrl} alt={scene.name} className="h-full w-full object-cover" />
        {renderPlacedProps()}
      </div>
    );
  }

  if (scene.visualMode === 'painted' && scene.paintedDataUrl) {
    return (
      <div className={`relative overflow-hidden bg-slate-950 ${className}`}>
        <img src={scene.paintedDataUrl} alt={scene.name} className="h-full w-full object-cover" />
        {renderPlacedProps()}
      </div>
    );
  }

  const { skyTop, skyBottom, groundColor, accentProp, weather, timeOfDay } = scene.atmosphere;

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{
        background: `linear-gradient(180deg, ${skyTop} 0%, ${skyBottom} 72%, ${groundColor} 100%)`,
      }}
    >
      <svg viewBox="0 0 800 450" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {timeOfDay === 'day' && <circle cx="650" cy="95" r="42" fill="#fde047" opacity="0.88" />}
        {timeOfDay === 'sunset' && <circle cx="400" cy="240" r="68" fill="#fb923c" opacity="0.7" />}
        {timeOfDay === 'night' && <circle cx="640" cy="90" r="34" fill="#e2e8f0" opacity="0.85" />}
        {timeOfDay === 'neon' && (
          <circle cx="400" cy="170" r="78" fill="none" stroke="#22d3ee" strokeWidth="4" opacity="0.55" />
        )}

        {(weather === 'stars' || timeOfDay === 'night') &&
          [
            [80, 50],
            [160, 110],
            [250, 45],
            [350, 80],
            [470, 52],
            [560, 120],
            [720, 60],
            [120, 170],
            [690, 155],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r={idx % 2 === 0 ? 2 : 1.3} fill="#f8fafc" opacity="0.8" />
          ))}

        {weather === 'fireflies' &&
          [
            [130, 290],
            [240, 250],
            [360, 305],
            [490, 265],
            [610, 290],
            [700, 240],
          ].map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy} r="7" fill="#fde047" opacity="0.22" />
              <circle cx={cx} cy={cy} r="2.2" fill="#fef08a" opacity="0.95" />
            </g>
          ))}

        {weather === 'rain' &&
          Array.from({ length: 18 }).map((_, i) => (
            <line
              key={i}
              x1={40 + i * 44}
              y1={(i * 37) % 180}
              x2={24 + i * 44}
              y2={((i * 37) % 180) + 48}
              stroke="#bae6fd"
              strokeWidth="1.5"
              opacity="0.45"
            />
          ))}

        {weather === 'snow' &&
          Array.from({ length: 18 }).map((_, i) => (
            <circle key={i} cx={35 + i * 43} cy={(i * 53) % 330} r="3" fill="#ffffff" opacity="0.7" />
          ))}

        {accentProp === 'mountains' && (
          <path
            d="M0 320 L130 190 L250 285 L410 155 L560 270 L680 185 L800 295 L800 450 L0 450 Z"
            fill="#0f172a"
            opacity="0.58"
          />
        )}
        {accentProp === 'city' && (
          <g fill="#090d16" opacity="0.72">
            <rect x="30" y="185" width="65" height="165" />
            <rect x="110" y="140" width="80" height="210" />
            <rect x="210" y="210" width="58" height="140" />
            <rect x="310" y="120" width="95" height="230" />
            <rect x="440" y="175" width="70" height="175" />
            <rect x="535" y="150" width="85" height="200" />
            <rect x="650" y="195" width="110" height="155" />
          </g>
        )}
        {accentProp === 'forest' && (
          <g fill="#052e16" opacity="0.72">
            {[45, 135, 225, 340, 480, 595, 705].map((x, idx) => (
              <polygon key={idx} points={`${x},165 ${x - 55},340 ${x + 55},340`} />
            ))}
          </g>
        )}
        {accentProp === 'ruins' && (
          <g fill="#1e293b" opacity="0.82">
            <rect x="85" y="165" width="38" height="170" />
            <rect x="195" y="205" width="38" height="130" />
            <rect x="75" y="155" width="170" height="22" />
            <rect x="570" y="180" width="42" height="155" />
            <rect x="675" y="145" width="42" height="190" />
          </g>
        )}
        {accentProp === 'interior' && (
          <g stroke="rgba(255,255,255,0.08)" fill="rgba(15,23,42,0.45)">
            <rect x="90" y="75" width="180" height="210" rx="6" />
            <rect x="530" y="75" width="180" height="210" rx="6" />
          </g>
        )}

        <rect x="0" y="328" width="800" height="122" fill={groundColor} opacity="0.92" />
        <line x1="0" y1="328" x2="800" y2="328" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
      </svg>
      {renderPlacedProps()}
    </div>
  );
};
