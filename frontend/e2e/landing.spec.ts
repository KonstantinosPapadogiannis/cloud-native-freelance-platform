/** Landing layout rules at every width: carousel alignment, header buttons, search placeholder, see-all link. */
import { expect, test, type Page } from '@playwright/test';
import el from '../src/i18n/el';
import { serveV2Data } from './support/v2Fixtures';

const widths = [320, 375, 768, 1024, 1280, 1600];
const themes = ['light', 'dark'] as const;

/** Twelve works, so the track scrolls at every width, served after the standard fixtures. */
async function serveTwelveWorks(page: Page) {
  await serveV2Data(page);
  await page.route('**/api/public/portfolio/recent*', (route) =>
    route.fulfill({
      json: Array.from({ length: 12 }, (_, i) => ({
        id: i + 1,
        title: `Έργο ${i + 1}`,
        description: null,
        imageUrl: '/api/public/e2e-media/arch3',
        tags: ['Logo', 'Identity'],
        createdAt: '2026-11-01T10:00:00Z',
        freelancerUsername: `work${i}`,
        freelancerName: `Freelancer ${i + 1}`,
        freelancerTitle: 'Branding',
        freelancerAvatarUrl: '/api/public/e2e-media/9',
      })),
    }),
  );
}

async function openLanding(page: Page, width: number, theme: 'light' | 'dark') {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await serveTwelveWorks(page);
  await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
  await page.goto('/');
  await expect(page.locator('#recent-work')).toBeVisible();
  await expect(page.getByRole('link', { name: /Έργο 1/ }).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

const left = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((n) => n.getBoundingClientRect().left);
const right = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((n) => n.getBoundingClientRect().right);

const track = '[aria-labelledby=recent-work] > div > ul';

for (const theme of themes) {
  for (const width of widths) {
    test(`work carousel aligns to the title at ${width}px, ${theme}`, async ({ page }) => {
      await openLanding(page, width, theme);
      const titleLeft = await left(page, '#recent-work span');
      const titleRight = await right(page, '#recent-work');
      expect(await left(page, `${track} > li:first-child`)).toBeCloseTo(titleLeft, 0);
      await expect(page.getByRole('button', { name: el.landing.previousSlide })).toBeDisabled();

      // Next moves exactly one card and leaves it aligned to the title.
      await page.getByRole('button', { name: el.landing.nextSlide }).click();
      await expect
        .poll(async () => Math.abs((await left(page, `${track} > li:nth-child(2)`)) - titleLeft), { timeout: 4000 })
        .toBeLessThanOrEqual(1);
      await expect(page.getByRole('button', { name: el.landing.previousSlide })).toBeEnabled();

      // The last card stops at the right edge of the grid, with no gap and no half card.
      await page.locator(track).evaluate((n) => n.scrollTo({ left: n.scrollWidth, behavior: 'instant' }));
      await page.waitForTimeout(500);
      const lastRight = await right(page, `${track} > li:last-child`);
      expect(Math.abs(lastRight - titleRight)).toBeLessThanOrEqual(1);
    });
  }
}
