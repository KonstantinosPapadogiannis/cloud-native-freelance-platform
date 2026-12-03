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

test.describe('public header', () => {
  for (const width of [1024, 1100, 1280, 1600]) {
    test(`auth buttons are 16px, 48px tall and fit at ${width}px`, async ({ page }) => {
      await openLanding(page, width, 'light');
      const header = page.locator('header').first();
      const buttons = [el.layout.login, el.layout.signup].map((name) => header.getByRole('link', { name }));
      for (const button of buttons) {
        await expect(button).toHaveCSS('font-size', '16px');
        expect((await button.boundingBox())!.height).toBe(48);
      }
      const boxes = await header.locator('nav a, a[href="/login"], a[href="/register"], button').evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0),
      );
      const sorted = boxes.sort((a, b) => a.left - b.left);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i].left).toBeGreaterThanOrEqual(sorted[i - 1].right - 1);
      expect(sorted.at(-1)!.right).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  test('the mobile menu opens and its buttons fit at 375px', async ({ page }) => {
    await openLanding(page, 375, 'light');
    await page.getByRole('button', { name: el.layout.openMenu }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(800); // the sheet slides in
    for (const name of [el.layout.login, el.layout.signup]) {
      const box = (await dialog.getByRole('link', { name }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
});

for (const width of [...widths, 414, 480, 500, 900, 1100, 1180]) {
  test(`the search placeholder fits whole at ${width}px`, async ({ page }) => {
    await openLanding(page, width, 'light');
    const input = page.locator('form[role=search] input');
    const { room, text, placeholder } = await input.evaluate((i: HTMLInputElement) => {
      const style = getComputedStyle(i);
      const room = i.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const context = document.createElement('canvas').getContext('2d')!;
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      return { room, text: context.measureText(i.placeholder).width, placeholder: i.placeholder };
    });
    expect(text, placeholder).toBeLessThanOrEqual(room - 4);
    expect(placeholder.startsWith('π.χ.')).toBe(true);
  });
}

test('the search placeholder keeps the reference text on desktop', async ({ page }) => {
  await openLanding(page, 1600, 'light');
  await expect(page.locator('form[role=search] input')).toHaveAttribute('placeholder', el.landing.searchPlaceholder);
});

for (const width of [320, 375, 480, 639, 640, 768, 1600]) {
  test(`the see-all link sits under the title below 640px, beside it above, at ${width}px`, async ({ page }) => {
    await openLanding(page, width, 'light');
    const title = (await page.locator('#recent-work span').first().boundingBox())!;
    const link = (await page.getByRole('link', { name: el.landing.seeAll }).boundingBox())!;
    if (width < 640) {
      // The 44px target pads the text; what the eye sees is the distance from the title to the link's text.
      const text = await page.getByRole('link', { name: el.landing.seeAll }).evaluate((a) => {
        const range = document.createRange();
        range.selectNodeContents(a);
        return range.getBoundingClientRect().top;
      });
      expect(text - (title.y + title.height)).toBeGreaterThanOrEqual(10);
      expect(link.y).toBeGreaterThanOrEqual(title.y + title.height);
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(link.x).toBeCloseTo(title.x, 0);
    } else {
      expect(link.y).toBeLessThan(title.y + title.height);
      expect(link.x).toBeGreaterThan(title.x + 150);
    }
    expect(link.x + link.width).toBeLessThanOrEqual(width);
  });
}
