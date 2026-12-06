import { expect, test, type Page } from '@playwright/test';
import * as fs from 'node:fs';

// The editor in a browser: start a project, the autosave survives a reload (IndexedDB, also past the 5 MB
// localStorage limit), the web game and the store kit download, the editor is installable and works offline.

async function open(page: Page) {
  await page.addInitScript(() => { localStorage.setItem('indieforge_ui_lang_v1', 'en'); window.confirm = () => true; });
  await page.goto('/');
  await page.waitForSelector('nav button', { timeout: 60_000 });
}

async function newStory(page: Page) {
  await page.locator('button[title="New Project"]').click();
  await page.locator('[data-template=story]').click();
  await page.waitForTimeout(1200);
}

test('browser editor: project survives a reload (IndexedDB)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await newStory(page);
  await page.locator('nav button').first().click();
  await page.locator('input[value="Light in the Tower"]').first().fill('Browser Persistence Test');
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForSelector('nav button', { timeout: 60_000 });
  await expect(page.locator('input[value="Browser Persistence Test"]').first()).toBeVisible({ timeout: 15_000 });
  const stored = await page.evaluate(() => new Promise<number>((resolve) => {
    const r = indexedDB.open('indieforge-editor', 1);
    r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('autosave'); g.onsuccess = () => resolve(String(g.result || '').length); };
    r.onerror = () => resolve(0);
  }));
  expect(stored).toBeGreaterThan(1000);
  expect(errors).toEqual([]);
});

test('browser editor: a 6 MB project is kept in IndexedDB', async ({ page }) => {
  await open(page);
  await newStory(page);
  // inject a big asset through the app's own state: import via the hidden file input of an .ifpack
  const png = fs.readFileSync('build/icon.png');
  const { writeZip } = require('../../dist-electron/android/zip.js');
  const filler = Buffer.alloc(6_500_000, 7); // incompressible enough once base64-encoded inside JSON
  for (let i = 0; i < filler.length; i++) filler[i] = (i * 2654435761) >>> 24;
  const zip = writeZip([
    { name: 'pack.json', method: 8, data: Buffer.from(JSON.stringify({ format: 'indieforge-pack', v: 1, name: 'Big', items: [{ file: 'assets/a.png', name: 'Icon', kind: 'image' }, { file: 'assets/b.png', name: 'Filler', kind: 'image' }] })) },
    { name: 'assets/a.png', method: 0, data: png },
    { name: 'assets/b.png', method: 0, data: Buffer.concat([png.subarray(0, 33), filler]) },
  ]);
  await page.locator('nav button', { hasText: 'Assets' }).first().click();
  await page.locator('[data-pack-file]').setInputFiles({ name: 'big.ifpack', mimeType: 'application/zip', buffer: zip });
  await expect(page.getByText('Pack "Big": 2 added')).toBeVisible();
  await page.waitForTimeout(3000);
  await page.reload();
  await page.waitForSelector('nav button', { timeout: 60_000 });
  await page.locator('nav button', { hasText: 'Assets' }).first().click();
  await expect(page.getByText('Filler').first()).toBeVisible({ timeout: 15_000 });
});

test('browser editor: web game and store kit download', async ({ page }) => {
  await open(page);
  await newStory(page);
  await page.locator('nav button', { hasText: 'Release' }).first().click();
  const [web] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export-web]').click()]);
  expect(web.suggestedFilename()).toMatch(/\.zip$/);
  const [kit] = await Promise.all([page.waitForEvent('download'), page.locator('[data-store-kit]').click()]);
  expect(kit.suggestedFilename()).toMatch(/store-kit\.zip$/);
  // desktop-only parts are hidden in the browser
  await expect(page.locator('[data-android-apk]')).toHaveCount(0);
  await expect(page.locator('[data-export-targets]')).toHaveCount(0);
});

test('browser editor: installable and works offline after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'service worker offline mode is checked in Chromium');
  await open(page);
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]')!.getAttribute('href')!)).json());
  expect(manifest).toMatchObject({ name: 'IndieForge Studio', display: 'standalone' });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // second load goes through the worker and fills the cache with the app files
  await page.waitForSelector('nav button');
  await page.waitForTimeout(1000);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('nav button', { timeout: 30_000 });
  await context.setOffline(false);
});
