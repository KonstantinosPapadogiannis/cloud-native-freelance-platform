import { defineConfig } from '@playwright/test';

const legacyBase = process.env.E2E_BASE_URL ?? 'http://localhost:3010';

const desktop = { width: 1600, height: 1000 };
const mobile = { width: 375, height: 812 };

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  projects: [
    {
      name: 'legacy-desktop',
      testMatch: /legacy\.spec\.ts/,
      use: { baseURL: legacyBase, viewport: desktop },
    },
    {
      name: 'legacy-mobile',
      testMatch: /legacy\.spec\.ts/,
      use: { baseURL: legacyBase, viewport: mobile },
    },
  ],
});
