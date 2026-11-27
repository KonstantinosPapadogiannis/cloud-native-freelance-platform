/** Each role signs in through the form, lands on its dashboard and signs out for good. */
import { expect, test } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, watch } from '../support/live';

for (const role of ['admin', 'client', 'freelancer'] as const) {
  test(`${role} signs in and out`, async ({ page }) => {
    const { username, password } = account(role);
    const healthy = watch(page);

    await page.goto('/login');
    await page.getByLabel(el.auth.username, { exact: true }).fill(username);
    await page.getByLabel(el.auth.password, { exact: true }).fill(password);
    await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
    await expect(page).toHaveURL(`/${role}/dashboard`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.getByRole('button', { name: el.app.logout }).click();
    await expect(page).toHaveURL('/login');
    await page.reload();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
    await page.goto(`/${role}/dashboard`);
    await expect(page).toHaveURL('/login');
    healthy();
  });
}
