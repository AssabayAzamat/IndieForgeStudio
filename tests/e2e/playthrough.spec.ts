import { expect, test, type Page } from '@playwright/test';

// Builds each template into a standalone game and plays it to an ending with real clicks/taps.
// Runs on every project in playwright.config.ts: desktop Chromium/WebKit, iPhone, iPad, Android.

const GAME_URL = 'http://localhost:5174/__game/index.html';

async function buildGame(page: Page, template: string, lang: string): Promise<string> {
  await page.goto('/tests/harness/index.html');
  await page.waitForFunction(() => (window as any).__harnessReady === true);
  return page.evaluate(([t, l]) => (window as any).__buildGame(t, l), [template, lang]);
}

async function openGame(page: Page, html: string) {
  // Serve the game from a real http origin so localStorage and saves work like in a hosted/web build.
  await page.route(GAME_URL, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto(GAME_URL);
  await page.waitForSelector('#stage');
  // Portrait phone + landscape game: the "turn your phone" screen comes first; tests play on via "Play like this".
  const skip = page.locator('[data-act=rotate-dismiss]');
  if (await skip.isVisible()) await skip.tap();
}

const NEW_GAME = '[data-act=new_game], [data-act=start]';
async function startNewGame(page: Page) {
  await page.locator(NEW_GAME).first().click();
  await page.waitForTimeout(1200);
}

/** What the game is waiting for right now. */
function currentKind(page: Page) {
  return page.evaluate(() => {
    // the game keeps `state` / `completeGameplay` as top-level script bindings, not window properties
    const g = (name: string) => { try { return (0, eval)(name); } catch { return undefined; } };
    const w = { state: g('state') } as any;
    if (!w.state || w.state.onTitle) return 'title';
    const q = (s: string) => document.querySelector(s);
    const st = q('#stage') as HTMLElement | null;
    if (w.state?.ended || q('[data-act=restart],[data-act=play-again]') || /ENDING|КОНЦОВКА/.test(st?.innerText || '')) return 'end';
    if (w.state?.gp) return 'gameplay';
    if (q('[data-act=cw-ok]')) return 'warning';
    if (q('[data-act=mg-start]')) return 'mg-start';
    if (q('[data-act=mg-word]')) return 'mg-word';
    if (q('[data-act=choice]')) return 'choice';
    if (q('input[data-vnk-input], #stage input')) return 'input';
    if (q('[data-act=cut-next]')) return 'cut-next';
    if (q('[data-act=advance]')) return 'advance';
    return 'stage';
  });
}

/**
 * On an RPG map with nothing to read: arrow keys that walk the hero to the next place worth visiting —
 * an active trigger (chest, portal, talk zone) or an NPC (bumping into one starts the talk).
 * `done` holds "<target>@<vars>" so a target is retried once the story state changes (quest taken, item found…).
 */
function pathToNextTarget(page: Page, done: string[]) {
  return page.evaluate((visited) => {
    const ev = (0, eval);
    const state = ev('state'), P = ev('PROJECT'), walk = ev('isWalkableTile'), cond = ev('checkCond');
    const sc = P.scenes.find((x: any) => x.id === state.sceneId);
    const mark = JSON.stringify(state.vars) + JSON.stringify(state.items);
    const targets = [
      ...(sc.triggers || [])
        .filter((t: any) => !(t.once && state.fired[t.id]) && cond(t.conditionVarId, t.conditionOp, t.conditionValue))
        .map((t: any) => ({ id: t.id, x: t.x, y: t.y, bump: false })),
      ...(sc.npcs || []).map((n: any) => ({ id: n.id, x: n.x, y: n.y, bump: true })),
    ].filter((t) => !visited.includes(t.id + '@' + mark));
    const W = sc.gridWidth, H = sc.gridHeight;
    const free = (x: number, y: number) => {
      const i = y * W + x;
      if ((sc.npcs || []).some((n: any) => n.x === x && n.y === y)) return false;
      if (sc.collisions && typeof sc.collisions[i] === 'boolean') return !sc.collisions[i];
      return walk(sc.tiles[i]) && !(sc.foregroundTiles?.[i] && !walk(sc.foregroundTiles[i]));
    };
    const dirs: [number, number, string][] = [[0, -1, 'ArrowUp'], [0, 1, 'ArrowDown'], [-1, 0, 'ArrowLeft'], [1, 0, 'ArrowRight']];
    for (const target of targets) {
      const start = state.player.x + ',' + state.player.y;
      const prev = new Map<string, [string, string]>([[start, ['', '']]]);
      const queue: number[][] = [[state.player.x, state.player.y]];
      while (queue.length) {
        const [x, y] = queue.shift()!;
        for (const [dx, dy, key] of dirs) {
          const nx = x + dx, ny = y + dy, id = nx + ',' + ny;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || prev.has(id)) continue;
          if (nx === target.x && ny === target.y && (target.bump || free(nx, ny))) {
            const keys = [key];
            for (let c = x + ',' + y; c !== start; c = prev.get(c)![0]) keys.unshift(prev.get(c)![1]);
            return { visit: target.id + '@' + mark, keys };
          }
          if (!free(nx, ny)) continue;
          prev.set(id, [x + ',' + y, key]);
          queue.push([nx, ny]);
        }
      }
    }
    return null;
  }, done);
}

async function playToEnd(page: Page, touch: boolean, maxSteps = 60): Promise<string[]> {
  const seen: string[] = [];
  const talked: string[] = [];
  if ((await page.locator('[data-act=cw-ok]').count()) > 0) await page.locator('[data-act=cw-ok]').click();
  await startNewGame(page);
  for (let i = 0; i < maxSteps; i++) {
    const kind = await currentKind(page);
    seen.push(kind);
    if (kind === 'end') return seen;
    switch (kind) {
      case 'title': await startNewGame(page); break;
      case 'warning': await page.locator('[data-act=cw-ok]').click(); break;
      case 'mg-start': await page.locator('[data-act=mg-start]').click(); break;
      case 'mg-word': await page.locator('[data-act=mg-word]').first().click(); break;
      case 'choice': await page.locator('[data-act=choice]').first().click(); break;
      case 'input': {
        const input = page.locator('input[data-vnk-input], #stage input').first();
        await input.fill('Test');
        await input.press('Enter');
        break;
      }
      case 'gameplay':
        // The map episode itself is covered by the RPG tests; here we only check the story continues after it.
        await page.evaluate(() => (0, eval)('finishGameplay(true)'));
        break;
      case 'cut-next': await page.locator('[data-act=cut-next]').first().click(); break;
      case 'advance': await page.locator('[data-act=advance]').first().click(); break;
      default: {
        const isMap = await page.evaluate(() => (0, eval)('GENRE()') === 'topdown-rpg');
        const route = isMap ? await pathToNextTarget(page, talked) : null;
        if (route) {
          talked.push(route.visit);
          // Phones walk with the on-screen d-pad only (no keyboard there); desktops with the arrow keys.
          for (const key of route.keys) {
            if (touch) await page.locator(`[data-pad=${key.replace('Arrow', '').toLowerCase()}]`).tap();
            else await page.keyboard.press(key);
            await page.waitForTimeout(60);
          }
        } else if (isMap) {
          return seen; // nowhere left to go: the test fails with the step list
        } else {
          await page.locator('#stage').click({ position: { x: 20, y: 20 }, force: true });
        }
      }
    }
    await page.waitForTimeout(700);
  }
  return seen;
}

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
