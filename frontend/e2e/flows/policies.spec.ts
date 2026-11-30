/** The policy pages as an anonymous visitor sees them. */
import { expect, test } from '@playwright/test';
import el from '../../src/i18n/el';
import { watch } from '../support/live';

const t = el.policies;

test('the footer leads to the policies the server has', async ({ page, request }) => {
  const healthy = watch(page);
  const listed = (await (await request.get('/api/public/policies')).json()) as { title: string }[];
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: el.footer.policies }).click();
  await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible();
  if (listed.length === 0) await expect(page.getByText(t.empty)).toBeVisible();
  else for (const p of listed) await expect(page.getByRole('link', { name: p.title })).toBeVisible();
  healthy();
});

test('a clause link scrolls to its clause', async ({ page }) => {
  const healthy = watch(page);
  await page.goto('/policies/privacy#PRIV-7.1');
  const late = page.locator('[id="PRIV-7.1"]');
  await expect(late).toBeInViewport();
  await expect(page.getByText(t.draftNotice)).toBeVisible();

  const early = page.locator('[id="PRIV-2.1"]');
  await expect(early).not.toBeInViewport();
  await early.scrollIntoViewIfNeeded();
  await early.getByRole('link').click();
  await expect(page).toHaveURL(/\/policies\/privacy#PRIV-2\.1$/);
  await late.scrollIntoViewIfNeeded();
  // Going back returns to the first clause, and the page follows the address.
  await page.goBack();
  await expect(late).toBeInViewport();
  healthy();
});
