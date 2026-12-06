import type {
  CharacterExpression,
  GameCharacter,
  SpriteAnimKey,
  SpriteCanvasSize,
  SpriteLayerKey,
  SpriteLayerMeta,
} from '../types/game';

export const ENDESGA_32: string[] = [
  '#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633',
  '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
  '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
  '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569',
];

export const PIXEL_GRID_SIZE = 16;

export const ANIMATION_DEFINITIONS: { key: SpriteAnimKey; defaultFrames: number }[] = [
  { key: 'idle', defaultFrames: 4 },
  { key: 'walk_down', defaultFrames: 4 },
  { key: 'walk_up', defaultFrames: 4 },
  { key: 'walk_side', defaultFrames: 4 },
  { key: 'attack', defaultFrames: 4 },
  { key: 'hurt', defaultFrames: 2 },
  { key: 'victory', defaultFrames: 4 },
];

export function getDefaultSpriteLayers(): SpriteLayerMeta[] {
  return [
    { id: 'layer_hair', name: 'Hair & Headgear', visible: true, locked: false, opacity: 1, kind: 'modular', builtinKey: 'hair' },
    { id: 'layer_face', name: 'Facial Expression', visible: true, locked: false, opacity: 1, kind: 'modular', builtinKey: 'face' },
    { id: 'layer_armor', name: 'Armor & Cloak', visible: true, locked: false, opacity: 1, kind: 'modular', builtinKey: 'armor' },
    { id: 'layer_body', name: 'Base Body Rig', visible: true, locked: false, opacity: 1, kind: 'modular', builtinKey: 'body' },
    { id: 'layer_shadow', name: 'Contact Shadow', visible: true, locked: false, opacity: 1, kind: 'modular', builtinKey: 'shadow' },
  ];
}

export function createEmptyPixelGrid(size = PIXEL_GRID_SIZE): string[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => ''));
}

export function clonePixelGrid(grid: string[][]): string[][] {
  return grid.map((row) => [...row]);
}

export function rescalePixelGrid(grid: string[][], targetSize: SpriteCanvasSize): string[][] {
  const srcH = grid.length || 16;
  const srcW = grid[0]?.length || 16;
  if (srcH === targetSize && srcW === targetSize) return clonePixelGrid(grid);
  const out = createEmptyPixelGrid(targetSize);
  for (let y = 0; y < targetSize; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y / targetSize) * srcH));
    for (let x = 0; x < targetSize; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x / targetSize) * srcW));
      out[y][x] = grid[sy]?.[sx] || '';
    }
  }
  return out;
}

function setPx(grid: string[][], x: number, y: number, color: string) {
  if (y >= 0 && y < grid.length && x >= 0 && x < grid[0].length) {
    grid[y][x] = color;
  }
}

function fillRect(grid: string[][], x: number, y: number, w: number, h: number, color: string) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      setPx(grid, px, py, color);
    }
  }
}


function applyColorOpacity(hex: string, opacity: number): string {
  if (!hex || opacity >= 0.99) return hex;
  if (hex.startsWith('#') && hex.length === 7) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${opacity.toFixed(2)})`;
  }
  return hex;
}

function parseHex(hex: string): [number, number, number] | null {
  if (!hex || hex[0] !== '#') return null;
  if (hex.length === 4) {
    return [
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
      parseInt(hex[3] + hex[3], 16),
    ];
  }
  if (hex.length !== 7) return null;
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/**
 * Hue-shifted shading used by pixel artists: shadows drift toward a cool deep purple,
 * highlights toward a warm cream. amount < 0 darkens, amount > 0 lightens (range -1..1).
 */
export function shadeHex(hex: string, amount: number): string {
  const rgb = parseHex(hex);
  if (!rgb || amount === 0) return hex;
  const target = amount < 0 ? [24, 20, 37] : [255, 246, 213];
  const t = Math.min(1, Math.abs(amount));
  return `#${toHex(rgb[0] + (target[0] - rgb[0]) * t)}${toHex(rgb[1] + (target[1] - rgb[1]) * t)}${toHex(
    rgb[2] + (target[2] - rgb[2]) * t,
  )}`;
}

const OUTLINE_DARK = '#181425';
const isShadowPx = (c: string) => c.startsWith('rgba(0,0,0');

/**
 * Selective outline ("sel-out"): every transparent pixel touching the silhouette gets a
 * dark, hue-shifted version of the neighbouring colour. Makes tiny sprites readable on any ground.
 */
function applySelectiveOutline(g: string[][]) {
  const h = g.length;
  const w = g[0]?.length || 0;
  const src = g.map((row) => [...row]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[y][x]) continue;
      let neighbour = '';
      const probe = (nx: number, ny: number) => {
        if (neighbour || nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        const c = src[ny][nx];
        if (c && !isShadowPx(c)) neighbour = c;
      };
      probe(x, y - 1);
      probe(x - 1, y);
      probe(x + 1, y);
      probe(x, y + 1);
      if (!neighbour) continue;
      g[y][x] = parseHex(neighbour) ? shadeHex(neighbour, -0.78) : OUTLINE_DARK;
    }
  }
}

type Facing = 'front' | 'back' | 'side';

function drawBuiltinLayer16(
  g: string[][],
  layerKey: SpriteLayerKey,
  opacity: number,
  character: GameCharacter,
  anim: SpriteAnimKey,
  frameIndex: number,
  expressionOverride?: CharacterExpression,
) {
  const {
    archetype = 'hero',
    skinTone,
    hairStyle,
    hairColor,
    eyeColor,
    outfitStyle,
    outfitColor,
    accentColor,
    accessory,
    heldItem = 'broadsword',
    amulet = 'sunstone',
  } = character.avatar;

  const exp = expressionOverride || character.defaultExpression || 'neutral';
  const facing: Facing = anim === 'walk_up' ? 'back' : anim === 'walk_side' ? 'side' : 'front';
  const isWalk = anim.startsWith('walk');

  // Body bob (head + torso move together, feet stay planted)
  const by =
    anim === 'idle'
      ? frameIndex % 4 === 2
        ? 1
        : 0
      : anim === 'victory'
        ? frameIndex % 2 === 1
          ? -1
          : 0
        : isWalk
          ? frameIndex % 2 === 1
            ? -1
            : 0
          : anim === 'hurt'
            ? 1
            : 0;
  // Which leg is lifted this frame: -1 left, 1 right, 0 none
  const stride = isWalk ? (frameIndex % 4 === 1 ? -1 : frameIndex % 4 === 3 ? 1 : 0) : 0;

  const C = (hex: string, shade = 0) => applyColorOpacity(shade ? shadeHex(hex, shade) : hex, opacity);
  const px = (x: number, y: number, color: string) => setPx(g, x, y, color);
  const rect = (x: number, y: number, w: number, h: number, color: string) => fillRect(g, x, y, w, h, color);

  const skin = archetype === 'cyborg' ? '#8b9bb4' : skinTone;
  const pants = outfitStyle === 'armor' ? '#5a6988' : '#3a4466';
  const boots = '#3e2731';

  if (layerKey === 'shadow') {
    const a = (v: number) => `rgba(0,0,0,${(v * opacity).toFixed(2)})`;
    rect(5, 15, 6, 1, a(0.42));
    px(4, 15, a(0.2));
    px(11, 15, a(0.2));
    return;
  }

  if (layerKey === 'body') {
    // ── Legs & boots ──
    if (facing === 'side') {
      const fwd = stride === 0 ? 0 : 1;
      const back = stride === 0 ? 0 : -1;
      rect(6 + back, 12, 2, 2, C(pants, -0.2));
      px(6 + back, 14, C(boots));
      px(7 + back, 14, C(boots));
      rect(8 + fwd, 12, 2, 2, C(pants));
      px(8 + fwd, 14, C(boots));
      px(9 + fwd, 14, C(boots, 0.15));
    } else {
      const leg = (x: number, lifted: boolean) => {
        const bottom = lifted ? 13 : 14;
        rect(x, 12, 2, bottom - 12, C(pants));
        px(x + 1, 12, C(pants, -0.18));
        px(x, bottom, C(boots));
        px(x + 1, bottom, C(boots, -0.2));
      };
      leg(5, stride === -1);
      leg(9, stride === 1);
    }

    // ── Head ──
    const hy = 3 + by;
    rect(4, hy, 8, 6, C(skin));
    // rounded corners
    px(4, hy, '');
    px(11, hy, '');
    px(4, hy + 5, '');
    px(11, hy + 5, '');
    // shading: right side & jaw
    if (facing !== 'back') {
      rect(11, hy + 1, 1, 4, C(skin, -0.22));
      rect(5, hy + 5, 6, 1, C(skin, -0.16));
      px(5, hy + 1, C(skin, 0.22));
    }
    if (facing === 'side') {
      px(12, hy + 3, C(skin)); // nose
      px(4, hy + 2, C(skin, -0.25)); // ear
    }
    if (archetype === 'cyborg') {
      px(5, hy + 4, C('#3a4466'));
      px(6, hy + 4, C('#2ce8f5'));
    }
    if (archetype === 'beastfolk') {
      px(4, hy - 1, C(hairColor));
      px(4, hy - 2, C(hairColor, 0.15));
      px(11, hy - 1, C(hairColor));
      px(11, hy - 2, C(hairColor, 0.15));
      px(5, hy - 1, C('#f6757a'));
      px(10, hy - 1, C('#f6757a'));
    }

    // ── Hands ──
    const handY = anim === 'victory' && frameIndex % 2 === 1 ? 7 + by : 11 + by;
    if (facing === 'side') {
      px(9 + (stride === 0 ? 0 : -stride), 11 + by, C(skin));
    } else {
      px(3, 11 + by, C(skin));
      px(12, handY, C(skin, -0.1));
    }
    return;
  }

  if (layerKey === 'armor') {
    const ty = 9 + by;
    const oc = outfitColor;

    // Cape behind body (drawn first so torso overlaps it)
    if (outfitStyle === 'cloak') {
      if (facing === 'back') {
        rect(4, ty, 8, 5, C(accentColor, -0.1));
        rect(11, ty, 1, 5, C(accentColor, -0.3));
      } else if (facing === 'side') {
        rect(4, ty, 2, 5, C(accentColor, -0.2));
      } else {
        rect(3, ty, 1, 4, C(accentColor, -0.25));
        rect(12, ty, 1, 4, C(accentColor, -0.35));
      }
    }

    // Torso
    if (facing === 'side') {
      rect(6, ty, 4, 3, C(oc));
      rect(9, ty, 1, 3, C(oc, -0.2));
      rect(7, ty, 1, 2, C(oc, -0.12)); // arm
    } else {
      rect(5, ty, 6, 3, C(oc));
      rect(10, ty, 1, 3, C(oc, -0.22));
      px(5, ty, C(oc, 0.2));
      // sleeves
      rect(4, ty, 1, 2, C(oc, -0.1));
      rect(11, ty, 1, 2, C(oc, -0.3));
    }

    // Belt
    const beltY = ty + 2;
    if (outfitStyle !== 'robe') {
      if (facing === 'side') rect(6, beltY, 4, 1, C(accentColor, -0.35));
      else {
        rect(5, beltY, 6, 1, C(accentColor, -0.35));
        if (facing === 'front') px(7, beltY, C('#feae34'));
      }
    }

    if (facing === 'front') {
      if (outfitStyle === 'jacket') {
        rect(7, ty, 2, 2, C('#ead4aa'));
        px(6, ty, C(accentColor));
        px(9, ty, C(accentColor));
      } else if (outfitStyle === 'armor') {
        rect(4, ty, 2, 1, C('#c0cbdc'));
        rect(10, ty, 2, 1, C('#8b9bb4'));
        px(4, ty, C('#ffffff'));
        rect(6, ty + 1, 4, 1, C(accentColor));
        px(7, ty + 1, C(accentColor, 0.3));
      } else if (outfitStyle === 'robe') {
        rect(5, ty + 2, 6, 3, C(oc));
        rect(10, ty + 2, 1, 3, C(oc, -0.22));
        rect(5, ty + 4, 6, 1, C(accentColor));
        rect(7, ty, 2, 4, C(accentColor, -0.05));
      } else if (outfitStyle === 'casual') {
        px(7, ty, C(skin, -0.1));
        px(8, ty, C(skin, -0.1));
      }
    } else if (facing === 'back' && outfitStyle === 'robe') {
      rect(5, ty + 2, 6, 3, C(oc, -0.1));
    } else if (facing === 'side' && outfitStyle === 'robe') {
      rect(6, ty + 2, 4, 3, C(oc));
      rect(6, ty + 4, 4, 1, C(accentColor));
    }

    if (amulet !== 'none' && facing === 'front') {
      const amuletColor =
        amulet === 'sunstone'
          ? '#feae34'
          : amulet === 'moontear'
            ? '#2ce8f5'
            : amulet === 'starcore'
              ? '#fee761'
              : '#ff0044';
      px(8, ty + 1, C(amuletColor));
    }

    // ── Held items (in the right hand) ──
    if (heldItem !== 'none') {
      const atk = anim === 'attack' ? frameIndex % 4 : -1;
      const hx = facing === 'side' ? 10 : 12;
      const hy = 11 + by;
      if (heldItem === 'broadsword') {
        if (atk === 1) {
          // wind-up: blade raised overhead
          rect(hx, hy - 9, 1, 6, C('#c0cbdc'));
          px(hx, hy - 10, C('#ffffff'));
          rect(hx - 1, hy - 3, 3, 1, C('#feae34'));
        } else if (atk === 2) {
          // slash: blade horizontal
          rect(hx + 1, hy - 1, 3, 1, C('#c0cbdc'));
          px(hx + 3, hy - 2, C('#ffffff'));
          px(hx, hy - 2, C('#feae34'));
          px(hx, hy, C('#feae34'));
        } else {
          rect(hx, hy - 6, 1, 5, C('#c0cbdc'));
          px(hx, hy - 7, C('#ffffff'));
          px(hx, hy - 5, C('#ffffff'));
          rect(hx - 1, hy - 1, 3, 1, C('#feae34'));
          px(hx, hy + 1, C('#733e39'));
        }
      } else if (heldItem === 'staff') {
        rect(hx, hy - 7, 1, 10, C('#733e39'));
        px(hx, hy - 6, C('#b86f50'));
        rect(hx, hy - 9, 1, 2, C('#2ce8f5'));
        px(hx - 1, hy - 8, C('#0099db'));
        px(hx + 1, hy - 8, C('#0099db'));
        if (atk === 2) px(hx, hy - 10, C('#ffffff'));
      } else if (heldItem === 'daggers') {
        rect(hx, hy - 3, 1, 3, C('#c0cbdc'));
        px(hx, hy - 3, C('#ffffff'));
        if (facing !== 'side') {
          rect(3, hy - 3, 1, 3, C('#c0cbdc'));
          px(3, hy - 3, C('#ffffff'));
        }
      } else if (heldItem === 'shield') {
        const sx = facing === 'side' ? 9 : 1;
        rect(sx, ty, 3, 4, C('#5a6988'));
        rect(sx, ty, 3, 1, C('#8b9bb4'));
        px(sx + 1, ty + 1, C(accentColor));
        px(sx + 1, ty + 2, C(accentColor, -0.2));
      } else if (heldItem === 'blaster') {
        rect(hx, hy - 1, 3, 2, C('#3a4466'));
        px(hx + 2, hy - 1, C('#2ce8f5'));
        if (atk === 2) px(hx + 3, hy - 1, C('#fee761'));
      }
    }
    return;
  }

  if (layerKey === 'face') {
    if (facing === 'back') return;
    const ey = 5 + by;
    const dark = C('#181425');
    const iris = C(archetype === 'cyborg' ? '#ff0044' : eyeColor);
    const mouthY = 7 + by;
    const eyes = facing === 'side' ? [10] : [6, 9];

    for (const ex of eyes) {
      if (exp === 'happy') {
        px(ex - 1, ey + 1, dark);
        px(ex, ey, dark);
        px(ex + 1, ey + 1, dark);
      } else if (exp === 'surprised') {
        px(ex, ey - 1, C('#ffffff'));
        px(ex, ey, dark);
      } else {
        px(ex, ey - 1, dark);
        px(ex, ey, iris);
        if (exp === 'angry') px(ex + (ex < 8 ? 1 : -1), ey - 2, dark);
      }
    }

    if (facing === 'side') {
      px(10, mouthY, C(skin, -0.4));
      return;
    }
    if (exp === 'happy') {
      px(5, mouthY - 1, C('#f6757a'));
      px(10, mouthY - 1, C('#f6757a'));
      px(7, mouthY, C('#a22633'));
      px(8, mouthY, C('#a22633'));
    } else if (exp === 'surprised') {
      px(7, mouthY, C('#3e2731'));
      px(8, mouthY, C('#3e2731'));
    } else if (exp === 'angry') {
      px(7, mouthY, C('#733e39'));
      px(8, mouthY, C('#733e39'));
    } else if (exp === 'sad') {
      px(6, ey + 1, C('#2ce8f5'));
      px(8, mouthY, C('#733e39'));
    } else {
      px(8, mouthY, C(skin, -0.4));
    }
    return;
  }

  if (layerKey === 'hair') {
    const hy = 3 + by; // head top row
    if (hairStyle !== 'none') {
      const isHood = hairStyle === 'hood';
      const base = isHood ? outfitColor : hairColor;
      const hc = C(base);
      const hcD = C(base, -0.28);
      const hcL = C(base, 0.28);

      // skull cap shared by every style
      rect(5, hy - 2, 6, 1, hc);
      rect(4, hy - 1, 8, 2, hc);
      px(11, hy - 1, hcD);
      px(11, hy, hcD);
      px(6, hy - 2, hcL);
      px(7, hy - 2, hcL);
      px(5, hy - 1, hcL);

      if (facing === 'back') {
        // back of the head is all hair
        const len = hairStyle === 'long' ? 8 : hairStyle === 'bob' ? 6 : 5;
        rect(4, hy, 8, len - 1, hc);
        rect(11, hy, 1, len - 1, hcD);
        px(4, hy + 4, '');
        px(11, hy + 4, '');
        if (hairStyle === 'long') {
          rect(5, hy + 5, 6, 3, hc);
          rect(10, hy + 5, 1, 3, hcD);
        }
        if (isHood) rect(4, hy + 4, 8, 2, C(outfitColor, -0.1));
      } else if (facing === 'side') {
        rect(4, hy, 3, 3, hc);
        px(6, hy + 2, hcD);
        px(11, hy + 1, hc); // fringe
        if (hairStyle === 'long') rect(4, hy + 3, 2, 5, hcD);
        if (hairStyle === 'bob') rect(4, hy + 3, 2, 2, hcD);
        if (hairStyle === 'spiky') {
          px(5, hy - 3, hc);
          px(8, hy - 3, hc);
          px(3, hy, hc);
        }
        if (isHood) rect(4, hy + 3, 2, 3, hcD);
      } else {
        // front-facing fringe & side locks
        if (hairStyle === 'short') {
          px(4, hy + 1, hc);
          px(5, hy + 1, hc);
          px(7, hy + 1, hc);
          px(10, hy + 1, hcD);
          px(11, hy + 1, hcD);
          px(4, hy + 2, hc);
          px(11, hy + 2, hcD);
        } else if (hairStyle === 'spiky') {
          px(5, hy - 3, hc);
          px(8, hy - 3, hcL);
          px(10, hy - 3, hc);
          px(3, hy - 1, hc);
          px(12, hy - 1, hcD);
          px(4, hy + 1, hc);
          px(6, hy + 1, hc);
          px(9, hy + 1, hcD);
          px(11, hy + 1, hcD);
          px(4, hy + 2, hc);
        } else if (hairStyle === 'long') {
          rect(4, hy + 1, 3, 1, hc);
          rect(9, hy + 1, 3, 1, hcD);
          rect(3, hy + 1, 1, 8, hc);
          rect(4, hy + 2, 1, 6, hc);
          rect(12, hy + 1, 1, 8, hcD);
          rect(11, hy + 2, 1, 6, hcD);
        } else if (hairStyle === 'bob') {
          rect(4, hy + 1, 8, 1, hc);
          rect(10, hy + 1, 2, 1, hcD);
          px(7, hy + 1, hcL);
          rect(3, hy + 1, 1, 4, hc);
          px(4, hy + 2, hc);
          rect(12, hy + 1, 1, 4, hcD);
          px(11, hy + 2, hcD);
        } else if (isHood) {
          rect(3, hy - 1, 1, 7, hc);
          rect(12, hy - 1, 1, 7, hcD);
          rect(4, hy + 1, 1, 1, hc);
          rect(11, hy + 1, 1, 1, hcD);
          px(3, hy - 1, '');
          px(12, hy - 1, '');
        }
      }
    }

    // ── Accessories (worn above hair) ──
    if (accessory === 'crown') {
      rect(5, hy - 3, 6, 1, C('#feae34'));
      px(5, hy - 4, C('#fee761'));
      px(8, hy - 4, C('#fee761'));
      px(10, hy - 4, C('#fee761'));
      px(7, hy - 3, C('#e43b44'));
    } else if (accessory === 'headband') {
      rect(4, hy, 8, 1, C(accentColor));
      if (facing !== 'side') {
        px(3, hy + 1, C(accentColor, -0.2));
        px(3, hy + 2, C(accentColor, -0.3));
      }
    } else if (facing !== 'back') {
      const ey = 4 + by;
      if (accessory === 'visor') {
        if (facing === 'side') rect(9, ey, 3, 1, C('#2ce8f5'));
        else {
          rect(5, ey + 1, 6, 1, C('#2ce8f5'));
          px(6, ey + 1, C('#ffffff'));
        }
      } else if (accessory === 'glasses') {
        const frame = C('#c0cbdc');
        if (facing === 'side') {
          px(11, ey + 1, frame);
        } else {
          px(5, ey + 1, frame);
          px(7, ey + 1, frame);
          px(8, ey + 1, frame);
          px(10, ey + 1, frame);
        }
      } else if (accessory === 'scarf') {
        const sy = 9 + by;
        rect(5, sy, 6, 1, C(accentColor));
        px(10, sy, C(accentColor, -0.25));
        if (facing === 'front') {
          px(9, sy + 1, C(accentColor, -0.15));
          px(9, sy + 2, C(accentColor, -0.3));
        }
      }
    } else if (accessory === 'scarf') {
      rect(5, 9 + by, 6, 1, C(accentColor, -0.1));
    }
  }
}

export function renderModularPixelFrame(
  character: GameCharacter,
  anim: SpriteAnimKey,
  frameIndex: number,
  expressionOverride?: CharacterExpression,
): string[][] {
  const targetSize: SpriteCanvasSize = character.spriteSize || 16;
  const g16 = createEmptyPixelGrid(16);
  const stack = character.spriteLayers && character.spriteLayers.length > 0
    ? character.spriteLayers
    : getDefaultSpriteLayers();

  // Render bottom-to-top according to layer order
  for (let i = stack.length - 1; i >= 0; i--) {
    const layer = stack[i];
    if (!layer.visible || layer.kind !== 'modular' || !layer.builtinKey) continue;
    drawBuiltinLayer16(
      g16,
      layer.builtinKey,
      layer.opacity,
      character,
      anim,
      frameIndex,
      expressionOverride,
    );
  }

  applySelectiveOutline(g16);

  const scaled = targetSize === 16 ? g16 : rescalePixelGrid(g16, targetSize);

  // Composite custom user pixel layers in stack order
  for (let i = stack.length - 1; i >= 0; i--) {
    const layer = stack[i];
    if (!layer.visible || layer.kind !== 'custom') continue;
    const customGrid = character.customLayerPixels?.[layer.id]?.[anim]?.[frameIndex];
    if (!customGrid) continue;
    for (let y = 0; y < targetSize; y++) {
      for (let x = 0; x < targetSize; x++) {
        const px = customGrid[y]?.[x];
        if (px) scaled[y][x] = applyColorOpacity(px, layer.opacity);
      }
    }
  }

  return scaled;
}

// Characters are immutable in the store (every edit produces a new object), so a WeakMap keyed by
// the character object is a safe cache. Without it, every map cell & every animation tick re-rendered
// all 7 animations from scratch.
const animationCache = new WeakMap<GameCharacter, Record<SpriteAnimKey, string[][][]>>();

export function ensureCharacterAnimations(
  character: GameCharacter,
): Record<SpriteAnimKey, string[][][]> {
  const cached = animationCache.get(character);
  if (cached) return cached;
  const result = {} as Record<SpriteAnimKey, string[][][]>;
  const targetSize: SpriteCanvasSize = character.spriteSize || 16;
  for (const def of ANIMATION_DEFINITIONS) {
    const existing = character.pixelAnimations?.[def.key];
    if (existing && existing.length > 0) {
      result[def.key] = existing.map((fr) =>
        fr.length === targetSize ? fr : rescalePixelGrid(fr, targetSize),
      );
    } else {
      result[def.key] = Array.from({ length: def.defaultFrames }, (_, idx) =>
        renderModularPixelFrame(character, def.key, idx),
      );
    }
  }
  animationCache.set(character, result);
  return result;
}

export function regenerateModularAnimation(
  character: GameCharacter,
  anim?: SpriteAnimKey,
): Partial<Record<SpriteAnimKey, string[][][]>> {
  const next: Partial<Record<SpriteAnimKey, string[][][]>> = {
    ...(character.pixelAnimations || {}),
  };
  for (const def of ANIMATION_DEFINITIONS) {
    if (!anim || anim === def.key) {
      const count = character.pixelAnimations?.[def.key]?.length || def.defaultFrames;
      next[def.key] = Array.from({ length: count }, (_, idx) =>
        renderModularPixelFrame(character, def.key, idx),
      );
    }
  }
  return next;
}
