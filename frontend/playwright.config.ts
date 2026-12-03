import { defineConfig, devices } from '@playwright/test';

const liveBase = process.env.E2E_BASE_URL ?? 'http://localhost:3010';

const previewBase = 'http://localhost:5174';

const desktop = { width: 1600, height: 1000 };
const mobile = { width: 375, height: 812 };
const size = (width: number, height: number) => ({ viewport: { width, height } });

// responsive.spec.ts runs on each of these; `--project='responsive*'` runs them all.
const screens = {
  responsive: size(375, 812),
  'responsive-320': size(320, 640),
  'responsive-landscape': { ...size(812, 375), hasTouch: true },
  'responsive-768': size(768, 1024),
  'responsive-1024': size(1024, 768),
  'responsive-1440': size(1440, 900),
  'responsive-1920': size(1920, 1080),
  'responsive-iphone': devices['iPhone 13'],
  'responsive-android': devices['Pixel 7'],
  'responsive-firefox': { ...devices['Desktop Firefox'], ...size(1440, 900) },
  'responsive-safari': { ...devices['Desktop Safari'], ...size(1440, 900) },
};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort',
    url: 'http://localhost:5174/dev/ui',
    reuseExistingServer: true,
  },
  projects: [
    // Flows on the real stack, with real accounts and no intercepted request.
    {
      name: 'flows',
      testMatch: /flows\/.*\.spec\.ts/,
      use: { ...size(1440, 900), baseURL: liveBase },
    },
    {
      name: 'flows-mobile',
      testMatch: /flows\/(lifecycle|cv|oauth|passkeys)\.spec\.ts/,
      use: { ...size(375, 812), baseURL: liveBase },
    },
    // The landing with the data of design/v2.html, compared with that file.
    {
      name: 'visual',
      testMatch: /visual\.spec\.ts/,
      use: {
        baseURL: previewBase,
        viewport: desktop,
        colorScheme: 'light',
        contextOptions: { reducedMotion: 'reduce' },
      },
    },
    // Layout rules of the landing at 320 to 1600, set per test.
    {
      name: 'landing',
      testMatch: /landing\.spec\.ts/,
      use: { baseURL: previewBase, viewport: desktop },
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
    // axe in both layouts: the desktop toolbar and the mobile header render different controls.
    ...Object.entries({ a11y: size(1440, 900), 'a11y-mobile': size(375, 812) }).map(([name, use]) => ({
      name,
      testMatch: /(a11y|keyboard)\.spec\.ts/,
      use: { ...use, baseURL: previewBase, contextOptions: { reducedMotion: 'reduce' as const } },
    })),
    ...Object.entries(screens).map(([name, use]) => ({
      name,
      testMatch: /responsive\.spec\.ts/,
      use: { ...use, baseURL: previewBase },
    })),
  ],
});
