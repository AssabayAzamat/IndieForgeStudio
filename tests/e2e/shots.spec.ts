import { test } from '@playwright/test';

// Not an assertion: saves how the title and first lines look on each device, for a quick visual review.
test('screenshots', async ({ page }, info) => {
  await page.goto('/tests/harness/index.html');
  await page.waitForFunction(() => (window as any).__harnessReady === true);
  const games: Record<string, string> = {};
  for (const t of ['story', 'quest']) games[t] = await page.evaluate((x) => (window as any).__buildGame(x, 'en'), t);
  for (const t of ['story', 'quest']) {
    const html = games[t];
    const url = `http://localhost:5174/__game/${t}.html`;
    await page.route(url, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(url);
    await page.waitForTimeout(1200);
    const skip = page.locator('[data-act=rotate-dismiss]');
    if (await skip.isVisible()) {
      await page.screenshot({ path: info.outputPath(`${t}-rotate.png`) });
      await skip.click();
    }
    await page.screenshot({ path: info.outputPath(`${t}-title.png`) });
    await page.locator('[data-act=new_game], [data-act=start]').first().click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: info.outputPath(`${t}-play.png`) });
  }
});
