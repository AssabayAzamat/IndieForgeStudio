/**
 * Procedural pixel-art textures for the WebGL map engine. Everything is drawn in code (no bundled
 * images) at a low resolution and sampled with NearestFilter, giving a crisp "HD-2D" pixel look.
 * Every texture is cached by key, so a whole map shares a handful of GPU textures.
 */
import * as THREE from 'three';

export const TEX = 32; // texels per tile

// ── colour helpers ────────────────────────────────────────────────────────────────────────────
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function shade(hex: string, k: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
}

/** Small deterministic PRNG so textures are identical every run (editor == export). */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

type Painter = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void;

const cache = new Map<string, THREE.Texture>();

export function canvasTexture(key: string, w: number, h: number, paint: Painter, repeat = true): THREE.Texture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  let seed = 0;
  for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) | 0;
  paint(g, w, h, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.set(key, t);
  return t;
}

export function clearTextureCache() {
  cache.forEach((t) => t.dispose());
  cache.clear();
}

const px = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

// ── ground ──────────────────────────────────────────────────────────────────────────────────
export function grassTex(base: string, flowers = false): THREE.Texture {
  return canvasTexture(`grass:${base}:${flowers}`, TEX * 2, TEX * 2, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let i = 0; i < 260; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.18));
    // tufts: little "v" blades, darker below, lighter tips
    for (let i = 0; i < 46; i++) {
      const x = Math.floor(r() * w);
      const y = Math.floor(r() * h);
      px(g, x, y + 1, 1, 2, shade(base, -0.22));
      px(g, x + 2, y + 1, 1, 2, shade(base, -0.22));
      px(g, x + 1, y, 1, 2, shade(base, 0.22));
    }
    if (flowers) {
      const cols = ['#fff7ae', '#ff9cc9', '#ffffff', '#ffd166', '#a5b4fc'];
      for (let i = 0; i < 14; i++) {
        const x = Math.floor(r() * (w - 3));
        const y = Math.floor(r() * (h - 3));
        const c = cols[Math.floor(r() * cols.length)];
        px(g, x + 1, y, 1, 1, c);
        px(g, x, y + 1, 3, 1, c);
        px(g, x + 1, y + 2, 1, 1, c);
        px(g, x + 1, y + 1, 1, 1, '#f59e0b');
      }
    }
  });
}

export function cobbleTex(base: string): THREE.Texture {
  return canvasTexture(`cobble:${base}`, TEX, TEX, (g, w, h, r) => {
    px(g, 0, 0, w, h, shade(base, -0.35)); // mortar
    const rows = 4;
    for (let row = 0; row < rows; row++) {
      const sh = h / rows;
      let x = row % 2 ? -sh * 0.5 : 0;
      while (x < w) {
        const sw = sh * (0.9 + r() * 0.6);
        const c = shade(base, (r() - 0.5) * 0.22);
        const y0 = row * sh;
        // rounded stone
        px(g, x + 1, y0 + 2, sw - 2, sh - 3, c);
        px(g, x + 2, y0 + 1, sw - 4, sh - 1, c);
        px(g, x + 2, y0 + 1, sw - 4, 1, shade(base, 0.3)); // top highlight
        px(g, x + 1, y0 + 2, 1, sh - 4, shade(base, 0.15));
        px(g, x + 2, y0 + sh - 2, sw - 4, 1, shade(base, -0.2)); // bottom shade
        // wrap around horizontally
        if (x + sw > w) {
          px(g, x + 1 - w, y0 + 2, sw - 2, sh - 3, c);
          px(g, x + 2 - w, y0 + 1, sw - 4, sh - 1, c);
        }
        x += sw;
      }
    }
  });
}

export function slabTex(base: string, key = 'slab'): THREE.Texture {
  return canvasTexture(`${key}:${base}`, TEX, TEX, (g, w, h, r) => {
    px(g, 0, 0, w, h, shade(base, -0.28));
    const s = w / 2;
    for (let yy = 0; yy < 2; yy++) {
      for (let xx = 0; xx < 2; xx++) {
        const c = shade(base, (r() - 0.5) * 0.12);
        px(g, xx * s + 1, yy * s + 1, s - 2, s - 2, c);
        px(g, xx * s + 1, yy * s + 1, s - 2, 1, shade(base, 0.22));
        px(g, xx * s + 1, yy * s + s - 2, s - 2, 1, shade(base, -0.15));
        for (let i = 0; i < 10; i++) px(g, xx * s + 2 + r() * (s - 4), yy * s + 2 + r() * (s - 4), 1, 1, shade(base, (r() - 0.5) * 0.25));
      }
    }
  });
}

export function sandTex(base: string): THREE.Texture {
  return canvasTexture(`sand:${base}`, TEX * 2, TEX * 2, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let i = 0; i < 420; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.25));
    for (let i = 0; i < 9; i++) {
      const y = r() * h;
      const x = r() * w;
      for (let k = 0; k < 10; k++) px(g, x + k, y + Math.sin(k * 0.7) * 1.2, 1, 1, shade(base, 0.16));
    }
  });
}

export function dirtTex(base: string): THREE.Texture {
  return canvasTexture(`dirt:${base}`, TEX, TEX, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let i = 0; i < 160; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.3));
    for (let i = 0; i < 6; i++) {
      const x = r() * w;
      const y = r() * h;
      px(g, x, y, 3, 2, shade(base, -0.25));
      px(g, x, y, 2, 1, shade(base, 0.2));
    }
  });
}

export function marbleTex(a: string, b: string): THREE.Texture {
  return canvasTexture(`marble:${a}:${b}`, TEX * 2, TEX * 2, (g, w, _h, r) => {
    const s = w / 2;
    for (let yy = 0; yy < 2; yy++)
      for (let xx = 0; xx < 2; xx++) {
        const c = (xx + yy) % 2 ? a : b;
        px(g, xx * s, yy * s, s, s, c);
        for (let k = 0; k < 3; k++) {
          let x = xx * s + r() * s;
          let y = yy * s;
          for (let t = 0; t < s; t++) {
            px(g, x, y, 1, 1, shade(c, 0.18));
            y += 1;
            x += (r() - 0.5) * 2;
          }
        }
        px(g, xx * s, yy * s, s, 1, shade(c, 0.25));
        px(g, xx * s, yy * s, 1, s, shade(c, 0.12));
      }
  });
}

export function woodTex(base: string): THREE.Texture {
  return canvasTexture(`wood:${base}`, TEX, TEX, (g, w, h, r) => {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const c = shade(base, (r() - 0.5) * 0.15);
      px(g, 0, (i * h) / n, w, h / n, c);
      px(g, 0, (i * h) / n, w, 1, shade(base, 0.18));
      px(g, 0, ((i + 1) * h) / n - 1, w, 1, shade(base, -0.35));
      const joint = Math.floor(r() * w);
      px(g, joint, (i * h) / n, 1, h / n, shade(base, -0.35));
      for (let k = 0; k < 6; k++) px(g, r() * w, (i * h) / n + 2 + r() * (h / n - 4), 3, 1, shade(base, -0.12));
    }
  });
}

export function techTex(base: string): THREE.Texture {
  return canvasTexture(`tech:${base}`, TEX, TEX, (g, w, h) => {
    px(g, 0, 0, w, h, base);
    px(g, 0, 0, w, 1, shade(base, 0.25));
    px(g, 0, 0, 1, h, shade(base, 0.15));
    px(g, 0, h - 1, w, 1, shade(base, -0.4));
    px(g, w - 1, 0, 1, h, shade(base, -0.4));
    px(g, 4, 4, w - 8, h - 8, shade(base, -0.12));
    px(g, 6, h / 2, w - 12, 1, '#22d3ee');
    px(g, w / 2, 6, 1, h - 12, 'rgba(34,211,238,.5)');
  });
}

export function carpetTex(base: string, trim: string): THREE.Texture {
  return canvasTexture(`carpet:${base}:${trim}`, TEX, TEX, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let i = 0; i < 80; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.15));
    for (let y = 4; y < h; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) {
      px(g, x + 3, y - 1, 2, 1, trim);
      px(g, x + 2, y, 4, 1, trim);
      px(g, x + 3, y + 1, 2, 1, trim);
    }
  });
}

/** Animated water: the material scrolls this texture, the sparkles shimmer. */
export function waterTex(base: string): THREE.Texture {
  return canvasTexture(`water:${base}`, TEX * 2, TEX * 2, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let y = 0; y < h; y += 2) px(g, 0, y, w, 1, shade(base, Math.sin(y * 0.4) * 0.05));
    for (let i = 0; i < 26; i++) {
      const x = r() * w;
      const y = r() * h;
      const L = 3 + r() * 6;
      px(g, x, y, L, 1, shade(base, 0.35));
      px(g, x + 1, y + 1, L - 2, 1, shade(base, -0.15));
    }
    for (let i = 0; i < 10; i++) px(g, r() * w, r() * h, 1, 1, '#ffffff');
  });
}

// ── cliffs & masonry (vertical faces of raised terrain) ───────────────────────────────────
export function cliffTex(earth: string, grass: string, natural: boolean): THREE.Texture {
  return canvasTexture(`cliff:${earth}:${grass}:${natural}`, TEX, TEX, (g, w, h, r) => {
    if (natural) {
      px(g, 0, 0, w, h, earth);
      // rock strata + pebbles
      for (let y = 0; y < h; y += 6) px(g, 0, y + Math.floor(r() * 2), w, 1, shade(earth, -0.22));
      for (let i = 0; i < 22; i++) {
        const x = r() * w;
        const y = r() * h;
        const s = 2 + Math.floor(r() * 3);
        px(g, x, y, s, s - 1, shade(earth, 0.12 + r() * 0.1));
        px(g, x, y + s - 1, s, 1, shade(earth, -0.3));
      }
      // hanging vines
      for (let i = 0; i < 2; i++) {
        const x = Math.floor(r() * w);
        const L = 4 + Math.floor(r() * 10);
        for (let k = 0; k < L; k++) px(g, x + (k % 3 === 0 ? 1 : 0), k, 1, 1, shade(grass, -0.1 - (k / L) * 0.25));
      }
    } else {
      // dressed stone blocks
      px(g, 0, 0, w, h, shade(earth, -0.35));
      const bh = h / 4;
      for (let row = 0; row < 4; row++) {
        const off = row % 2 ? w / 4 : 0;
        for (let x = -off; x < w; x += w / 2) {
          const c = shade(earth, (r() - 0.5) * 0.12);
          px(g, x + 1, row * bh + 1, w / 2 - 2, bh - 2, c);
          px(g, x + 1, row * bh + 1, w / 2 - 2, 1, shade(earth, 0.18));
        }
      }
    }
  });
}

// ── building materials ────────────────────────────────────────────────────────────────────
export function wallTex(kind: string, base: string): THREE.Texture {
  return canvasTexture(`wall:${kind}:${base}`, TEX, TEX, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    if (kind === 'brick') {
      px(g, 0, 0, w, h, shade(base, -0.3));
      const bh = 4;
      for (let y = 0; y < h; y += bh) {
        const off = (y / bh) % 2 ? 4 : 0;
        for (let x = -off; x < w; x += 8) {
          px(g, x + 1, y + 1, 7, bh - 1, shade(base, (r() - 0.5) * 0.18));
          px(g, x + 1, y + 1, 7, 1, shade(base, 0.12));
        }
      }
    } else if (kind === 'stone') {
      px(g, 0, 0, w, h, shade(base, -0.3));
      let y = 0;
      while (y < h) {
        const bh = 5 + Math.floor(r() * 4);
        let x = -Math.floor(r() * 6);
        while (x < w) {
          const bw = 6 + Math.floor(r() * 7);
          px(g, x + 1, y + 1, bw - 1, bh - 1, shade(base, (r() - 0.5) * 0.2));
          px(g, x + 1, y + 1, bw - 1, 1, shade(base, 0.18));
          x += bw;
        }
        y += bh;
      }
    } else if (kind === 'siding') {
      for (let y = 0; y < h; y += 4) {
        px(g, 0, y, w, 1, shade(base, 0.15));
        px(g, 0, y + 3, w, 1, shade(base, -0.2));
      }
    } else if (kind === 'timber') {
      for (let i = 0; i < 60; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.1));
      const beam = '#5b3a25';
      px(g, 0, 0, w, 2, beam);
      px(g, 0, h - 2, w, 2, beam);
      px(g, 0, 0, 2, h, beam);
      for (let k = 0; k < w; k++) px(g, k, (k * h) / w, 2, 2, beam);
    } else {
      // plaster
      for (let i = 0; i < 90; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.12));
      for (let i = 0; i < 2; i++) {
        const x = r() * w;
        const y = r() * h;
        px(g, x, y, 4, 2, shade(base, -0.08));
      }
    }
  });
}

/** Scalloped shingle roof, the classic "fish-scale" tiles. */
export function roofTex(base: string): THREE.Texture {
  return canvasTexture(`roof:${base}`, TEX, TEX, (g, w, h) => {
    px(g, 0, 0, w, h, shade(base, -0.38));
    const tw = 8;
    const th = 6;
    for (let row = 0; row < h / th + 1; row++) {
      const off = row % 2 ? tw / 2 : 0;
      for (let x = -off; x < w + tw; x += tw) {
        const y = row * th;
        const c = shade(base, row % 2 ? -0.04 : 0.02);
        px(g, x + 1, y, tw - 2, th, c);
        px(g, x, y + 1, tw, th - 3, c);
        px(g, x + 2, y + th - 1, tw - 4, 1, c); // rounded bottom
        px(g, x + 2, y, tw - 4, 1, shade(base, 0.32)); // highlight
        px(g, x + 1, y + th - 2, 1, 1, shade(base, -0.25));
        px(g, x + tw - 2, y + th - 2, 1, 1, shade(base, -0.25));
      }
    }
  });
}

export function leafTex(base: string): THREE.Texture {
  return canvasTexture(`leaf:${base}`, TEX, TEX, (g, w, h, r) => {
    px(g, 0, 0, w, h, shade(base, -0.25));
    for (let i = 0; i < 70; i++) {
      const x = r() * w;
      const y = r() * h;
      const s = 2 + Math.floor(r() * 3);
      const lit = r();
      px(g, x, y, s, s - 1, shade(base, lit * 0.35 - 0.1));
      px(g, x, y, s - 1, 1, shade(base, 0.35));
    }
  });
}

export function barkTex(base: string): THREE.Texture {
  return canvasTexture(`bark:${base}`, 16, 16, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let x = 0; x < w; x += 3) px(g, x, 0, 1, h, shade(base, -0.3));
    for (let i = 0; i < 12; i++) px(g, r() * w, r() * h, 1, 2, shade(base, 0.15));
  });
}

export function metalTex(base: string): THREE.Texture {
  return canvasTexture(`metal:${base}`, 16, 16, (g, w, h, r) => {
    px(g, 0, 0, w, h, base);
    for (let i = 0; i < 20; i++) px(g, r() * w, r() * h, 1, 1, shade(base, (r() - 0.5) * 0.2));
    px(g, 0, 0, w, 1, shade(base, 0.3));
  });
}

/** Facade texture for one building face: wall material + rows of windows (+ door). */
export function facadeTex(
  kind: string,
  base: string,
  trim: string,
  widthTiles: number,
  floors: number,
  windowsPerFloor: number,
  door: boolean,
  lit: boolean,
): THREE.Texture {
  const W = Math.max(1, Math.round(widthTiles)) * TEX;
  const H = Math.max(1, floors) * TEX;
  return canvasTexture(`facade:${kind}:${base}:${trim}:${W}:${floors}:${windowsPerFloor}:${door}:${lit}`, W, H, (g, w, h, r) => {
    const wall = wallTex(kind, base).image as HTMLCanvasElement;
    for (let y = 0; y < h; y += TEX) for (let x = 0; x < w; x += TEX) g.drawImage(wall, x, y);
    // floor band + base course
    px(g, 0, h - 3, w, 3, shade(base, -0.45));
    for (let f = 1; f < floors; f++) px(g, 0, f * TEX - 2, w, 2, trim);
    const glass = lit ? '#ffe9a8' : '#6ea8d8';
    for (let f = 0; f < floors; f++) {
      const n = Math.max(0, windowsPerFloor);
      const top = f * TEX + 7;
      for (let k = 0; k < n; k++) {
        const cx = ((k + 0.5) * w) / n;
        const isDoorSlot = door && f === floors - 1 && k === Math.floor(n / 2);
        if (isDoorSlot) continue;
        const ww = 10;
        const wh = 13;
        const x = Math.round(cx - ww / 2);
        px(g, x - 1, top - 1, ww + 2, wh + 3, trim); // frame
        px(g, x, top, ww, wh, glass);
        px(g, x, top, ww, 2, shade(glass.replace('#', '#'), -0.25));
        px(g, x + ww / 2 - 0.5, top, 1, wh, trim); // mullion
        px(g, x, top + wh / 2, ww, 1, trim);
        px(g, x + 1, top + 2, 2, 3, 'rgba(255,255,255,.55)'); // glint
        px(g, x - 2, top + wh + 1, ww + 4, 2, shade(trim, -0.2)); // sill
        if (r() < 0.45) {
          // flower box
          px(g, x - 1, top + wh + 3, ww + 2, 3, '#7c4a26');
          for (let q = 0; q < 5; q++) px(g, x + q * 2, top + wh + 1, 2, 2, ['#ff6b9a', '#ffd166', '#f43f5e'][q % 3]);
        }
      }
    }
    if (door) {
      const dw = 13;
      const dh = Math.min(22, TEX - 6);
      const x = Math.round(w / 2 - dw / 2);
      const y = h - 3 - dh;
      px(g, x - 2, y - 2, dw + 4, dh + 2, trim);
      px(g, x, y, dw, dh, '#7a4527');
      px(g, x, y, dw, 3, '#5c321b');
      px(g, x + dw / 2 - 0.5, y + 3, 1, dh - 3, '#5c321b');
      px(g, x + dw - 4, y + dh / 2, 2, 2, '#fcd34d');
      px(g, x - 3, h - 3, dw + 6, 2, shade(trim, -0.3)); // step
    }
  }, false);
}
