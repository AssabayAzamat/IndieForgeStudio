import { expect, test } from '@playwright/test';

// Font styles missing on Android / Linux ship inside the game: the browser must load them, and only when used.
test('embedded fonts load on every engine, only when the project uses them', async ({ page }) => {
  await page.goto('/tests/harness/index.html');
  await page.waitForFunction(() => (window as any).__harnessReady === true);
  const withFonts: string = await page.evaluate(() => (window as any).__buildGame('story', 'ru', { titleFont: 'hand', dialogueFont: 'pixel' }));
  const plain: string = await page.evaluate(() => (window as any).__buildGame('story', 'en', { titleFont: 'sans', dialogueFont: 'sans' }));
  expect(plain).not.toContain("font-family:'IF Caveat'");
  expect(withFonts).toContain("font-family:'IF Caveat'");
  expect(withFonts).toContain("font-family:'IF Pixelify Sans'");
  expect(withFonts).not.toContain("font-family:'IF Oswald'");

  const url = 'http://localhost:5174/__game/fonts.html';
  await page.route(url, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: withFonts }));
  await page.goto(url);
  const loaded = await page.evaluate(async () => {
    await Promise.all([document.fonts.load("20px 'IF Caveat'", 'Привет'), document.fonts.load("20px 'IF Pixelify Sans'", 'Hello')]);
    return { caveat: document.fonts.check("20px 'IF Caveat'", 'Привет'), pixel: document.fonts.check("20px 'IF Pixelify Sans'", 'Hello') };
  });
  expect(loaded).toEqual({ caveat: true, pixel: true });
});
