import { defineConfig, devices } from '@playwright/test';

// Games packaged as real Android APKs, installed on a running emulator / USB device (adb) and played through
// the app's WebView over Chrome DevTools. `npm run test:android` (needs adb on PATH or ANDROID_HOME).
export default defineConfig({
  testDir: 'tests/android',
  timeout: 300_000,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-android' }]] : 'list',
  outputDir: 'test-results-android',
  use: { baseURL: 'http://localhost:5174', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npx vite --port 5174 --strictPort',
    url: 'http://localhost:5174/tests/harness/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
