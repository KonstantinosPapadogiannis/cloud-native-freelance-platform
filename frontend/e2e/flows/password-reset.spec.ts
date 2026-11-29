/** Password reset on the real stack: the link comes through MailHog, nothing is intercepted. */
import { expect, test, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, stamp, watch } from '../support/live';
import { latestMailTo } from '../support/mailhog';
import { send, tokenFor } from '../support/session';

const oldPassword = `E2e-${stamp}-pw`;
const newPassword = `E2e-${stamp}-new`;
const subject = 'Επαναφορά κωδικού στο ErgoHub';

function who(tag: string) {
  // The desktop and mobile projects share one stamp, so each gets its own accounts.
  const suffix = test.info().project.name === 'flows' ? 'd' : 'm';
  const username = `e2e_${tag}${suffix}_${stamp}`;
  return { username, email: `${username}@example.test` };
}

async function register(who: { username: string; email: string }) {
  const body = { ...who, role: 'CLIENT', password: oldPassword };
  expect((await send('POST', '/api/register', undefined, body)).status).toBe(201);
}

async function approve(username: string) {
  const admin = await api(account('admin'));
  expect((await admin.put(`/api/user/${username}/verify`, { data: { verified: true, reason: 'E2E' } })).ok()).toBeTruthy();
  await admin.dispose();
}

async function requestLink(page: Page, email: string): Promise<string> {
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

async function setPassword(page: Page, link: string, secret: string) {
  // The mail holds the public address of the app; the test runs against the base URL.
  const { search } = new URL(link);
  await page.goto(`/reset-password${search}`);
  await page.getByLabel(el.auth.newPassword, { exact: true }).fill(secret);
  await page.getByLabel(el.auth.confirmPassword, { exact: true }).fill(secret);
  await page.getByRole('button', { name: el.auth.resetSubmit }).click();
}

async function signIn(page: Page, username: string, secret: string) {
  await page.goto('/login');
  await page.getByLabel(el.auth.username, { exact: true }).fill(username);
  await page.getByLabel(el.auth.password, { exact: true }).fill(secret);
  await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
}

test('a forgotten password is replaced through the mailed link, once', async ({ page }) => {
  test.setTimeout(90_000);
  const healthy = watch(page);
  const me = who('rst');
  await register(me);
  await approve(me.username);
  const before = await tokenFor({ username: me.username, password: oldPassword });

  const link = await requestLink(page, me.email);
  await setPassword(page, link, newPassword);
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, me.username, newPassword);
  await expect(page).toHaveURL(/\/client\/dashboard$/);

  // The old password and the token issued before the reset both stop working.
  expect((await send('POST', '/api/login', undefined, { username: me.username, password: oldPassword })).status).toBe(401);
  expect((await send('GET', '/api/notifications', before)).status).toBe(401);

  // The same link cannot be used twice.
  await setPassword(page, link, `${newPassword}-2`);
  await expect(page.getByRole('alert')).toContainText(el.errors.byCode.RESET_TOKEN_INVALID);
  expect((await send('POST', '/api/login', undefined, { username: me.username, password: newPassword })).ok).toBe(true);

  // The admin's view of the mail table never holds the token.
  const token = new URL(link).searchParams.get('token')!;
  const admin = await api(account('admin'));
  const stored = await admin.get(`/api/mail/user/${encodeURIComponent(me.email)}`);
  expect(stored.ok()).toBe(true);
  expect(await stored.text()).not.toContain(token);
  await admin.dispose();
  healthy();
});

test('an account waiting for approval can reset its password and still waits', async ({ page }) => {
  test.setTimeout(90_000);
  const healthy = watch(page);
  const me = who('rsp');
  await register(me);

  const link = await requestLink(page, me.email);
  await setPassword(page, link, newPassword);
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, me.username, newPassword);
  await expect(page.getByText(el.auth.notVerified)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  healthy();
});

test('a link without a token explains itself and offers a new one', async ({ page }) => {
  await page.goto('/reset-password');
  await expect(page.getByText(el.errors.byCode.RESET_TOKEN_INVALID)).toBeVisible();
  await page.getByRole('link', { name: el.auth.resetRequestNew }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
});
