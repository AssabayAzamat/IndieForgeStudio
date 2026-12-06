import { defineConfig, devices } from '@playwright/test';

// Games packaged as iOS apps (Xcode project from our packager), built for the iOS Simulator and started there.
// macOS with Xcode only: `npm run test:ios`.
export default defineConfig({
  testDir: 'tests/ios',
  timeout: 40 * 60_000,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-ios' }]] : 'list',
  outputDir: 'test-results-ios',
  use: { baseURL: 'http://localhost:5175', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npx vite --port 5175 --strictPort',
    url: 'http://localhost:5175/tests/harness/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
