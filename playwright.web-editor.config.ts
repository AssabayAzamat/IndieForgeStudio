import { defineConfig, devices } from '@playwright/test';

// The editor itself in a browser (no Electron): the production build from dist-web served over http,
// in Chromium and WebKit (Safari). `npm run build:web` first, then `npm run test:web-editor`.
export default defineConfig({
  testDir: 'tests/web-editor',
  timeout: 180_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-web-editor' }]] : 'list',
  outputDir: 'test-results-web-editor',
  use: { baseURL: 'http://localhost:4174', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npx vite preview --outDir dist-web --port 4174 --strictPort',
    url: 'http://localhost:4174/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1600, height: 900 } } },
  ],
});
