import { defineConfig } from '@playwright/test';

// The editor itself (Electron) on the current OS: start, make a project, export a game, run the exported game.
// Needs `npm run build` first. On Linux CI run it under xvfb-run.
export default defineConfig({
  testDir: 'tests/electron',
  timeout: process.env.CI ? 600_000 : 300_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-electron' }]] : 'list',
  outputDir: 'test-results-electron',
});
