import { defineConfig } from '@playwright/test';

const legacyBase = process.env.E2E_BASE_URL ?? 'http://localhost:3010';

const previewBase = 'http://localhost:5174';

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
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort',
    url: 'http://localhost:5174/dev/ui',
    reuseExistingServer: true,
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
    {
      name: 'preview-desktop',
      testMatch: /preview\.spec\.ts/,
      use: { baseURL: previewBase, viewport: desktop },
    },
    {
      name: 'preview-mobile',
      testMatch: /preview\.spec\.ts/,
      use: { baseURL: previewBase, viewport: mobile },
    },
    {
      name: 'responsive',
      testMatch: /responsive\.spec\.ts/,
      use: { baseURL: previewBase, viewport: mobile },
    },
  ],
});
