import { test, expect } from '@playwright/test';

test('v2 tokens and fonts apply inside the preview', async ({ page }) => {
  await page.goto('/dev/ui');
  const root = page.locator('[data-ui="v2"]').first();
  await expect(root).toHaveCSS('background-color', 'rgb(243, 240, 234)');
  await expect(page.locator('h1').first()).toHaveCSS('font-weight', '800');
  await expect(page.locator('h1').first()).toHaveCSS('font-family', /Commissioner/);
  await expect(page.getByRole('button').first()).toHaveCSS('border-radius', /9999px|999px/);
  expect(await page.evaluate(() => document.fonts.check('800 40px "Commissioner Variable"', 'Δουλειά'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('400 16px "Inter Variable"', 'Ελληνικά'))).toBe(true);
});

test('legacy global styles do not leak into v2', async ({ page }) => {
  await page.goto('/dev/ui');
  await expect(page.locator('[data-ui="v2"] p').first()).not.toHaveCSS('font-family', /Poppins/);
  await expect(page.locator('body')).not.toHaveCSS('display', 'flex');
});

test('no horizontal scroll', async ({ page }) => {
  await page.goto('/dev/ui');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
