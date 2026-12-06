import type { Page } from '@playwright/test';

// Shared by the browser tests (tests/e2e) and the Android device test (tests/android).

export const GAME_URL = 'http://localhost:5174/__game/index.html';

export async function buildGame(page: Page, template: string, lang: string): Promise<string> {
  await page.goto('/tests/harness/index.html');
  await page.waitForFunction(() => (window as any).__harnessReady === true);
  return page.evaluate(([t, l]) => (window as any).__buildGame(t, l), [template, lang]);
}

export async function openGame(page: Page, html: string) {
  // Serve the game from a real http origin so localStorage and saves work like in a hosted/web build.
  await page.route(GAME_URL, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto(GAME_URL);
  await page.waitForSelector('#stage');
  // Portrait phone + landscape game: the "turn your phone" screen comes first; tests play on via "Play like this".
  const skip = page.locator('[data-act=rotate-dismiss]');
  if (await skip.isVisible()) await skip.tap();
}

export const NEW_GAME = '[data-act=new_game], [data-act=start]';
export async function startNewGame(page: Page) {
  await page.locator(NEW_GAME).first().click();
  await page.waitForTimeout(400);
  // with an autosave present the game asks before starting over
  const yes = page.locator('[data-action=confirm-yes]');
  if (await yes.count()) await yes.first().click();
  await page.waitForTimeout(800);
}

/** What the game is waiting for right now. */
export function currentKind(page: Page) {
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
export function pathToNextTarget(page: Page, done: string[]) {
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

export async function playToEnd(page: Page, touch: boolean | 'click-pad', maxSteps = 60): Promise<string[]> {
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
            const pad = page.locator(`[data-pad=${key.replace('Arrow', '').toLowerCase()}]`);
            if (touch === 'click-pad') await pad.click(); // real devices over CDP: pointer events on the on-screen pad
            else if (touch) await pad.tap();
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
