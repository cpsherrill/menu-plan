/* Browser tests: Playwright against public/, served by tests/tools/static-server.js.
   Every test opens the app with ?demo, so it runs on sample data in memory. */

import { defineConfig } from '@playwright/test';
import { DEFAULT_PORT } from './tests/tools/static-server.js';

const CI = !!process.env.CI;
const PORT = Number(process.env.E2E_PORT || DEFAULT_PORT);

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: CI,
  /* No retries anywhere: a test that only passes the second time is a failing test. */
  retries: 0,
  workers: CI ? 2 : undefined,
  timeout: 30000,
  expect: { timeout: 5000 },
  reporter: CI
    ? [['github'], ['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    /* Installed Google Chrome locally, so no browser download is needed. CI uses the bundled Chromium. */
    ...(CI ? {} : { channel: 'chrome' }),
    locale: 'en-US',
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'phone',
      use: { browserName: 'chromium', viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: 'node tests/tools/static-server.js',
    env: { PORT: String(PORT) },
    url: `http://127.0.0.1:${PORT}/index.html`,
    /* Always our own server: it is the one that hides firebase-config.js. */
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
