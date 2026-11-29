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

// No policy is published before the texts of v1 exist, so this one answers the two reads itself.
test('a clause link scrolls to its clause', async ({ page }) => {
  const clause = (n: number) =>
    `### REV-${n}.1 Όρος δοκιμής ${n}\n<!-- tag: obligation -->\n${'Κείμενο δοκιμής για την κύλιση. '.repeat(60)}\n`;
  const version = { version: 1, effectiveFrom: '2026-01-15', legalReview: 'pending', changeSummary: 'Δοκιμή.' };
  await page.route('**/api/public/policies/e2e/versions', (route) =>
    route.fulfill({ json: [{ ...version, current: true, upcoming: false }] }),
  );
  await page.route('**/api/public/policies/e2e/versions/1', (route) =>
    route.fulfill({
      json: { ...version, slug: 'e2e', title: 'Πολιτική δοκιμής', upcoming: false, body: [1, 2, 3, 4, 5, 6].map(clause).join('\n') },
    }),
  );

  await page.goto('/policies/e2e#REV-5.1');
  const fifth = page.locator('[id="REV-5.1"]');
  await expect(fifth).toBeInViewport();
  await expect(page.getByText(t.draftNotice)).toBeVisible();

  const second = page.locator('[id="REV-2.1"]');
  await expect(second).not.toBeInViewport();
  await second.scrollIntoViewIfNeeded();
  await second.getByRole('link').click();
  await expect(page).toHaveURL(/\/policies\/e2e#REV-2\.1$/);
  await fifth.scrollIntoViewIfNeeded();
  // Going back returns to the first clause, and the page follows the address.
  await page.goBack();
  await expect(fifth).toBeInViewport();
});
