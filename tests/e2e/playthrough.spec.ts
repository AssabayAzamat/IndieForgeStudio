import { expect, test } from '@playwright/test';
import { GAME_URL, NEW_GAME, buildGame, openGame, playToEnd, startNewGame } from './helpers';

// Builds each template into a standalone game and plays it to an ending with real clicks/taps.
// Runs on every project in playwright.config.ts: desktop Chromium/WebKit, iPhone, iPad, Android.

for (const template of ['story', 'quest']) {
  test(`template "${template}" plays to an ending`, async ({ page, hasTouch }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    const html = await buildGame(page, template, 'en');
    expect(html.length).toBeGreaterThan(10_000);
    await openGame(page, html);
    await info.attach('title', { body: await page.screenshot(), contentType: 'image/png' });

    const steps = await playToEnd(page, !!hasTouch);
    await info.attach('ending', { body: await page.screenshot(), contentType: 'image/png' });

    expect(steps.at(-1), 'reached an ending; steps: ' + steps.join(' → ')).toBe('end');
    expect(errors).toEqual([]);
  });
}

test('save survives a reload', async ({ page }) => {
  const html = await buildGame(page, 'story', 'en');
  await openGame(page, html);
  await startNewGame(page);
  await page.locator('[data-act=advance]').first().click();
  await page.waitForTimeout(500);
  await page.keyboard.press('F5'); // quick save
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => (0, eval)('state').nodeId);
  await page.reload();
  await page.waitForSelector('#stage');
  await page.waitForTimeout(800);
  const continueBtn = page.locator('[data-act=continue], [data-act=continue-save]').first();
  expect(await continueBtn.count(), 'a continue / load button is offered after a save').toBeGreaterThan(0);
  expect(before, 'the game had a current step before saving').toBeTruthy();
});

test('RPG map: d-pad on touch screens only, tap / click a tile to walk there', async ({ page, hasTouch }) => {
  const html = await buildGame(page, 'quest', 'en');
  await openGame(page, html);
  await startNewGame(page);
  const pad = page.locator('[data-touch-pad]');
  if (hasTouch) await expect(pad).toBeVisible();
  else await expect(pad).toBeHidden();

  const pos = () => page.evaluate(() => { const p = (0, eval)('state').player; return p.x + ',' + p.y; });
  const start = await pos();
  if (hasTouch) {
    await page.locator('[data-pad=down]').tap();
    await expect.poll(pos).not.toBe(start);
  }
  // Walk to a free tile two cells right of the hero by tapping it.
  const from = await page.evaluate(() => (0, eval)('state').player);
  const target = page.locator(`[data-tx="${from.x + 2}"][data-ty="${from.y}"]`);
  if (hasTouch) await target.tap(); else await target.click();
  await expect.poll(pos, { timeout: 4000 }).toBe(`${from.x + 2},${from.y}`);
});

test('portrait phone: "turn your phone" screen for landscape games', async ({ page, hasTouch, viewport }) => {
  const portrait = !!viewport && viewport.height > viewport.width;
  const html = await buildGame(page, 'story', 'en');
  await page.route(GAME_URL, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto(GAME_URL);
  await page.waitForSelector('#stage');
  const rotate = page.locator('[data-rotate]');
  if (hasTouch && portrait) {
    await expect(rotate).toBeVisible();
    await expect(rotate).toContainText('Turn your phone');
    await page.locator('[data-act=rotate-dismiss]').tap();
    await expect(rotate).toBeHidden();
    await page.locator(NEW_GAME).first().tap();
  } else {
    await expect(rotate).toBeHidden();
  }
});
