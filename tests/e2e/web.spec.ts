import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// Web / PWA release (itch.io, website, home screen): manifest + icons, offline start via the service worker,
// image compression, and the phone back button opening the pause menu instead of leaving the game.

const ORIGIN = 'http://localhost:5174';
const BASE = ORIGIN + '/__web/';

interface WebBuildOut {
  files: { path: string; type: string; base64: string }[];
  images: { converted: number; before: number; after: number };
}

async function buildWeb(page: Page, template: string, opts: Record<string, unknown> = {}): Promise<WebBuildOut> {
  await page.goto('/tests/harness/index.html');
  await page.waitForFunction(() => (window as any).__harnessReady === true);
  return page.evaluate(([t, o]) => (window as any).__buildWebGame(t, o), [template, opts] as const);
}

/** Serves the build under /__web/ for the whole context (service worker requests included). */
async function serve(context: BrowserContext, build: WebBuildOut) {
  const files = new Map(build.files.map((f) => [f.path, f]));
  await context.route(BASE + '**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname.slice('/__web/'.length));
    if (p === '') p = 'index.html';
    const f = files.get(p);
    if (!f) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, contentType: f.type, body: Buffer.from(f.base64, 'base64') });
  });
}

async function skipRotate(page: Page) {
  const skip = page.locator('[data-act=rotate-dismiss]');
  if (await skip.isVisible()) await skip.tap();
}

test('web build: manifest, icons, publish notes; index.html at the zip root', async ({ page, context }) => {
  const build = await buildWeb(page, 'story', { compress: false });
  const paths = build.files.map((f) => f.path).sort();
  expect(paths).toEqual(['HOW-TO-PUBLISH.txt', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'index.html', 'manifest.webmanifest', 'sw.js']);
  await serve(context, build);
  await page.goto(BASE);
  await page.waitForSelector('#stage');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  expect(href).toBe('manifest.webmanifest');
  const manifest = JSON.parse(Buffer.from(build.files.find((f) => f.path === href)!.base64, 'base64').toString('utf8'));
  const cspErrors: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) cspErrors.push(m.text()); });
  await page.reload();
  await page.waitForSelector('#stage');
  await page.waitForTimeout(1000);
  expect(cspErrors, 'manifest / icons / service worker allowed by the page policy').toEqual([]);
  expect(manifest.display).toBe('fullscreen');
  expect(manifest.orientation).toBe('landscape');
  // Icons: real PNGs of the declared size (read from the PNG header, IHDR width/height).
  for (const icon of manifest.icons) {
    const png = Buffer.from(build.files.find((f) => f.path === icon.src)!.base64, 'base64');
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20)).toBe(icon.sizes);
  }
});

test('web build: starts without internet after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'service worker routing in Playwright is Chromium-only');
  const build = await buildWeb(page, 'story', { compress: false });
  await serve(context, build);
  await page.goto(BASE);
  await page.waitForSelector('#stage');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0);
  await context.unrouteAll({ behavior: 'ignoreErrors' });
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#stage');
  await skipRotate(page);
  await page.locator('[data-act=new_game], [data-act=start]').first().click();
  await expect(page.locator('[data-act=advance]').first()).toBeVisible();
  await context.setOffline(false);
});

test('web build: big painted backgrounds are re-encoded to WebP, the game still shows them', async ({ page, context }) => {
  const build = await buildWeb(page, 'story', { compress: true, bigPhoto: true });
  // The editor compresses in Chromium. Safari on macOS has no WebP encoder: there the images must stay as they were.
  const canEncode = await page.evaluate(() => document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'));
  const html = Buffer.from(build.files.find((f) => f.path === 'index.html')!.base64, 'base64').toString('utf8');
  if (canEncode) {
    expect(build.images.converted).toBeGreaterThan(0);
    expect(build.images.after).toBeLessThan(build.images.before * 0.6);
    expect(html).toContain('data:image/webp;base64,');
    expect(html).not.toMatch(/data:image\/png;base64,[A-Za-z0-9+/]{200000}/);
  } else {
    expect(build.images.converted).toBe(0);
    expect(build.images.after).toBe(build.images.before);
  }
  await serve(context, build);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.waitForSelector('#stage');
  await skipRotate(page);
  await page.locator('[data-act=new_game], [data-act=start]').first().click();
  await page.waitForTimeout(800);
  const shown = await page.evaluate((webp) => document.querySelector('#stage')!.innerHTML.includes(webp ? 'data:image/webp' : 'data:image/png'), canEncode);
  expect(shown, 'scene background is shown').toBe(true);
  expect(errors).toEqual([]);
});

test('web build: back button opens the pause menu instead of leaving', async ({ page, context }) => {
  const build = await buildWeb(page, 'story', { compress: false });
  await serve(context, build);
  await page.goto(BASE);
  await page.waitForSelector('#stage');
  await skipRotate(page);
  await page.locator('[data-act=new_game], [data-act=start]').first().click();
  await page.waitForTimeout(600);
  await page.locator('#stage').click({ position: { x: 30, y: 30 } }); // any touch arms the back trap
  await page.waitForTimeout(300);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => (0, eval)('state').paused)).toBe(true);
  expect(page.url()).toBe(BASE);
  await page.goBack(); // closes the pause menu, still in the game
  await expect.poll(() => page.evaluate(() => (0, eval)('state').paused)).toBe(false);
  expect(page.url()).toBe(BASE);
});
