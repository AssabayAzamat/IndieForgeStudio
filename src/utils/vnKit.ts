/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * VN Kit — one renderer for the title screen and the visual-novel dialogue layer.
 *
 * The SAME code draws the editor preview, the in-app playtest and the exported game, so what the
 * author designs is exactly what players see. It returns plain HTML strings + CSS; hosts wire clicks
 * through `data-act` attributes.
 *
 * IMPORTANT: `createVnKit` is serialized with Function.prototype.toString() into exported games.
 * It must stay self-contained: no imports, no references to anything outside its own body.
 */
export function createVnKit() {
  const esc = (s: any) =>
    String(s ?? '').replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
    );
  const num = (v: any, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
  /** Stage-height % of a character placed in a scene at scale 1.0. */
  const PLACED_H = 52;

  // 'IF …' families are the embedded open-licence fallbacks (utils/webFonts.ts) for systems without the named fonts.
  const FONTS: Record<string, string> = {
    sans: "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",
    rounded: "'Nunito', 'IF Nunito', 'Segoe UI Rounded', 'Arial Rounded MT Bold', 'Segoe UI', sans-serif",
    serif: "Georgia, 'Times New Roman', 'Noto Serif', serif",
    elegant: "'Palatino Linotype', 'Book Antiqua', Palatino, 'IF EB Garamond', Georgia, serif",
    hand: "'Segoe Print', 'Chalkboard SE', 'IF Caveat', 'Comic Sans MS', cursive",
    mono: "'Cascadia Mono', Consolas, Menlo, 'Courier New', monospace",
    impact: "Impact, 'IF Oswald', 'Arial Black', 'Segoe UI Black', sans-serif",
    pixel: "'IF Pixelify Sans', 'Lucida Console', 'Courier New', monospace",
  };
  const font = (k: any) => (typeof k === 'string' && k.startsWith('cf_') ? `'${k}', ${FONTS.sans}` : FONTS[k] || FONTS.sans);

  /**
   * Author fonts (@font-face) and the "windows like the main menu" skin live in one <style> in <head>.
   * Every renderer calls this, so the editor preview, the playtest and the exported game all get it.
   */
  let headSig = '';
  function ensureHead(ui: any) {
    if (typeof document === 'undefined' || !ui) return;
    const fontsList: any[] = Array.isArray(ui.customFonts) ? ui.customFonts : [];
    const sig = fontsList.map((f) => f.id + ':' + String(f.dataUrl || '').length).join(',') + '|' + (ui.windowsLikeMenu ? [ui.titleBgColors, ui.titleAccent, ui.titleFont, ui.dialogueFont, ui.menuButtonColor, ui.menuButtonTextColor, ui.titleBg, String(ui.customMenuBgDataUrl || '').length].join(';') : '');
    if (sig === headSig && document.getElementById('vnk-head')) return;
    headSig = sig;
    let el = document.getElementById('vnk-head') as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = 'vnk-head';
      document.head.appendChild(el);
    }
    let css = fontsList.filter((f) => f && f.id && f.dataUrl).map((f) => `@font-face{font-family:'cf_${f.id}';src:url('${f.dataUrl}');font-display:swap}`).join('');
    if (ui.windowsLikeMenu) {
      const c: string[] = ui.titleBgColors || ['#1e1b4b', '#4c1d95', '#0f172a'];
      const acc = ui.titleAccent || '#2ce8f5';
      const bg = ui.titleBg === 'image' && ui.customMenuBgDataUrl
        ? `linear-gradient(rgba(6,8,16,.72),rgba(6,8,16,.82)),url('${ui.customMenuBgDataUrl}') center/cover`
        : `linear-gradient(160deg,${hexA(c[0], 0.97)},${hexA(c[1], 0.97)} 60%,${hexA(c[2], 0.97)})`;
      const btn = ui.menuButtonColor || acc;
      const btnT = ui.menuButtonTextColor || '#ffffff';
      const ff = font(ui.menuButtonFont || ui.titleFont || ui.dialogueFont);
      const lum = (hex: string) => {
        const h = String(hex || '').replace('#', '');
        if (!/^[0-9a-fA-F]{6}/.test(h)) return 0;
        const n = parseInt(h.slice(0, 6), 16);
        return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      };
      const light = !(ui.titleBg === 'image' && ui.customMenuBgDataUrl) && (lum(c[0]) + lum(c[1]) + lum(c[2])) / 3 > 0.62;
      const txt = light ? '#2a1b2e' : '#f1f5f9';
      css += `.vnk-panel,.gs-card,.pause-card{background:${bg} !important;border:.3cqh solid ${hexA(acc, 0.6)} !important;font-family:${ff} !important;box-shadow:0 0 0 .4cqh ${hexA(acc, 0.15)},0 3cqh 8cqh rgba(0,0,0,.6) !important}`
        + `.vnk-ph,.gs-card .gs-head,.gs-card h2,.pause-card strong{color:${acc} !important}`
        + `.vnk-ph{border-bottom-color:${hexA(acc, 0.35)} !important}`
        + `.gs-card button:not(.alt):not([data-v]),.pause-card button{background:${btn} !important;color:${btnT} !important;font-family:${ff} !important}`
        + `.vnk-slot{border-color:${hexA(acc, 0.35)} !important}.vnk-slot:hover{border-color:${acc} !important}`
        + `.vnk-panel,.vnk-panel .vnk-log div,.vnk-slot,.gs-card,.gs-card label,.gs-card .gs-row,.pause-card{color:${txt} !important}`
        + (light ? `.vnk-slot,.gs-card .gs-row{background:rgba(255,255,255,.45) !important}.vnk-ph button,.gs-card button.alt{color:${txt} !important}` : '');
    }
    el.textContent = css;
  }

  const PATTERNS: Record<string, (col: string) => string> = {
    dots: (k) => `radial-gradient(${k} 18%,transparent 20%) 0 0/6cqh 6cqh,radial-gradient(${k} 18%,transparent 20%) 3cqh 3cqh/6cqh 6cqh`,
    stripes: (k) => `repeating-linear-gradient(45deg,${k} 0 1.6cqh,transparent 1.6cqh 4.8cqh)`,
    checker: (k) => `repeating-conic-gradient(${k} 0 25%,transparent 0 50%) 0 0/8cqh 8cqh`,
    grid: (k) => `linear-gradient(${k} .25cqh,transparent .25cqh) 0 0/6cqh 6cqh,linear-gradient(90deg,${k} .25cqh,transparent .25cqh) 0 0/6cqh 6cqh`,
    hearts: (k) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><path d='M30 46 C10 32 14 16 24 16 C28 16 30 20 30 22 C30 20 32 16 36 16 C46 16 50 32 30 46Z' fill='${k}'/></svg>`)}") 0 0/8cqh 8cqh`,
    stars: (k) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><path d='M30 12 L34 26 L48 26 L37 34 L41 48 L30 40 L19 48 L23 34 L12 26 L26 26Z' fill='${k}'/></svg>`)}") 0 0/8cqh 8cqh`,
  };
  function patternLayer(ui: any): string {
    const p = ui.titlePattern;
    if (!p || p === 'none' || !PATTERNS[p]) return '';
    const col = hexA(ui.titlePatternColor || '#ffffff', 0.16);
    return `<div class="vnk-tpat" style="background:${PATTERNS[p](col)}"></div>`;
  }

  // Deterministic pseudo random so previews never flicker between renders.
  const rnd = (i: number, salt: number) => {
    const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  const hexA = (hex: string, a: number) => {
    const h = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}/.test(h)) return hex;
    const n = parseInt(h.slice(0, 6), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };

  // ───────────────────────────── CSS ─────────────────────────────
  function css(): string {
    return `
.vnk{position:absolute;inset:0;container-type:size;overflow:hidden;font-family:${FONTS.sans};color:#fff;-webkit-font-smoothing:antialiased}
.vnk *{box-sizing:border-box}
:where(.vnk) button{font:inherit;cursor:pointer}
.vnk [data-act]{cursor:pointer}
/* ── title ── */
.vnk-tbg{position:absolute;inset:0;background-size:cover;background-position:center}
.vnk-tdim{position:absolute;inset:0;pointer-events:none}
.vnk-decor{position:absolute;inset:0;pointer-events:none}
.vnk-decor svg{position:absolute;left:0;bottom:0;width:100%;height:100%}
.vnk-fx{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.vnk-fx i{position:absolute;display:block;will-change:transform,opacity}
.vnk-tcast{position:absolute;bottom:0;height:68%;display:flex;align-items:flex-end;pointer-events:none;animation:vnk-rise 1s ease-out both}
.vnk-tcast.anim{animation:none}
.vnk-tcast .vnk-cha.in-rise{animation:vnk-castrise .9s cubic-bezier(.2,.8,.2,1) both}
.vnk-tcast .vnk-cha.in-slide{animation:vnk-castslide .9s cubic-bezier(.2,.8,.2,1) both}
@keyframes vnk-castrise{from{opacity:0;transform:translateY(40%)}to{opacity:1;transform:none}}
@keyframes vnk-castslide{from{opacity:0;transform:translateX(60%)}to{opacity:1;transform:none}}
.vnk-tpat{position:absolute;inset:-20cqh;pointer-events:none;animation:vnk-patmove 14s linear infinite}
@keyframes vnk-patmove{from{transform:translate(0,0)}to{transform:translate(16cqh,16cqh)}}
.vnk-name.pimg{background-size:100% 100% !important;background-repeat:no-repeat !important;background-color:transparent !important;clip-path:none;border-radius:0;box-shadow:none}
.vnk-tcast .vnk-cha{height:100%;aspect-ratio:1/1;margin:0 -9cqh;filter:drop-shadow(0 1.5cqh 2.5cqh rgba(0,0,0,.45))}
.vnk-tblock{position:absolute;display:flex;flex-direction:column;gap:1.2cqh;width:max-content;max-width:84%;z-index:2;animation:vnk-fadeup .9s ease-out both}
.vnk-logo{height:13cqh;object-fit:contain}
.vnk-author{font-size:2.1cqh;letter-spacing:.5cqh;text-transform:uppercase;font-weight:700}
.vnk-h1{margin:0;line-height:1.02;font-weight:900;letter-spacing:-.1cqh;white-space:pre-line}
.vnk-sub{margin:0;font-size:2.6cqh;opacity:.92;max-width:70cqh}
.vnk-tbtns{position:absolute;display:flex;gap:1.6cqh;z-index:2;width:max-content;max-width:92%}
.vnk-tbtns .vnk-mb{flex-shrink:0}
.vnk-tbtns.col{flex-direction:column;min-width:32cqh}
.vnk-tbtns.row{flex-wrap:wrap}
.vnk-mb{position:relative;border:0;padding:1.5cqh 3.6cqh;font-size:2.5cqh;font-weight:800;letter-spacing:.06cqh;transition:transform .18s,filter .18s,box-shadow .18s;animation:vnk-fadeup .7s ease-out both;white-space:nowrap}
.vnk-mb:hover{scale:1.05;filter:brightness(1.12)}
.vnk-foot{position:absolute;left:2.4cqh;right:2.4cqh;bottom:1.8cqh;display:flex;justify-content:space-between;font-size:1.8cqh;opacity:.75;pointer-events:none}
.vnk-edit{outline:.25cqh dashed rgba(44,232,245,.75);outline-offset:1cqh;cursor:move!important;border-radius:1cqh}
.vnk-edit.btns{outline-color:rgba(254,174,52,.85)}
/* ── characters on stage ── */
.vnk-stage{position:absolute;inset:0;pointer-events:none}
.vnk-ch{position:absolute;bottom:0;transform:translateX(-50%);transition:left .45s ease,filter .3s ease,transform .3s ease}
.vnk-ch.enter-fade{animation:vnk-in .45s ease-out both}
.vnk-ch.enter-slide-left{animation:vnk-slidel .5s ease-out both}
.vnk-ch.enter-slide-right{animation:vnk-slider .5s ease-out both}
.vnk-ch.enter-hop{animation:vnk-in .3s ease-out both,vnk-hop .45s ease-out .05s}
.vnk-ch.hop{animation:vnk-hop .45s ease-out}
.vnk-ch.zoom,.vnk-ch.zoom.talk{transform:translateX(-50%) scale(1.75);transform-origin:50% 6%;z-index:6!important;filter:none}
.vnk-warn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(6,8,14,.92);z-index:40}
.vnk-warn>div{max-width:70%;text-align:center;font-size:3.4cqh;line-height:1.45;white-space:pre-line;color:#f1f5f9}
.vnk-warn button{margin-top:4cqh;border:0;border-radius:1.2cqh;padding:1.4cqh 5cqh;font-size:3cqh;font-weight:800;cursor:pointer}
.vnk-splash{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 50%,#1b1f2e,#05060a);cursor:pointer;animation:vnk-fade .6s ease-out both}
.vnk-splash>div{font-size:8cqh;font-weight:800;letter-spacing:.06em;text-align:center;white-space:pre-line;color:#fff;text-shadow:0 .6cqh 2cqh rgba(0,0,0,.6)}
@keyframes vnk-hop{0%,100%{translate:0 0}35%{translate:0 -4.5cqh}65%{translate:0 0}80%{translate:0 -1.2cqh}}
.vnk-mg{position:absolute;inset:0;background:linear-gradient(135deg,#7a4a26,#a8693a 45%,#8a5530);display:flex;align-items:center;justify-content:flex-end;padding:2.5cqh 4cqh}
.vnk-mg-book{position:relative;height:96%;aspect-ratio:1.45/1;display:flex;border-radius:1.4cqh;box-shadow:0 2cqh 5cqh rgba(0,0,0,.45);overflow:hidden;margin-right:6%}
.vnk-mg-left{flex:1;background:repeating-linear-gradient(#ececec 0 6.6cqh,#9aa5d6 6.6cqh 6.8cqh);position:relative;border-right:1.2cqh solid #3f6b46}
.vnk-mg-page{flex:1.15;background:#fff repeating-linear-gradient(transparent 0 8.8cqh,#b9bfe3 8.8cqh 9.05cqh);padding:8cqh 4cqh 4cqh;position:relative}
.vnk-mg-count{position:absolute;top:2.6cqh;right:4cqh;font-size:4.2cqh;color:#111}
.vnk-mg-words{display:grid;grid-template-columns:1fr 1fr;row-gap:2.6cqh;column-gap:3cqh}
.vnk-mg-w{background:none;border:0;text-align:left;font-size:4.6cqh;color:#111;cursor:pointer;padding:.4cqh .6cqh;border-radius:.8cqh;font:inherit;font-size:4.6cqh;line-height:6.2cqh}
.vnk-mg-w:hover{color:#c2187a;text-shadow:0 0 1.2cqh rgba(255,105,180,.55)}
.vnk-mg-react{position:absolute;left:3%;bottom:4%;display:flex;align-items:flex-end;gap:1cqh;height:34%}
.vnk-mg-r{height:100%;aspect-ratio:.62/1;position:relative;filter:drop-shadow(0 .6cqh .8cqh rgba(0,0,0,.35))}
.vnk-mg-r.hop{animation:vnk-mghop .55s ease-out}
.vnk-mg-r .vnk-cha{position:absolute;inset:0}
@keyframes vnk-mghop{0%,100%{translate:0 0;scale:1}30%{translate:0 -5cqh;scale:1.12}60%{translate:0 0;scale:1.04}}
.vnk-mg-intro{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.25);z-index:4}
.vnk-mg-intro>div{background:#fde7f3;border:.4cqh solid #f7a8cf;padding:4cqh 5cqh;max-width:60%;text-align:center;color:#111;font-size:3.6cqh;line-height:1.35;white-space:pre-line}
.vnk-mg-intro button{margin-top:3cqh;border:0;border-radius:1cqh;background:#c2187a;color:#fff;font-weight:800;padding:1.2cqh 4cqh;font-size:3.2cqh;cursor:pointer}
@keyframes vnk-slidel{from{opacity:0;translate:-40cqh 0}to{opacity:1;translate:0 0}}
@keyframes vnk-slider{from{opacity:0;translate:40cqh 0}to{opacity:1;translate:0 0}}
.vnk-ch.dim{filter:brightness(.5) saturate(.7)}
.vnk-ch.talk{transform:translateX(-50%) scale(1.03)}
.vnk-cha{position:relative}
.vnk-cha>div,.vnk-cha svg,.vnk-cha img{width:100%!important;height:100%!important;border:0!important;background:transparent!important;border-radius:0!important;box-shadow:none!important;object-fit:contain}
/* ── dialogue ── */
.vnk-dlg{display:flex;flex-direction:column;padding:2.6cqh}
.vnk-dlg.pos-bottom{justify-content:flex-end}
.vnk-dlg.pos-top{justify-content:flex-start;padding-top:7cqh}
.vnk-dlg.pos-center{justify-content:center}
.vnk-boxwrap{position:relative;z-index:3;align-self:center;width:100%}
.vnk-box{position:relative;padding:2.4cqh 3.2cqh;min-height:20cqh;animation:vnk-boxin .35s ease-out both}
.vnk-name{font-weight:800;font-size:3.1cqh;line-height:1.1}
.vnk-name.inline{margin-bottom:1cqh}
.vnk-name.tab,.vnk-name.ribbon,.vnk-name.bubble{position:absolute;top:0;left:3cqh;transform:translateY(-78%);padding:.9cqh 2.6cqh;z-index:2}
.vnk-name.tab{border-radius:1.4cqh 1.4cqh 0 0}
.vnk-name.ribbon{clip-path:polygon(0 0,100% 0,94% 50%,100% 100%,0 100%,6% 50%);padding:.9cqh 4cqh}
.vnk-name.bubble{border-radius:99cqh;transform:translateY(-62%);box-shadow:0 .6cqh 1.4cqh rgba(0,0,0,.35)}
.vnk-text{line-height:1.5;white-space:pre-line;min-height:7cqh}
.vnk-caret{display:inline-block;margin-left:1cqh;font-size:.8em;animation:vnk-bob .9s ease-in-out infinite;visibility:hidden}
.vnk-dlg.done .vnk-caret{visibility:visible}
.vnk-dlg .vnk-choices,.vnk-dlg .vnk-float,.vnk-dlg .vnk-next{visibility:hidden}
.vnk-dlg.done .vnk-choices,.vnk-dlg.done .vnk-float,.vnk-dlg.done .vnk-next{visibility:visible}
.vnk-dlg .vnk-inrow{visibility:hidden}.vnk-dlg.done .vnk-inrow{visibility:visible}
.vnk-inrow{display:flex;gap:1.2cqh;margin-top:1.8cqh;align-items:stretch;max-width:96cqh}
.vnk-in{flex:1;min-width:0;border:.2cqh solid;padding:1.1cqh 2.2cqh;font-size:2.7cqh;font-weight:700;outline:none;caret-color:currentColor;animation:vnk-fadeup .4s ease-out both}
.vnk-in::placeholder{color:inherit;opacity:.45}
.vnk-in:focus{filter:brightness(1.18);box-shadow:0 0 0 .45cqh rgba(255,255,255,.22),0 .8cqh 1.8cqh rgba(0,0,0,.25)}
.vnk-inrow .vnk-cb{text-align:center;white-space:nowrap}
.vnk-choices{display:flex;gap:1.2cqh;margin-top:1.8cqh}
.vnk-choices.inline{flex-wrap:wrap}
.vnk-choices.stack{flex-direction:column}
.vnk-choices.grid-2{display:grid;grid-template-columns:1fr 1fr}
.vnk-float{position:absolute;inset:0;z-index:4;display:flex;flex-direction:column;justify-content:center;gap:1.8cqh;padding:0 10%;pointer-events:none}
.vnk-float.right{align-items:flex-end}
.vnk-float.center{align-items:center}
.vnk-float .vnk-cb{pointer-events:auto;width:min(64cqh,70%);text-align:center;font-size:2.8cqh;padding:1.6cqh 3cqh}
.vnk-cb{border:.2cqh solid;padding:1.1cqh 2.4cqh;font-size:2.4cqh;font-weight:700;text-align:left;transition:transform .15s,filter .15s,box-shadow .15s;animation:vnk-fadeup .4s ease-out both}
.vnk-cb:hover{translate:.6cqh 0;filter:brightness(1.15)}
.vnk-next{display:inline-flex;margin-top:1.6cqh;border:0;border-radius:99cqh;padding:1cqh 2.8cqh;font-size:2.2cqh;font-weight:800}
.vnk-qm{position:absolute;right:2.2cqh;bottom:.9cqh;display:flex;gap:1.8cqh;font-size:1.75cqh;font-weight:700;letter-spacing:.12cqh;text-transform:uppercase}
.vnk-qm span{opacity:.62;transition:opacity .15s}
.vnk-qm span:hover,.vnk-qm span.on{opacity:1}
.vnk-mode{position:absolute;top:2.4cqh;right:2.6cqh;z-index:6;padding:.6cqh 1.8cqh;border-radius:99cqh;background:rgba(0,0,0,.55);font-size:1.9cqh;font-weight:800;letter-spacing:.2cqh;animation:vnk-blink 1.2s ease-in-out infinite}
/* ── ending ── */
.vnk-end{position:absolute;inset:0;z-index:8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2.4cqh;text-align:center;padding:6cqh;background:radial-gradient(ellipse at center,rgba(0,0,0,.35),rgba(0,0,0,.85));animation:vnk-fade 1.2s ease-out both}
.vnk-end small{font-size:2.2cqh;letter-spacing:.8cqh;text-transform:uppercase;opacity:.8}
.vnk-end h2{margin:0;font-size:8cqh;line-height:1;font-weight:900}
.vnk-end p{margin:0;max-width:90cqh;font-size:2.8cqh;line-height:1.5;opacity:.92;white-space:pre-line}
.vnk-end .row{display:flex;gap:1.6cqh;margin-top:1cqh}
/* ── overlays (history / save / load / endings) ── */
.vnk-ov{position:absolute;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;background:rgba(4,6,14,.78);backdrop-filter:blur(.6cqh);animation:vnk-fade .2s ease-out both}
.vnk-panel{width:min(150cqh,92%);max-height:86%;display:flex;flex-direction:column;border-radius:2cqh;border:.2cqh solid rgba(255,255,255,.14);background:rgba(12,16,28,.94);box-shadow:0 3cqh 8cqh rgba(0,0,0,.6);overflow:hidden}
.vnk-ph{display:flex;align-items:center;justify-content:space-between;padding:2cqh 3cqh;border-bottom:.2cqh solid rgba(255,255,255,.1);font-size:3cqh;font-weight:900;letter-spacing:.1cqh}
.vnk-ph button{background:rgba(255,255,255,.1);color:#fff;border:0;border-radius:1cqh;padding:.8cqh 2cqh;font-size:2cqh;font-weight:800}
.vnk-pb{overflow:auto;padding:2.4cqh 3cqh;display:flex;flex-direction:column;gap:2cqh}
.vnk-log b{display:block;font-size:2.2cqh;margin-bottom:.3cqh}
.vnk-log div{font-size:2.3cqh;line-height:1.45;opacity:.9;white-space:pre-line}
.vnk-log.choice div{font-style:italic;opacity:.7}
.vnk-slots{display:grid;grid-template-columns:repeat(3,1fr);gap:2cqh}
.vnk-slot .sh{position:relative;overflow:hidden}
.vnk-slot .sh>span{position:relative;z-index:2}
.vnk-slot .th{position:absolute;inset:0;z-index:1}
.vnk-slot .th .vnk-cha{position:absolute;bottom:-8%;height:120%;aspect-ratio:1/1;transform:translateX(-50%)}
.vnk-pages{display:flex;justify-content:center;gap:1cqh;margin-top:2.2cqh}
.vnk-pages button{min-width:5cqh;padding:.8cqh 1.4cqh;border-radius:1cqh;border:.2cqh solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:inherit;font-weight:800;font-size:2.2cqh;cursor:pointer}
.vnk-pages button.on{background:rgba(255,255,255,.28);border-color:rgba(255,255,255,.6)}
.vnk-tw.rich .c{visibility:hidden}
.vnk-tw.rich .c.on,.vnk-dlg.done .vnk-tw.rich .c{visibility:visible}
.vnk-shk{display:inline-block;animation:vnk-shk .12s steps(2) infinite}
@keyframes vnk-shk{0%{transform:translate(.1cqh,-.15cqh)}50%{transform:translate(-.15cqh,.1cqh)}100%{transform:translate(.05cqh,.12cqh)}}
.vnk-mode.skip i{font-style:normal;display:inline-block;animation:vnk-skipar .9s infinite}
.vnk-mode.skip i:nth-child(2){animation-delay:.15s}.vnk-mode.skip i:nth-child(3){animation-delay:.3s}
@keyframes vnk-skipar{0%,100%{opacity:.25}50%{opacity:1}}
.vnk-fxov{position:absolute;inset:0;pointer-events:none;z-index:60}
.vnk-fxov.fx-fade{background:#000;animation:vnk-fxfade 1s ease-out forwards}
@keyframes vnk-fxfade{from{opacity:1}to{opacity:0}}
.vnk-fxov.fx-flash{background:#fff;animation:vnk-fxfade .7s ease-out forwards}
.vnk-fxov.fx-dark{background:rgba(0,0,0,.55);animation:vnk-fade .5s ease-out both}
.vnk-fxov.fx-noise{opacity:.22;mix-blend-mode:screen;background-size:180px 180px;animation:vnk-noise .25s steps(3) infinite}
@keyframes vnk-noise{0%{background-position:0 0}33%{background-position:-60px 40px}66%{background-position:50px -30px}100%{background-position:0 0}}
.vnk-fxov.fx-scan{background:repeating-linear-gradient(0deg,rgba(255,0,80,.12) 0 .4cqh,transparent .4cqh 1.2cqh);mix-blend-mode:screen}
.vnk-fx-shake{animation:vnk-fxshake .65s cubic-bezier(.36,.07,.19,.97) both}
@keyframes vnk-fxshake{10%,90%{transform:translate(-.4%,0)}20%,80%{transform:translate(.8%,.3%)}30%,50%,70%{transform:translate(-1.2%,-.3%)}40%,60%{transform:translate(1.2%,.2%)}}
.vnk-fx-glitch{animation:vnk-fxglitch .9s steps(1) both}
@keyframes vnk-fxglitch{0%{filter:none;transform:none}10%{filter:hue-rotate(90deg) saturate(3);transform:translate(-1.5%,0) skewX(4deg)}20%{filter:invert(1);transform:translate(1%,.5%)}30%{filter:none;transform:translate(0,-1%);clip-path:inset(10% 0 40% 0)}45%{filter:hue-rotate(-120deg) contrast(2);transform:translate(2%,0);clip-path:inset(50% 0 5% 0)}60%{filter:none;clip-path:none;transform:translate(-.5%,.5%) skewX(-6deg)}75%{filter:saturate(4) hue-rotate(40deg);transform:none}100%{filter:none;transform:none;clip-path:none}}
.vnk-fx-invert{filter:invert(1) hue-rotate(180deg)}
.vnk-fxov.fx-crash{pointer-events:auto;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.25);z-index:80;font-family:'Segoe UI',system-ui,sans-serif}
.vnk-fxov.fx-crash.black{background:#000}
.vnk-fxov.fx-crash .win{width:min(70cqh,80%);background:#f3f3f3;color:#111;border:1px solid #888;box-shadow:0 1.6cqh 5cqh rgba(0,0,0,.5)}
.vnk-fxov.fx-crash .bar{background:#fff;padding:1cqh 1.6cqh;font-size:2cqh;border-bottom:1px solid #ddd}
.vnk-fxov.fx-crash .body{display:flex;gap:2cqh;align-items:center;padding:3cqh 2.6cqh;font-size:2.3cqh}
.vnk-fxov.fx-crash .body b{display:flex;align-items:center;justify-content:center;width:5cqh;height:5cqh;border-radius:50%;background:#c42b1c;color:#fff;font-size:3cqh;flex-shrink:0}
.vnk-fxov.fx-crash .btns{display:flex;justify-content:flex-end;padding:1.4cqh 2cqh;background:#e8e8e8}
.vnk-fxov.fx-crash button{padding:.9cqh 2.4cqh;font-size:2cqh;border:1px solid #0067c0;background:#0067c0;color:#fff;cursor:pointer}
.vnk-slot{border:.2cqh solid rgba(255,255,255,.14);border-radius:1.6cqh;overflow:hidden;background:rgba(255,255,255,.04);text-align:left;color:#fff;padding:0;transition:transform .15s,border-color .15s}
.vnk-slot:hover{transform:translateY(-.4cqh);border-color:rgba(255,255,255,.45)}
.vnk-slot .sh{height:13cqh;display:flex;align-items:flex-end;padding:1.2cqh;font-size:2.2cqh;font-weight:900;text-shadow:0 .2cqh .6cqh #000;background-size:cover;background-position:center}
.vnk-slot .si{padding:1.2cqh 1.4cqh;font-size:1.8cqh;line-height:1.4;opacity:.85;min-height:7cqh}
.vnk-slot.empty .sh{background:repeating-linear-gradient(45deg,rgba(255,255,255,.04) 0 1cqh,transparent 1cqh 2cqh)}
.vnk-endl{display:grid;grid-template-columns:repeat(2,1fr);gap:1.6cqh}
.vnk-endl div{border-radius:1.4cqh;padding:1.6cqh 2cqh;background:rgba(255,255,255,.06);font-size:2.3cqh;font-weight:800}
.vnk-endl div.locked{opacity:.4;font-weight:600}
/* ── keyframes ── */
@keyframes vnk-fadeup{from{opacity:0;translate:0 2.4cqh}to{opacity:1;translate:0 0}}
@keyframes vnk-fade{from{opacity:0}to{opacity:1}}
@keyframes vnk-boxin{from{opacity:0;translate:0 1.6cqh}to{opacity:1;translate:0 0}}
@keyframes vnk-in{from{opacity:0;margin-bottom:-2cqh}to{opacity:1;margin-bottom:0}}
@keyframes vnk-rise{from{opacity:0;translate:0 6cqh}to{opacity:1;translate:0 0}}
@keyframes vnk-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(.6cqh)}}
@keyframes vnk-blink{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes vnk-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.4cqh)}}
@keyframes vnk-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
@keyframes vnk-swing{0%,100%{transform:rotate(-1.5deg)}50%{transform:rotate(1.5deg)}}
@keyframes vnk-fall{from{transform:translate3d(0,-12cqh,0) rotate(0)}to{transform:translate3d(var(--dx,0),112cqh,0) rotate(var(--rot,0deg))}}
@keyframes vnk-riseup{from{transform:translate3d(0,0,0);opacity:0}10%{opacity:var(--op,1)}90%{opacity:var(--op,1)}to{transform:translate3d(var(--dx,0),-112cqh,0);opacity:0}}
@keyframes vnk-twinkle{0%,100%{opacity:.15;transform:scale(.6)}50%{opacity:1;transform:scale(1)}}
@keyframes vnk-wander{0%{transform:translate(0,0);opacity:.2}25%{opacity:1}50%{transform:translate(var(--dx,4cqh),var(--dy,-4cqh));opacity:.4}75%{opacity:1}100%{transform:translate(0,0);opacity:.2}}
@keyframes vnk-scan{from{background-position:0 0}to{background-position:0 1.2cqh}}
@keyframes vnk-grid{from{background-position:0 0}to{background-position:0 6cqh}}
@keyframes vnk-drift{from{transform:translateX(-30%)}to{transform:translateX(130%)}}
`;
  }

  // ───────────────────────────── title art ─────────────────────────────
  function particles(fx: string): string {
    if (!fx || fx === 'none') return '';
    const n = fx === 'rain' ? 70 : fx === 'stars' || fx === 'sparkles' ? 60 : 36;
    let out = '';
    for (let i = 0; i < n; i++) {
      const left = (rnd(i, 1) * 100).toFixed(2);
      const top = (rnd(i, 2) * 100).toFixed(2);
      const dur = rnd(i, 3);
      const delay = -(rnd(i, 4) * 12).toFixed(2);
      const sz = rnd(i, 5);
      let st = '';
      if (fx === 'petals') {
        const s = (1.2 + sz * 1.4).toFixed(2);
        st = `left:${left}%;top:0;width:${s}cqh;height:${(+s * 0.7).toFixed(2)}cqh;border-radius:100% 0 100% 0;background:linear-gradient(135deg,#ffd6e7,#ff8fbf);opacity:.9;--dx:${((rnd(i, 6) - 0.3) * 40).toFixed(1)}cqh;--rot:${Math.round(rnd(i, 7) * 720)}deg;animation:vnk-fall ${(7 + dur * 7).toFixed(2)}s linear ${delay}s infinite`;
      } else if (fx === 'snow') {
        const s = (0.5 + sz * 1).toFixed(2);
        st = `left:${left}%;top:0;width:${s}cqh;height:${s}cqh;border-radius:50%;background:#fff;opacity:${(0.5 + sz * 0.5).toFixed(2)};--dx:${((rnd(i, 6) - 0.5) * 14).toFixed(1)}cqh;animation:vnk-fall ${(8 + dur * 8).toFixed(2)}s linear ${delay}s infinite`;
      } else if (fx === 'rain') {
        st = `left:${left}%;top:0;width:.18cqh;height:${(3 + sz * 4).toFixed(1)}cqh;background:linear-gradient(transparent,rgba(190,215,255,.75));--dx:-6cqh;animation:vnk-fall ${(0.6 + dur * 0.5).toFixed(2)}s linear ${(+delay / 10).toFixed(2)}s infinite`;
      } else if (fx === 'stars') {
        const s = (0.25 + sz * 0.45).toFixed(2);
        st = `left:${left}%;top:${(+top * 0.7).toFixed(2)}%;width:${s}cqh;height:${s}cqh;border-radius:50%;background:#fff;box-shadow:0 0 ${(+s * 3).toFixed(2)}cqh #fff;animation:vnk-twinkle ${(2 + dur * 4).toFixed(2)}s ease-in-out ${delay}s infinite`;
      } else if (fx === 'sparkles') {
        const s = (1 + sz * 2).toFixed(2);
        st = `left:${left}%;top:${top}%;width:${s}cqh;height:${s}cqh;background:#fff7c2;clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%);animation:vnk-twinkle ${(2 + dur * 3).toFixed(2)}s ease-in-out ${delay}s infinite`;
      } else if (fx === 'fireflies') {
        const s = (0.5 + sz * 0.7).toFixed(2);
        st = `left:${left}%;top:${(30 + +top * 0.65).toFixed(2)}%;width:${s}cqh;height:${s}cqh;border-radius:50%;background:#fef08a;box-shadow:0 0 1.6cqh .5cqh rgba(253,224,71,.8);--dx:${((rnd(i, 6) - 0.5) * 16).toFixed(1)}cqh;--dy:${((rnd(i, 7) - 0.5) * 16).toFixed(1)}cqh;animation:vnk-wander ${(5 + dur * 7).toFixed(2)}s ease-in-out ${delay}s infinite`;
      } else if (fx === 'bubbles') {
        const s = (1 + sz * 2.6).toFixed(2);
        st = `left:${left}%;bottom:-6cqh;width:${s}cqh;height:${s}cqh;border-radius:50%;border:.2cqh solid rgba(255,255,255,.6);background:radial-gradient(circle at 30% 30%,rgba(255,255,255,.5),rgba(255,255,255,.05) 60%);--op:.8;--dx:${((rnd(i, 6) - 0.5) * 10).toFixed(1)}cqh;animation:vnk-riseup ${(7 + dur * 8).toFixed(2)}s ease-in ${delay}s infinite`;
      } else if (fx === 'embers') {
        const s = (0.35 + sz * 0.6).toFixed(2);
        st = `left:${left}%;bottom:-2cqh;width:${s}cqh;height:${s}cqh;border-radius:50%;background:#fdba74;box-shadow:0 0 1.2cqh .3cqh rgba(249,115,22,.9);--op:.95;--dx:${((rnd(i, 6) - 0.5) * 24).toFixed(1)}cqh;animation:vnk-riseup ${(4 + dur * 5).toFixed(2)}s ease-out ${delay}s infinite`;
      }
      out += `<i style="${st}"></i>`;
    }
    return `<div class="vnk-fx">${out}</div>`;
  }

  function decor(kind: string, c: string[], accent: string): string {
    const [c1, c2, c3] = c;
    if (kind === 'sun')
      return `<div class="vnk-decor"><div style="position:absolute;left:50%;top:38%;width:46cqh;height:46cqh;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle,#fff6d5 0%,${accent} 55%,${hexA(accent, 0)} 72%);opacity:.95"></div><svg viewBox="0 0 1000 300" preserveAspectRatio="none" style="height:42%"><path d="M0 170 Q120 90 250 150 T520 120 T800 150 T1000 110 V300 H0Z" fill="${c3}" opacity=".7"/><path d="M0 220 Q160 150 330 200 T660 190 T1000 170 V300 H0Z" fill="${c3}"/></svg></div>`;
    if (kind === 'moon')
      return `<div class="vnk-decor"><div style="position:absolute;right:14%;top:12%;width:20cqh;height:20cqh;border-radius:50%;box-shadow:-3cqh 2cqh 0 0 #fdf4d7;filter:drop-shadow(0 0 3cqh rgba(253,244,215,.55))"></div><svg viewBox="0 0 1000 300" preserveAspectRatio="none" style="height:46%"><path d="M0 200 L120 90 L210 170 L330 60 L470 190 L560 120 L700 210 L820 100 L1000 220 V300 H0Z" fill="${c3}" opacity=".75"/><path d="M0 250 L150 180 L300 240 L480 170 L640 250 L800 190 L1000 260 V300 H0Z" fill="${c3}"/></svg></div>`;
    if (kind === 'hills')
      return `<div class="vnk-decor"><svg viewBox="0 0 1000 300" preserveAspectRatio="none" style="height:55%"><path d="M0 140 C150 60 300 160 480 110 S800 60 1000 120 V300 H0Z" fill="${c2}" opacity=".55"/><path d="M0 190 C180 120 360 220 560 170 S860 130 1000 180 V300 H0Z" fill="${c3}" opacity=".8"/><path d="M0 250 C220 200 420 270 640 235 S900 215 1000 245 V300 H0Z" fill="${c3}"/></svg></div>`;
    if (kind === 'city') {
      let b = '';
      for (let i = 0; i < 26; i++) {
        const w = 22 + rnd(i, 9) * 30;
        const h = 60 + rnd(i, 10) * 170;
        const x = i * 40 - 10;
        b += `<rect x="${x.toFixed(0)}" y="${(300 - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`;
        for (let k = 0; k < 4; k++) if (rnd(i * 7 + k, 11) > 0.55) b += `<rect x="${(x + 5 + (k % 2) * 9).toFixed(0)}" y="${(300 - h + 12 + Math.floor(k / 2) * 18).toFixed(0)}" width="5" height="7" fill="${accent}" opacity=".85"/>`;
      }
      return `<div class="vnk-decor"><svg viewBox="0 0 1000 300" preserveAspectRatio="none" style="height:52%"><g fill="${c3}">${b}</g></svg></div>`;
    }
    if (kind === 'grid')
      return `<div class="vnk-decor"><div style="position:absolute;left:50%;top:24%;width:44cqh;height:44cqh;transform:translateX(-50%);border-radius:50%;background:linear-gradient(${accent},#ffd36e);-webkit-mask:repeating-linear-gradient(180deg,#000 0 3.2cqh,transparent 3.2cqh 4.4cqh);mask:repeating-linear-gradient(180deg,#000 0 62%,transparent 62% 70%,#000 70% 78%,transparent 78% 84%,#000 84% 90%,transparent 90% 94%,#000 94%);box-shadow:0 0 8cqh ${hexA(accent, 0.6)}"></div><div style="position:absolute;left:-50%;right:-50%;bottom:0;height:40%;transform:perspective(40cqh) rotateX(62deg);transform-origin:50% 100%;background-image:linear-gradient(${accent} .25cqh,transparent .25cqh),linear-gradient(90deg,${accent} .25cqh,transparent .25cqh);background-size:6cqh 6cqh;animation:vnk-grid 1.4s linear infinite;opacity:.85;-webkit-mask:linear-gradient(transparent,#000 40%);mask:linear-gradient(transparent,#000 40%)"></div></div>`;
    if (kind === 'scanlines')
      return `<div class="vnk-decor" style="z-index:5;background:repeating-linear-gradient(rgba(0,0,0,.22) 0 .3cqh,transparent .3cqh .6cqh);animation:vnk-scan .5s linear infinite;mix-blend-mode:multiply"></div><div class="vnk-decor" style="z-index:5;box-shadow:inset 0 0 14cqh rgba(0,0,0,.75)"></div>`;
    if (kind === 'frame')
      return `<div class="vnk-decor" style="z-index:5;inset:2.4cqh;border:.45cqh solid ${accent};outline:.2cqh solid ${hexA(accent, 0.5)};outline-offset:-1.4cqh;border-radius:1cqh"></div>${[0, 1, 2, 3]
        .map(
          (k) =>
            `<div class="vnk-decor" style="z-index:5;inset:auto;${k < 2 ? 'top' : 'bottom'}:1.2cqh;${k % 2 ? 'right' : 'left'}:1.2cqh;width:5cqh;height:5cqh;background:${accent};clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)"></div>`,
        )
        .join('')}`;
    if (kind === 'clouds') {
      let cl = '';
      for (let i = 0; i < 6; i++) {
        const top = 6 + rnd(i, 12) * 50;
        const s = 14 + rnd(i, 13) * 18;
        cl += `<div style="position:absolute;top:${top.toFixed(1)}%;left:0;width:${(s * 2.2).toFixed(1)}cqh;height:${s.toFixed(1)}cqh;border-radius:99cqh;background:rgba(255,255,255,${(0.35 + rnd(i, 14) * 0.35).toFixed(2)});filter:blur(.6cqh);box-shadow:${(s * 0.5).toFixed(1)}cqh -${(s * 0.35).toFixed(1)}cqh 0 -${(s * 0.05).toFixed(1)}cqh rgba(255,255,255,.5);animation:vnk-drift ${(50 + rnd(i, 15) * 60).toFixed(0)}s linear -${(rnd(i, 16) * 60).toFixed(0)}s infinite"></div>`;
      }
      return `<div class="vnk-decor">${cl}<svg viewBox="0 0 1000 300" preserveAspectRatio="none" style="height:30%"><path d="M0 200 C200 150 380 230 600 190 S880 160 1000 190 V300 H0Z" fill="${c3}"/></svg></div>`;
    }
    void c1;
    return '';
  }

  function titleTextStyle(ui: any): string {
    const color = ui.menuTitleColor || '#ffffff';
    const acc = ui.titleAccent || '#2ce8f5';
    const size = num(ui.titleSize, 9);
    let s = `font-family:${font(ui.titleFont)};font-size:${size}cqh;color:${color};`;
    const e = ui.titleEffect || 'shadow';
    if (e === 'glow') s += `text-shadow:0 0 1.4cqh ${acc},0 0 4cqh ${acc},0 .4cqh 0 rgba(0,0,0,.35);`;
    else if (e === 'outline') s += `-webkit-text-stroke:.45cqh ${acc};paint-order:stroke fill;text-shadow:0 .8cqh 0 ${acc},0 1.6cqh 2.4cqh rgba(0,0,0,.45);`;
    else if (e === 'gradient') s += `background:linear-gradient(180deg,${color} 15%,${acc} 95%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 .6cqh 1cqh rgba(0,0,0,.45));`;
    else if (e === 'retro') s += `text-shadow:.5cqh .5cqh 0 ${acc},1cqh 1cqh 0 rgba(0,0,0,.55);letter-spacing:.3cqh;text-transform:uppercase;`;
    else if (e === 'soft') s += `text-shadow:0 .3cqh 1.4cqh ${hexA(acc, 0.65)};font-weight:700;`;
    else s += `text-shadow:0 .5cqh 0 rgba(0,0,0,.35),0 1.2cqh 3cqh rgba(0,0,0,.5);`;
    const a = ui.titleAnim || 'none';
    if (a === 'float') s += 'animation:vnk-float 4s ease-in-out infinite;';
    else if (a === 'pulse') s += 'animation:vnk-pulse 3s ease-in-out infinite;';
    else if (a === 'swing') s += 'animation:vnk-swing 5s ease-in-out infinite;transform-origin:50% 0;';
    return s;
  }

  function menuButtonStyle(ui: any, b: any, i: number): string {
    const skin = ui.menuButtonSkin || 'classic';
    const main = ui.menuButtonColor || ui.titleAccent || '#2ce8f5';
    const txt = ui.menuButtonTextColor || '#0f172a';
    const primary = b.style === 'primary' || i === 0;
    let s = `font-family:${font(ui.menuButtonFont || ui.titleFont)};animation-delay:${(0.25 + i * 0.09).toFixed(2)}s;`;
    if (skin === 'classic') {
      const outline = b.style === 'outline';
      const bg = b.bgColor || (primary && b.style === 'primary' ? '#2ce8f5' : outline ? 'transparent' : 'rgba(255,255,255,0.12)');
      s += `background:${bg};color:${b.textColor || (b.style === 'primary' ? '#0f172a' : '#fff')};border:.2cqh solid ${b.bgColor || 'rgba(255,255,255,.28)'};border-radius:1.6cqh;box-shadow:0 1cqh 2.4cqh rgba(0,0,0,.3);`;
    } else if (skin === 'pill') {
      s += primary
        ? `background:${main};color:${txt};border-radius:99cqh;box-shadow:0 .7cqh 0 ${hexA('#000000', 0.28)},0 1.4cqh 3cqh ${hexA(main, 0.45)};`
        : `background:rgba(255,255,255,.92);color:${hexA('#0f172a', 1)};border-radius:99cqh;box-shadow:0 .7cqh 0 rgba(0,0,0,.22);`;
    } else if (skin === 'glass') {
      s += `background:linear-gradient(180deg,rgba(255,255,255,.26),rgba(255,255,255,.08));color:#fff;border:.2cqh solid rgba(255,255,255,.45);border-radius:2cqh;backdrop-filter:blur(1cqh);box-shadow:inset 0 .2cqh 0 rgba(255,255,255,.5),0 1.2cqh 3cqh rgba(0,0,0,.25);${primary ? `outline:.3cqh solid ${hexA(main, 0.7)};outline-offset:.3cqh;` : ''}`;
    } else if (skin === 'paper') {
      s += `background:#fff8ea;color:#5b3a29;border:.25cqh solid #e8c9a6;border-radius:1.2cqh;box-shadow:0 .6cqh 0 #d9b48f,0 1.4cqh 2.4cqh rgba(60,30,10,.25);transform:rotate(${i % 2 ? 0.8 : -0.8}deg);${primary ? `background:${main};color:${txt};border-color:${hexA('#000000', 0.15)};` : ''}`;
    } else if (skin === 'pixel') {
      s += `background:${primary ? main : '#1b1b2f'};color:${primary ? txt : '#fff'};border-radius:0;text-transform:uppercase;letter-spacing:.2cqh;font-family:${FONTS.pixel};box-shadow:0 -.5cqh 0 0 #000,0 .5cqh 0 0 #000,-.5cqh 0 0 0 #000,.5cqh 0 0 0 #000,inset 0 -.6cqh 0 rgba(0,0,0,.35),inset 0 .5cqh 0 rgba(255,255,255,.3);margin:.5cqh;`;
    } else if (skin === 'neon') {
      s += `background:${primary ? hexA(main, 0.18) : 'rgba(0,0,0,.25)'};color:${main};border:.25cqh solid ${main};border-radius:1cqh;text-shadow:0 0 1cqh ${main};box-shadow:0 0 1.6cqh ${hexA(main, 0.7)},inset 0 0 1.6cqh ${hexA(main, 0.35)};text-transform:uppercase;letter-spacing:.3cqh;`;
    } else if (skin === 'ribbon') {
      s += `background:linear-gradient(180deg,${main},${hexA(main, 0.75)});color:${txt};clip-path:polygon(0 0,100% 0,95% 50%,100% 100%,0 100%,5% 50%);padding-left:5.4cqh;padding-right:5.4cqh;border-radius:0;filter:drop-shadow(0 .6cqh 0 rgba(0,0,0,.3));`;
    } else if (skin === 'text') {
      s += `background:transparent;color:${ui.menuButtonColor || '#fff'};padding:.6cqh 1cqh;font-size:3.2cqh;text-align:left;text-shadow:0 .3cqh 1cqh rgba(0,0,0,.65);`;
    }
    return s;
  }

  /**
   * ctx: { ui, title, subtitle, author, buttons:[{label, act, attrs?, style?, bgColor?, textColor?}],
   *        bgUrl?, castHtml?: string[], endings?: {reached,total,label}, version?, editable? }
   */
  function title(ctx: any): string {
    const ui = ctx.ui || {};
    const colors: string[] = ui.titleBgColors || ['#1e1b4b', '#4c1d95', '#0f172a'];
    const accent = ui.titleAccent || '#2ce8f5';
    const bgMode = ui.titleBg || (ui.titleTheme ? 'theme' : 'scene');
    const layout = ui.menuLayout || 'centered';
    let bg = '';
    if (bgMode === 'image' && ctx.bgUrl) bg = `<div class="vnk-tbg" style="background-image:url('${esc(ctx.bgUrl)}')"></div>`;
    else if (bgMode === 'theme') bg = `<div class="vnk-tbg" style="background:linear-gradient(180deg,${colors[0]} 0%,${colors[1]} 58%,${colors[2]} 100%)"></div>`;
    const dim = num(ui.menuOverlayOpacity, bgMode === 'theme' ? 0 : 0.55);
    const align = layout === 'left' ? 'flex-start' : layout === 'right' ? 'flex-end' : 'center';
    const textAlign = layout === 'left' ? 'left' : layout === 'right' ? 'right' : 'center';
    const custom = layout === 'custom';
    const tx = custom ? num(ui.menuTitleXPct, 50) : layout === 'left' ? 8 : layout === 'right' ? 92 : 50;
    const ty = custom ? num(ui.menuTitleYPct, 36) : layout === 'minimal' ? 40 : 34;
    const bx = custom ? num(ui.menuButtonsXPct, 50) : tx;
    const by = custom ? num(ui.menuButtonsYPct, 68) : layout === 'minimal' ? 62 : 70;
    const anchor = (x: number, y: number) =>
      (layout === 'right' && !custom
        ? `right:${100 - x}%;top:${y}%;transform:translateY(-50%);`
        : `left:${x}%;top:${y}%;transform:translate(${layout === 'left' && !custom ? '0' : '-50%'},-50%);`) +
      `align-items:${custom ? 'center' : align};text-align:${custom ? 'center' : textAlign};`;
    const col = ui.menuButtonDirection === 'column' || ui.menuButtonSkin === 'text';
    const side = ui.titleCharSide || 'right';
    const cast = (ctx.castHtml || []).filter(Boolean);
    const canim = ui.titleCastAnim || 'none';
    const castHtml = cast.length
      ? `<div class="vnk-tcast${canim !== 'none' ? ' anim' : ''}" style="${side === 'left' ? 'left:2%' : side === 'center' ? 'left:50%;transform:translateX(-50%)' : 'right:2%'}">${cast
          .map((h: string, i: number) => `<div class="vnk-cha${canim !== 'none' ? ' in-' + canim : ''}" style="animation-delay:${(0.25 + i * 0.35).toFixed(2)}s">${h}</div>`)
          .join('')}</div>`
      : '';
    ensureHead(ui);
    const edit = ctx.editable && custom;
    const subColor = ui.subtitleColor || '#e2e8f0';
    const authorColor = ui.titleAccent || '#2ce8f5';
    const minimal = layout === 'minimal';
    const btns = (ctx.buttons || [])
      .map(
        (b: any, i: number) =>
          `<button class="vnk-mb" data-act="${esc(b.act)}" ${b.attrs || ''} style="${menuButtonStyle(ui, b, i)}">${ui.menuButtonSkin === 'text' ? '▸ ' : ''}${esc(b.label)}</button>`,
      )
      .join('');
    const foot =
      ctx.endings || ctx.version
        ? `<div class="vnk-foot"><span>${ctx.endings ? esc(ctx.endings.label) + ' ' + ctx.endings.reached + '/' + ctx.endings.total : ''}</span><span>${esc(ctx.version || '')}</span></div>`
        : '';
    return `<div class="vnk vnk-title">${bg}${bgMode === 'theme' ? decor(ui.titleDecor || 'none', colors, accent) : ''}<div class="vnk-tdim" style="background:rgba(2,6,23,${dim})"></div>${patternLayer(ui)}${
      bgMode !== 'theme' ? decor(ui.titleDecor === 'scanlines' || ui.titleDecor === 'frame' ? ui.titleDecor : 'none', colors, accent) : ''
    }${particles(ui.titleFx || 'none')}${castHtml}
<div class="vnk-tblock${edit ? ' vnk-edit' : ''}" data-drag="title" style="${anchor(tx, ty)}">
${ctx.logoUrl ? `<img class="vnk-logo" src="${esc(ctx.logoUrl)}" alt="">` : ''}
${!minimal && ctx.author ? `<div class="vnk-author" style="color:${authorColor};font-family:${font(ui.titleFont)}">${esc(ctx.author)}</div>` : ''}
${ctx.logoUrl && ui.logoOnly ? '' : `<h1 class="vnk-h1" style="${titleTextStyle(ui)}">${esc(ctx.title)}</h1>`}
${!minimal && ctx.subtitle ? `<p class="vnk-sub" style="color:${subColor};font-family:${font(ui.titleFont)}">${esc(ctx.subtitle)}</p>` : ''}
</div>
<div class="vnk-tbtns ${col ? 'col' : 'row'}${edit ? ' vnk-edit btns' : ''}" data-drag="buttons" style="${anchor(bx, by)}justify-content:${align};">${btns}</div>
${foot}</div>`;
  }

  // ───────────────────────────── dialogue ─────────────────────────────
  const DECOR_PRESETS: Record<string, { radius: number }> = {
    classic: { radius: 16 },
  };
  void DECOR_PRESETS;

  function boxStyle(ui: any): string {
    const d = ui.textboxDecor || 'classic';
    const bg = ui.dialogueBoxColor || '#090d18';
    const border = ui.dialogueBorderColor || '#334155';
    const op = num(ui.dialogueOpacity, 0.92);
    const r = num(ui.dialogueRadius, 16) / 7.2; // px@720p → cqh
    const bw = num(ui.dialogueBorderWidth, 1) / 3.6;
    const img = ui.dialogueBgImageUrl ? `background-image:url('${esc(ui.dialogueBgImageUrl)}');background-size:cover;background-position:center;` : '';
    const base = `color:${ui.dialogueTextColor || '#e2e8f0'};font-family:${font(ui.dialogueFont)};`;
    if (ui.dialogueBgImageUrl && ui.dialogueBgImageMode === 'frame')
      return base + `background:url('${esc(ui.dialogueBgImageUrl)}') center/100% 100% no-repeat;border:0;border-radius:0;box-shadow:none;padding:4.5cqh 6cqh;`;
    const fill = hexA(bg, op);
    if (d === 'glass')
      return base + `background:linear-gradient(180deg,${hexA(bg, op * 0.75)},${hexA(bg, op)});backdrop-filter:blur(1.4cqh) saturate(1.3);border:${bw}cqh solid ${border};border-radius:${r}cqh;box-shadow:inset 0 .25cqh 0 rgba(255,255,255,.25),0 2cqh 5cqh rgba(0,0,0,.35);` + img;
    if (d === 'pastel')
      return base + `background:${fill};border:${Math.max(bw, 0.5)}cqh solid ${border};border-radius:${Math.max(r, 2.6)}cqh;box-shadow:inset 0 0 0 .6cqh ${hexA('#ffffff', 0.55)},0 1.2cqh 0 ${hexA(border, 0.55)},0 2cqh 4cqh rgba(0,0,0,.18);` + img;
    if (d === 'paper')
      return base + `background:repeating-linear-gradient(0deg,transparent 0 3.7cqh,${hexA(border, 0.18)} 3.7cqh 3.85cqh),${fill};border:${Math.max(bw, 0.35)}cqh solid ${border};border-radius:${r}cqh;box-shadow:inset 0 0 0 1cqh ${hexA('#ffffff', 0.2)},0 1.6cqh 3cqh rgba(60,30,10,.35);` + img;
    if (d === 'pixel')
      return base + `background:${fill};border-radius:0;font-family:${font(ui.dialogueFont || 'pixel')};box-shadow:0 -.7cqh 0 0 ${border},0 .7cqh 0 0 ${border},-.7cqh 0 0 0 ${border},.7cqh 0 0 0 ${border},inset 0 0 0 .5cqh ${hexA('#000000', 0.5)};margin:.7cqh;` + img;
    if (d === 'neon')
      return base + `background:${fill};border:${Math.max(bw, 0.3)}cqh solid ${border};border-radius:${r}cqh;box-shadow:0 0 1.6cqh ${hexA(border, 0.85)},inset 0 0 2.2cqh ${hexA(border, 0.35)};` + img;
    if (d === 'cinema')
      return base + `background:linear-gradient(180deg,${hexA(bg, 0)} 0%,${hexA(bg, op * 0.85)} 28%,${hexA(bg, op)} 100%);border:0;border-radius:0;padding-top:5cqh;` + img;
    if (d === 'storybook')
      return base + `background:${fill};border:${Math.max(bw, 0.45)}cqh double ${border};outline:.2cqh solid ${hexA(border, 0.6)};outline-offset:-1.3cqh;border-radius:${r}cqh;box-shadow:0 1.6cqh 4cqh rgba(0,0,0,.4);` + img;
    return base + `background:${fill};border:${bw}cqh solid ${border};border-radius:${r}cqh;box-shadow:0 2cqh 5cqh rgba(0,0,0,.35);backdrop-filter:blur(.8cqh);` + img;
  }

  function choiceStyle(ui: any): string {
    const presets: Record<string, { bg: string; text: string; border: string }> = {
      amber: { bg: 'rgba(245,158,11,0.16)', text: '#fef3c7', border: 'rgba(251,191,36,0.45)' },
      solid: { bg: '#0099db', text: '#ffffff', border: '#2ce8f5' },
      glass: { bg: 'rgba(255,255,255,0.1)', text: '#f8fafc', border: 'rgba(255,255,255,0.28)' },
      pixel: { bg: '#181425', text: '#fee761', border: '#feae34' },
      neon: { bg: 'rgba(44,232,245,0.14)', text: '#2ce8f5', border: '#2ce8f5' },
    };
    const p = presets[ui.choiceStylePreset || 'amber'] || presets.amber;
    const r = ui.choiceStylePreset === 'pixel' ? 0 : num(ui.choiceRadius, 12) / 7.2;
    const bc = ui.choiceBorderColor || p.border;
    return `background:${ui.choiceBgColor || p.bg};color:${ui.choiceTextColor || p.text};border-color:${bc};border-radius:${r}cqh;font-family:${font(ui.dialogueFont)};box-shadow:0 .8cqh 1.8cqh rgba(0,0,0,.25);`;
  }

  /** Characters standing on the stage. cast: [{html, pos:'left'|'center'|'right', speaking}] */
  function stage(ctx: any): string {
    const ui = ctx.ui || {};
    const cast = ctx.cast || [];
    if (!cast.length) return '';
    const h = num(ui.spriteSizePct, 70);
    const xs: Record<string, number> = { left: 22, center: 50, right: 78, farleft: 10, farright: 90 };
    return `<div class="vnk vnk-stage">${cast
      .map(
        (c: any, i: number) =>
          `<div class="vnk-ch${c.speaking ? ' talk' : ui.dimNonSpeakers !== false && cast.length > 1 ? ' dim' : ''}${c.fresh ? ' enter-' + (c.anim || 'fade') : c.hop ? ' hop' : ''}${c.zoom ? ' zoom' : ''}" style="left:${xs[c.pos] ?? 50}%;height:${h}%;z-index:${c.speaking ? 3 : 1 + i}"><div class="vnk-cha" style="height:100%;aspect-ratio:1/1">${c.html}</div></div>`,
      )
      .join('')}</div>`;
  }

  /**
   * ctx: { ui, speakerName?, speakerColor?, text, typing, choices?:[{label, idx}], next?:{label, target},
   *        ending?:{title, text, label, again, menu}, quick?:{history,auto,skip,save,load,settings},
   *        modes?:{auto, skip}, sideHtml? }
   */
  function dialogue(ctx: any): string {
    const ui = ctx.ui || {};
    if (ctx.ending) {
      const e = ctx.ending;
      const acc = ui.titleAccent || ui.nameplateColor || '#fbbf24';
      return `<div class="vnk vnk-end" style="font-family:${font(ui.titleFont || ui.dialogueFont)}"><small style="color:${acc}">${esc(e.label)}</small><h2 style="${titleTextStyle({ ...ui, titleSize: 8, titleAnim: 'none' })}">${esc(e.title)}</h2><p>${esc(e.text)}</p><div class="row"><button class="vnk-mb" data-act="restart" style="${menuButtonStyle(ui, { style: 'primary' }, 0)}">${esc(e.again)}</button>${
        e.endingsLabel ? `<button class="vnk-mb" data-act="qm-endings" style="${menuButtonStyle(ui, { style: 'secondary' }, 1)}">${esc(e.endingsLabel)}</button>` : ''
      }</div></div>`;
    }
    ensureHead(ui);
    const pos = ui.dialoguePosition || 'bottom';
    const np = ui.showSpeakerTag === false ? 'none' : ui.nameplateStyle || 'inline';
    const choices = ctx.choices || [];
    const layout = ui.choiceLayout || 'inline';
    const floating = layout === 'floating-center' || layout === 'floating-right';
    const cs = choiceStyle(ui);
    const btn = (c: any, i: number) =>
      `<button class="vnk-cb" data-act="choice" data-idx="${c.idx}" style="${cs}animation-delay:${(i * 0.07).toFixed(2)}s">${esc(c.label)}</button>`;
    const npColor = ui.nameplateColor || ctx.speakerColor || '#2ce8f5';
    let name = '';
    if (np !== 'none' && ctx.speakerName) {
      name =
        np === 'inline'
          ? `<div class="vnk-name inline" style="color:${ctx.speakerColor || npColor};font-family:${font(ui.dialogueFont)}">${esc(ctx.speakerName)}</div>`
          : ui.nameplateImageUrl
          ? `<div class="vnk-name ${np} pimg" style="background-image:url('${esc(ui.nameplateImageUrl)}');color:${ui.nameplateTextColor || '#fff'};font-family:${font(ui.dialogueFont)};padding:1cqh 4.5cqh">${esc(ctx.speakerName)}</div>`
          : `<div class="vnk-name ${np}" style="background:${npColor};color:${ui.nameplateTextColor || '#fff'};font-family:${font(ui.dialogueFont)};${np === 'tab' && ui.textboxDecor === 'pixel' ? 'border-radius:0;' : ''}">${esc(ctx.speakerName)}</div>`;
    }
    const size = num(ui.dialogueTextSize, 3.1);
    const inp = ctx.input;
    const caret = ui.advanceIndicator !== false && !choices.length && !inp ? `<span class="vnk-caret">▼</span>` : '';
    const inputRow = inp
      ? `<div class="vnk-inrow" data-act="noop"><input class="vnk-in" data-vnk-input="1" type="text" autocomplete="off" spellcheck="false" maxlength="${Number(inp.maxLength) || 24}" placeholder="${esc(inp.placeholder || '')}" value="${esc(inp.value || '')}" style="${cs}"><button class="vnk-cb" data-act="input-ok" style="${cs}">${esc(inp.ok || 'OK')}</button></div>`
      : '';
    const q = ctx.quick;
    const modes = ctx.modes || {};
    const quick =
      q && ui.showQuickMenu !== false
        ? `<div class="vnk-qm" style="color:${ui.dialogueTextColor || '#e2e8f0'}">${[
            ['qm-history', q.history, false],
            ['qm-auto', q.auto, modes.auto],
            ['qm-skip', q.skip, modes.skip],
            ['qm-save', q.save, false],
            ['qm-load', q.load, false],
            ['qm-settings', q.settings, false],
          ]
            .filter((x) => x[1])
            .map((x) => `<span data-act="${x[0]}" class="${x[2] ? 'on' : ''}">${esc(x[1])}</span>`)
            .join('')}</div>`
        : '';
    const width = num(ui.textboxWidthPct, 100);
    const nextBtn =
      ctx.next && !choices.length && !inp && ctx.next.show
        ? `<button class="vnk-next" data-act="next" data-target="${esc(ctx.next.target || '')}" style="background:${npColor};color:#fff">${esc(ctx.next.label)}</button>`
        : '';
    const sideHtml = ctx.sideHtml ? `<div style="float:left;width:16cqh;height:16cqh;margin:0 2.4cqh .6cqh 0">${ctx.sideHtml}</div>` : '';
    const modeTag = modes.skip ? `<div class="vnk-mode skip">${esc(q?.skip || 'SKIP')} <i>▷</i><i>▷</i><i>▷</i></div>` : modes.auto ? `<div class="vnk-mode">${esc(q?.auto || 'AUTO')} ▸</div>` : '';
    return `<div class="vnk vnk-dlg pos-${pos}${ctx.typing ? '' : ' done'}" data-act="advance">${modeTag}${
      floating && choices.length ? `<div class="vnk-float ${layout === 'floating-right' ? 'right' : 'center'}">${choices.map(btn).join('')}</div>` : ''
    }<div class="vnk-boxwrap" style="width:${width}%"><div class="vnk-box" style="${boxStyle(ui)}${sideHtml ? 'display:flow-root;' : ''}min-height:${num(ui.textboxMinHeight, 20)}cqh;${np !== 'inline' && np !== 'none' && ctx.speakerName ? 'margin-top:4cqh;' : ''}${quick ? 'padding-bottom:4.4cqh;' : ''}">${name}${sideHtml}<div class="vnk-text" style="font-size:${size}cqh">${richText(ctx.text)}${caret}</div>${
      !floating && choices.length ? `<div class="vnk-choices ${layout === 'grid-2' ? 'grid-2' : layout === 'stack' ? 'stack' : 'inline'}" style="justify-content:${ui.choiceAlign === 'center' ? 'center' : ui.choiceAlign === 'right' ? 'flex-end' : 'flex-start'}">${choices.map(btn).join('')}</div>` : ''
    }${inputRow}${nextBtn}${quick}</div></div></div>`;
  }

  // ───────────────────────────── overlays ─────────────────────────────
  /** entries: [{name, color, text, choice?}] */
  function backlog(ctx: any): string {
    ensureHead(ctx.ui);
    const rows = (ctx.entries || [])
      .map(
        (e: any) =>
          `<div class="vnk-log${e.choice ? ' choice' : ''}"><b style="color:${esc(e.color || '#2ce8f5')}">${esc(e.name || '')}</b><div>${esc(e.text)}</div></div>`,
      )
      .join('');
    return `<div class="vnk vnk-ov" data-act="close-ov"><div class="vnk-panel" data-stop="1"><div class="vnk-ph"><span>${esc(ctx.title)}</span><button data-act="close-ov">✕</button></div><div class="vnk-pb" data-scroll-end="1">${rows || `<div style="opacity:.6">—</div>`}</div></div></div>`;
  }

  /** slots: [{n, label?, info?, date?, bg?}] mode: 'save'|'load' */
  // ── text tags: {w} {w=1.5} {nw} {speed=2}…{/speed} {color=#f00}…{/color} {b} {i} {shake} {size=1.4} ──
  const TAG_RE = /\{(\/?)(w|nw|speed|color|b|i|shake|size)(?:=([^{}\n]{0,24}))?\}/g;
  function hasTags(t: string): boolean {
    TAG_RE.lastIndex = 0;
    return TAG_RE.test(String(t || ''));
  }
  /** Text without tags (history, save previews, search). */
  function stripTags(t: string): string {
    return String(t || '').replace(TAG_RE, '');
  }
  function richText(text: string): string {
    const t = String(text ?? '');
    if (!hasTags(t)) return `<span class="vnk-tw">${esc(t)}</span>`;
    let out = '';
    let pause = 0;
    let nw = false;
    const speed: number[] = [];
    const open: string[] = [];
    let last = 0;
    const emit = (chunk: string) => {
      for (const ch of Array.from(chunk)) {
        const sp = speed.length ? speed[speed.length - 1] : 1;
        out += `<span class="c"${pause ? ` data-p="${Math.round(pause)}"` : ''}${sp !== 1 ? ` data-s="${sp}"` : ''}>${ch === '\n' ? '<br>' : esc(ch)}</span>`;
        pause = 0;
      }
    };
    TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TAG_RE.exec(t))) {
      emit(t.slice(last, m.index));
      last = m.index + m[0].length;
      const close = m[1] === '/';
      const tag = m[2];
      const val = (m[3] || '').trim();
      if (tag === 'w') pause += (Number(val) > 0 ? Number(val) : 0.5) * 1000;
      else if (tag === 'nw') nw = true;
      else if (tag === 'speed') {
        if (close) speed.pop();
        else speed.push(Math.max(0.1, Math.min(10, Number(val) || 1)));
      } else if (close) {
        const k = open.lastIndexOf(tag);
        if (k >= 0) {
          out += '</span>'.repeat(open.length - k);
          const reopen = open.slice(k + 1);
          open.length = k;
          void reopen;
        }
      } else {
        const st =
          tag === 'color' ? `color:${esc(val || '#ff4d6d')}` : tag === 'b' ? 'font-weight:800' : tag === 'i' ? 'font-style:italic' : tag === 'size' ? `font-size:${Math.max(0.4, Math.min(3, Number(val) || 1.3))}em` : '';
        out += `<span class="${tag === 'shake' ? 'vnk-shk' : 'vnk-tg'}" style="${st}">`;
        open.push(tag);
      }
    }
    emit(t.slice(last));
    out += '</span>'.repeat(open.length);
    if (pause) out += `<span class="c" data-p="${Math.round(pause)}"></span>`;
    return `<span class="vnk-tw rich"${nw ? ' data-nw="1"' : ''}>${out}</span>`;
  }

  // ── stage effects: fade, darken, shake, flash, glitch, noise, invert, silence, fake crash ──
  let fxBlock = false;
  const NOISE = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>")}")`;
  /**
   * Applies a step's stage effect to the game root (call once when a step starts). Line-long effects
   * (darken, invert, noise) stay until the next call. opts: { title, crashText, crashBtn, onDone }.
   */
  function applyFx(root: any, effect: string, opts: any = {}) {
    if (!root || !root.classList) return;
    root.classList.remove('vnk-fx-shake', 'vnk-fx-glitch', 'vnk-fx-invert');
    root.querySelectorAll(':scope > .vnk-fxov').forEach((n: any) => n.remove());
    if (!effect || effect === 'none' || effect === 'silence') return;
    if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
    const ov = (cls: string, html = '') => {
      const d = document.createElement('div');
      d.className = 'vnk-fxov ' + cls;
      d.innerHTML = html;
      root.appendChild(d);
      return d;
    };
    const once = (cls: string, ms: number) => {
      void root.offsetWidth;
      root.classList.add(cls);
      setTimeout(() => root.classList.remove(cls), ms);
    };
    if (effect === 'shake') once('vnk-fx-shake', 650);
    else if (effect === 'glitch') {
      once('vnk-fx-glitch', 900);
      const o = ov('fx-scan');
      setTimeout(() => o.remove(), 900);
    } else if (effect === 'fade') {
      const o = ov('fx-fade');
      setTimeout(() => o.remove(), 1000);
    } else if (effect === 'flash') {
      const o = ov('fx-flash');
      setTimeout(() => o.remove(), 700);
    } else if (effect === 'darken') ov('fx-dark');
    else if (effect === 'invert') root.classList.add('vnk-fx-invert');
    else if (effect === 'noise') {
      const o = ov('fx-noise');
      o.style.backgroundImage = NOISE;
    } else if (effect === 'crash') {
      fxBlock = true;
      const o = ov(
        'fx-crash',
        `<div class="win"><div class="bar">${esc(opts.title || 'Game')}</div><div class="body"><b>!</b><span>${esc(opts.crashText || 'The program is not responding.')}</span></div><div class="btns"><button>${esc(opts.crashBtn || 'Close the program')}</button></div></div>`,
      );
      const stop = (e: any) => e.stopPropagation();
      o.addEventListener('click', stop);
      o.addEventListener('mousedown', stop);
      o.querySelector('button')!.addEventListener('click', () => {
        o.classList.add('black');
        o.innerHTML = '';
        setTimeout(() => {
          o.remove();
          fxBlock = false;
          if (opts.onDone) opts.onDone();
        }, 1400);
      });
    }
  }
  const fxBlocking = () => fxBlock;

  function slots(ctx: any): string {
    ensureHead(ctx.ui);
    const cards = (ctx.slots || [])
      .map((s: any) => {
        const empty = !s.label;
        const thumbCast = (s.castHtml || []).filter(Boolean).map((h: string, i: number, a: string[]) => `<div class="vnk-cha" style="left:${a.length === 1 ? 50 : 20 + (60 * i) / Math.max(1, a.length - 1)}%">${h}</div>`).join('');
        return `<button class="vnk-slot${empty ? ' empty' : ''}" data-act="slot-${ctx.mode}" data-slot="${s.n}"><div class="sh" style="${s.bg ? esc(s.bg) : ''}">${thumbCast ? `<div class="th">${thumbCast}</div>` : ''}<span>${esc(ctx.slotLabel)} ${s.n}</span></div><div class="si">${empty ? esc(ctx.emptyLabel) : `<b>${esc(s.label)}</b><br>${esc(s.info || '')}<br><span style="opacity:.7">${esc(s.date || '')}</span>`}</div></button>`;
      })
      .join('');
    return `<div class="vnk vnk-ov" data-act="close-ov"><div class="vnk-panel" data-stop="1"><div class="vnk-ph"><span>${esc(ctx.title)}</span><button data-act="close-ov">✕</button></div><div class="vnk-pb"><div class="vnk-slots">${cards}</div>${
      ctx.pages > 1
        ? `<div class="vnk-pages">${Array.from({ length: ctx.pages }, (_, i) => `<button data-act="slot-page" data-page="${i}" class="${i === (ctx.page || 0) ? 'on' : ''}">${i + 1}</button>`).join('')}</div>`
        : ''
    }</div></div></div>`;
  }

  /** endings: [{title, reached}] */
  function endings(ctx: any): string {
    const list = (ctx.endings || [])
      .map((e: any) => `<div class="${e.reached ? '' : 'locked'}">${e.reached ? '★ ' + esc(e.title) : '🔒 ???'}</div>`)
      .join('');
    return `<div class="vnk vnk-ov" data-act="close-ov"><div class="vnk-panel" data-stop="1"><div class="vnk-ph"><span>${esc(ctx.title)}</span><button data-act="close-ov">✕</button></div><div class="vnk-pb"><div class="vnk-endl">${list}</div></div></div></div>`;
  }

  /** Turns a portrait (img or bare avatar svg) into a full-height cut-out sprite that keeps its aspect ratio. */
  function sprite(html: string): string {
    if (!html) return '';
    if (/^<img/.test(html)) return html.replace(/style="[^"]*"/, 'style="height:100%;width:auto;max-width:none;display:block" draggable="false"');
    return '<div style="height:100%;aspect-ratio:1/1">' + html.replace('width:256px;height:256px', 'width:100%;height:100%').replace(' width="256" height="256"', ' width="100%" height="100%"') + '</div>';
  }
  /** Character standing inside a scene (scene editor / backdrop). Height is relative to the stage. */
  function placed(sc: any, portraitHtml: string, dimmed?: boolean): string {
    const h = (PLACED_H * (Number(sc.scale) || 1)).toFixed(2);
    const f = 'drop-shadow(0 6px 10px rgba(0,0,0,.35))' + (dimmed ? ' brightness(.6) saturate(.75)' : '');
    return `<div class="vnk-placed" style="position:absolute;left:${num(sc.xPct, 50)}%;top:${num(sc.yPct, 60)}%;height:${h}%;transform:translate(-50%,-50%);z-index:2;pointer-events:none;filter:${f};transition:filter .3s ease">${sprite(portraitHtml)}</div>`;
  }
  /** Expression + dimming of a placed character while a line is being spoken. */
  function placedState(sc: any, speaker: any): { expr: any; dim: boolean } {
    if (!speaker || !speaker.characterId) return { expr: sc.expression, dim: false };
    if (speaker.characterId === sc.characterId) return { expr: speaker.expression || sc.expression, dim: false };
    return { expr: sc.expression, dim: !!speaker.dim };
  }

  /**
   * Typewriter for a rendered dialogue root. Only touches the text node, so entry animations never replay.
   * cps <= 0 → instant. Returns { finish, cancel, done }.
   */
  function typewrite(root: any, cps: number, onChar?: (i: number) => void, onDone?: () => void) {
    const dlg = root && (root.classList && root.classList.contains('vnk-dlg') ? root : root.querySelector('.vnk-dlg'));
    const span = dlg && dlg.querySelector('.vnk-tw');
    const ctl = { done: true, finish() {}, cancel() {} };
    if (!dlg || !span) return ctl;
    if (span.classList.contains('rich')) return typeRich(dlg, span, cps, onChar, onDone);
    const full = span.getAttribute('data-full') ?? span.textContent ?? '';
    span.setAttribute('data-full', full);
    let i = 0;
    let timer: any = 0;
    const end = () => {
      if (timer) clearInterval(timer);
      timer = 0;
      span.textContent = full;
      dlg.classList.add('done');
      if (!ctl.done) {
        ctl.done = true;
        if (onDone) onDone();
      }
    };
    ctl.finish = end;
    ctl.cancel = () => {
      if (timer) clearInterval(timer);
      timer = 0;
    };
    if (!(cps > 0) || !full) {
      ctl.done = false;
      end();
      return ctl;
    }
    ctl.done = false;
    dlg.classList.remove('done');
    span.textContent = '';
    const step = Math.max(1, Math.round(cps / 60));
    timer = setInterval(() => {
      i = Math.min(full.length, i + step);
      span.textContent = full.slice(0, i);
      if (onChar) onChar(i);
      if (i >= full.length) end();
    }, Math.max(10, Math.round(1000 / cps) * step));
    return ctl;
  }

  function typeRich(dlg: any, span: any, cps: number, onChar?: (i: number) => void, onDone?: () => void) {
    const cs: any[] = Array.from(span.querySelectorAll('.c'));
    // {nw} only when the line was actually typed (not when it re-appears after a menu or in skip mode)
    const nw = span.getAttribute('data-nw') === '1' && cps > 0;
    const ctl: any = { done: false, finish() {}, cancel() {} };
    let timer: any = 0;
    let i = 0;
    const end = () => {
      clearTimeout(timer);
      timer = 0;
      cs.forEach((c) => c.classList.add('on'));
      dlg.classList.add('done');
      if (!ctl.done) {
        ctl.done = true;
        if (onDone) onDone();
        if (nw) setTimeout(() => dlg.isConnected && dlg.click(), 350);
      }
    };
    ctl.finish = end;
    ctl.cancel = () => {
      clearTimeout(timer);
      timer = 0;
    };
    if (!(cps > 0) || !cs.length) {
      end();
      return ctl;
    }
    dlg.classList.remove('done');
    const tick = () => {
      if (i >= cs.length) return end();
      const c = cs[i++];
      c.classList.add('on');
      if (onChar) onChar(i);
      const next = cs[i];
      const sp = next ? Number(next.getAttribute('data-s') || 1) : 1;
      const p = next ? Number(next.getAttribute('data-p') || 0) : 0;
      timer = setTimeout(tick, Math.max(8, 1000 / (cps * sp)) + p);
    };
    const p0 = Number(cs[0].getAttribute('data-p') || 0);
    timer = setTimeout(tick, p0);
    return ctl;
  }

  /** Who stands on stage after entering `node`. cast: [{id, pos, expr}] */
  /** Cast key of a layered sprite: "L:<poseId>|<faceId>"; parts not set on the node are kept from the previous key. */
  // ── word-choice mini-game ("write a poem"): pick words, each word adds points to variables ──
  function mgShuffle(n: number): number[] {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }
  /** Fresh mini-game state for a 'minigame' step. */
  function mgStart(node: any): any {
    const g = node.wordGame || {};
    const words = g.words || [];
    const st: any = { round: 0, deck: mgShuffle(words.length), show: [], hop: '', started: !String(node.text || '').trim() };
    return mgDeal(node, st);
  }
  function mgDeal(node: any, st: any): any {
    const g = node.wordGame || {};
    const words = g.words || [];
    const per = Math.max(1, Math.min(Number(g.perRound) || 10, words.length || 1));
    let deck = (st.deck || []).slice();
    if (deck.length < per) deck = deck.concat(mgShuffle(words.length).filter((i) => deck.indexOf(i) < 0));
    return { ...st, show: deck.slice(0, per), deck: deck.slice(per) };
  }
  /** Player picked word #idx: returns the variable changes, who liked it most, and the next state (done = mini-game over). */
  function mgPick(node: any, st: any, idx: number): any {
    const g = node.wordGame || {};
    const w = (g.words || [])[idx];
    const effects: any[] = [];
    let best = '';
    let bestV = 0;
    if (w) {
      Object.keys(w.scores || {}).forEach((varId) => {
        const v = Number(w.scores[varId]) || 0;
        if (v) effects.push({ varId, add: v });
        if (v > bestV) {
          bestV = v;
          best = varId;
        }
      });
    }
    const round = (st.round || 0) + 1;
    const done = round >= Math.max(1, Number(g.rounds) || 1);
    const next = done ? { ...st, round, hop: best } : mgDeal(node, { ...st, round, hop: best });
    return { effects, best, done, state: next };
  }
  /** portraits: varId -> sprite html of the reacting character. */
  function mgHtml(node: any, st: any, portraits: Record<string, string>, labels: any): string {
    const g = node.wordGame || {};
    const words = g.words || [];
    const rounds = Math.max(1, Number(g.rounds) || 1);
    const reactors = (g.reactors || []).filter((r: any) => portraits[r.varId]);
    const fontKey = g.font || 'hand';
    return `<div class="vnk vnk-mg"><div class="vnk-mg-book" style="font-family:${font(fontKey)}"><div class="vnk-mg-left">${
      reactors.length
        ? `<div class="vnk-mg-react">${reactors
            .map((r: any) => `<div class="vnk-mg-r${st.hop === r.varId ? ' hop' : ''}"><div class="vnk-cha">${portraits[r.varId]}</div></div>`)
            .join('')}</div>`
        : ''
    }</div><div class="vnk-mg-page"><div class="vnk-mg-count">${Math.min(rounds, (st.round || 0) + 1)}/${rounds}</div><div class="vnk-mg-words">${(st.show || [])
      .map((i: number) => (words[i] ? `<button class="vnk-mg-w" data-act="mg-word" data-idx="${i}">${esc(words[i].text)}</button>` : ''))
      .join('')}</div></div></div>${
      !st.started
        ? `<div class="vnk-mg-intro"><div>${esc(labels && labels.intro ? labels.intro : node.text || '')}<br><button data-act="mg-start">${esc((labels && labels.ok) || 'OK')}</button></div></div>`
        : ''
    }</div>`;
  }

  /** Content warning before the main menu. */
  function warning(ui: any, text: string, agree: string): string {
    const acc = ui.titleAccent || ui.nameplateColor || '#f472b6';
    return `<div class="vnk vnk-warn" style="font-family:${font(ui.dialogueFont)}"><div>${esc(text)}<br><button data-act="cw-ok" style="background:${acc};color:#0b0f17">${esc(agree || 'OK')}</button></div></div>`;
  }
  /** Chapter card ("Day 2"): big text on a dark screen; a click goes on. */
  function splash(ui: any, text: string): string {
    const nw = /\{nw\}/.test(String(text || ''));
    if (nw && typeof document !== 'undefined') {
      // {nw} on a chapter card: go on by itself after a moment (once, even if the card is re-rendered)
      setTimeout(() => {
        const el = document.querySelector('.vnk-splash[data-nw]') as any;
        if (el && !el.dataset.nwDone) {
          el.dataset.nwDone = '1';
          el.click();
        }
      }, 1800);
    }
    return `<div class="vnk vnk-splash" data-act="advance"${nw ? ' data-nw="1"' : ''} style="font-family:${font(ui.titleFont || ui.dialogueFont)}"><div>${esc(stripTags(text))}</div></div>`;
  }

  function layerKey(node: any, prevExpr?: string): string {
    const m = /^L:([^|]*)\|(.*)$/.exec(prevExpr || '');
    if (!node || (!node.pose && !node.face)) return m ? String(prevExpr) : '';
    return 'L:' + (node.pose || (m ? m[1] : '')) + '|' + (node.face || (m ? m[2] : ''));
  }
  /** Pose image with the face image on top (both fill the same box, so same-size PNGs line up). */
  function layeredSprite(poses: any[], faces: any[], expr?: string): string {
    if (!poses || !poses.length) return '';
    const m = /^L:([^|]*)\|(.*)$/.exec(expr || '');
    const p = (m && poses.find((x) => x.id === m[1])) || poses[0];
    const f = faces && faces.length ? (m && faces.find((x) => x.id === m[2])) || faces[0] : null;
    const img = (u: string) => `<img src="${esc(u)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain">`;
    return `<div class="vnk-layers" style="position:relative;width:100%;height:100%">${img(p.dataUrl)}${f ? img(f.dataUrl) : ''}</div>`;
  }

  /** hidden: characters that never appear on stage (the first-person player). */
  function updateCast(castIn: any[], node: any, ui: any, hidden?: string[]): any[] {
    if (!node) return castIn;
    // one-shot flags (entrance / hop / close-up) only live for the line that set them
    let cast = (castIn || []).map((c) => ({ ...c, fresh: false, hop: false, zoom: false }));
    const lv = node.leave || [];
    if (lv.length) cast = lv.indexOf('*') >= 0 ? [] : cast.filter((c) => lv.indexOf(c.id) < 0);
    const castMode = ui && ui.stageMode === 'cast';
    if (node.type === 'scene_change' || node.type === 'ending') return [];
    if (node.type === 'branch' || node.type === 'variable' || node.type === 'minigame') return cast;
    if (!node.characterId || (hidden && hidden.indexOf(node.characterId) >= 0)) return castMode || (hidden && hidden.indexOf(node.characterId) >= 0) ? cast : [];
    const prev = cast.find((c) => c.id === node.characterId);
    let list = castMode ? cast.filter((c) => c.id !== node.characterId) : [];
    const pl = ui && ui.portraitPlacement;
    let pos = pl === 'left' || pl === 'right' ? pl : node.speakerPosition || (prev && prev.pos);
    if (!pos) {
      const used = list.map((c) => c.pos);
      pos = castMode ? ['center', 'left', 'right', 'farleft', 'farright'].find((p) => used.indexOf(p) < 0) || 'center' : 'center';
    }
    list = list.filter((c) => c.pos !== pos);
    const lk = layerKey(node, prev && prev.expr);
    const anim = node.enterAnim || '';
    list.push({ id: node.characterId, pos, expr: lk || node.expression || (prev && prev.expr), fresh: !prev, anim: anim === 'hop' ? 'hop' : anim, hop: !!prev && anim === 'hop', zoom: !!node.closeUp });
    return list.slice(-5);
  }

  return { css, title, stage, dialogue, backlog, slots, endings, typewrite, updateCast, layerKey, layeredSprite, mgStart, mgPick, mgHtml, warning, splash, ensureHead, stripTags, hasTags, richText, applyFx, fxBlocking, sprite, placed, placedState, PLACED_H, fonts: FONTS };
}

export type VnKit = ReturnType<typeof createVnKit>;
export const vnKit: VnKit = createVnKit();
