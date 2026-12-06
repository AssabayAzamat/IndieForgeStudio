// Open-licence (SIL OFL) web fonts for the font styles that are missing on some systems (Android, Linux):
// rounded, hand, impact, elegant, pixel. Latin + Cyrillic only; CJK text falls back to the system font.
// Exported games embed only the styles the project uses (webFontCss(usedFontKeys(ui))); the editor loads all of them.
import nunito_latin from '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2?inline';
import nunito_cyrillic from '@fontsource-variable/nunito/files/nunito-cyrillic-wght-normal.woff2?inline';
import caveat_latin from '@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2?inline';
import caveat_cyrillic from '@fontsource-variable/caveat/files/caveat-cyrillic-wght-normal.woff2?inline';
import oswald_latin from '@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2?inline';
import oswald_cyrillic from '@fontsource-variable/oswald/files/oswald-cyrillic-wght-normal.woff2?inline';
import eb_garamond_latin from '@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?inline';
import eb_garamond_cyrillic from '@fontsource-variable/eb-garamond/files/eb-garamond-cyrillic-wght-normal.woff2?inline';
import pixelify_sans_latin_400 from '@fontsource/pixelify-sans/files/pixelify-sans-latin-400-normal.woff2?inline';
import pixelify_sans_latin_700 from '@fontsource/pixelify-sans/files/pixelify-sans-latin-700-normal.woff2?inline';
import pixelify_sans_cyrillic_400 from '@fontsource/pixelify-sans/files/pixelify-sans-cyrillic-400-normal.woff2?inline';
import pixelify_sans_cyrillic_700 from '@fontsource/pixelify-sans/files/pixelify-sans-cyrillic-700-normal.woff2?inline';

type Face = { url: string; weight: string; range: string };
export const WEB_FONTS: Record<string, { family: string; faces: Face[] }> = {
  rounded: { family: 'IF Nunito', faces: [
    { url: nunito_latin, weight: '200 1000', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { url: nunito_cyrillic, weight: '200 1000', range: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
  ] },
  hand: { family: 'IF Caveat', faces: [
    { url: caveat_latin, weight: '400 700', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { url: caveat_cyrillic, weight: '400 700', range: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
  ] },
  impact: { family: 'IF Oswald', faces: [
    { url: oswald_latin, weight: '200 700', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { url: oswald_cyrillic, weight: '200 700', range: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
  ] },
  elegant: { family: 'IF EB Garamond', faces: [
    { url: eb_garamond_latin, weight: '400 800', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { url: eb_garamond_cyrillic, weight: '400 800', range: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
  ] },
  pixel: { family: 'IF Pixelify Sans', faces: [
    { url: pixelify_sans_latin_400, weight: '400', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { url: pixelify_sans_latin_700, weight: '700', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { url: pixelify_sans_cyrillic_400, weight: '400', range: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
    { url: pixelify_sans_cyrillic_700, weight: '700', range: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' },
  ] },
};

/** @font-face rules for the given vnKit font keys (unknown keys are ignored). */
export function webFontCss(keys: Iterable<string>): string {
  let css = '';
  for (const k of new Set(keys)) {
    const f = WEB_FONTS[k];
    if (!f) continue;
    for (const face of f.faces) {
      css += `@font-face{font-family:'${f.family}';src:url(${face.url}) format('woff2');font-weight:${face.weight};font-style:normal;font-display:swap;unicode-range:${face.range}}`;
    }
  }
  return css;
}

/** Font keys a project's UI settings refer to (title, menu buttons, dialogue …). */
export function usedFontKeys(ui: Record<string, unknown> | undefined): string[] {
  if (!ui) return [];
  return Object.entries(ui)
    .filter(([k, v]) => /font/i.test(k) && typeof v === 'string' && v in WEB_FONTS)
    .map(([, v]) => v as string);
}
