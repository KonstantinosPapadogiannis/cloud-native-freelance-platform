/** The password reset as a visitor does it: the form, the mailed link, the new password. */
import { expect, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { latestMailTo } from './mailhog';

const subject = 'Επαναφορά κωδικού στο ErgoHub';

export async function requestLink(page: Page, email: string): Promise<string> {
  await page.goto('/login');
  await page.getByRole('link', { name: el.auth.forgotLink }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByLabel(el.auth.email, { exact: true }).fill(email);
  await page.getByRole('button', { name: el.auth.forgotSubmit }).click();
  await expect(page.getByRole('status')).toHaveText(el.auth.forgotSent(email));
  const mail = await latestMailTo(email);
  expect(mail.subject).toBe(subject);
  const link = mail.body.match(/https?:\/\/\S+\/reset-password\?token=[\w%-]+/)?.[0];
  expect(link, 'the mail carries the reset link').toBeDefined();
  return link!;
}

export async function setPassword(page: Page, link: string, secret: string) {
  // The mail holds the public address of the app; the test runs against the base URL.
  const { search } = new URL(link);
  await page.goto(`/reset-password${search}`);
  await page.getByLabel(el.auth.newPassword, { exact: true }).fill(secret);
  await page.getByLabel(el.auth.confirmPassword, { exact: true }).fill(secret);
  await page.getByRole('button', { name: el.auth.resetSubmit }).click();
}
