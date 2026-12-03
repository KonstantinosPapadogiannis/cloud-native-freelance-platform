/** The life of an account: register, wait for approval, sign in, lose approval, be deleted. */
import { expect, test, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, signedIn, stamp, watch } from '../support/live';
import { send } from '../support/session';

const a = el.app.admin;
const password = `E2e-${stamp}-pw`;
const user = (tag: string) => `e2e_${tag}_${stamp}`;
const registration = (tag: string, role: 'CLIENT' | 'FREELANCER') => ({
  username: user(tag),
  email: `${user(tag)}@example.test`,
  role,
  password,
});

async function register(page: Page, who: ReturnType<typeof registration>) {
  await page.goto('/register');
  await page.getByLabel(el.auth.username, { exact: true }).fill(who.username);
  await page.getByLabel(el.auth.email, { exact: true }).fill(who.email);
  await page.getByRole('combobox', { name: el.auth.role }).click();
  await page.getByRole('option', { name: who.role === 'CLIENT' ? el.auth.roleClient : el.auth.roleFreelancer }).click();
  await page.getByLabel(el.auth.password, { exact: true }).fill(who.password);
  await page.getByLabel(el.auth.confirmPassword, { exact: true }).fill(who.password);
  await page.getByRole('button', { name: el.auth.registerSubmit }).click();
}

async function signIn(page: Page, username: string, secret: string) {
  await page.goto('/login');
  await page.getByLabel(el.auth.username, { exact: true }).fill(username);
  await page.getByLabel(el.auth.password, { exact: true }).fill(secret);
  await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
}

/** Narrows the admin's user list to one account. */
async function find(admin: Page, username: string) {
  await admin.goto('/admin/users');
  await admin.getByPlaceholder(a.filters.usersPlaceholder).fill(username);
}

async function decide(admin: Page, username: string, verify: boolean, reason: string) {
  await find(admin, username);
  await admin.getByRole('button', { name: verify ? a.verifyFor(username) : a.revokeFor(username) }).click();
  await admin.getByLabel(a.reasonLabel).fill(reason);
  await admin.getByRole('button', { name: verify ? a.verify : a.revoke, exact: true }).click();
  await expect(admin.getByText(a.saved)).toBeVisible();
}

test('an account is registered, approved, used and revoked', async ({ browser, page }) => {
  test.setTimeout(90_000);
  const healthy = watch(page);
  const client = registration('newc', 'CLIENT');
  const freelancer = registration('newf', 'FREELANCER');

  for (const who of [client, freelancer]) {
    await register(page, who);
    await expect(page).toHaveURL(/\/pending$/);
    await expect(page.getByRole('heading', { level: 1, name: el.pending.title })).toBeVisible();
    await expect(page.getByText(el.pending.leadNamed(who.username))).toBeVisible();
  }

  await register(page, { ...client, email: `other_${client.email}` });
  await expect(page.getByText(el.errors.byCode.USERNAME_TAKEN)).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);

  await signIn(page, freelancer.username, password);
  await expect(page.getByRole('alert')).toContainText(el.auth.notVerified);

  const admin = await signedIn(browser, account('admin'));
  const adminHealthy = watch(admin);
  await decide(admin, freelancer.username, true, `E2E ${stamp} εγκρίνεται`);

  await signIn(page, freelancer.username, password);
  await expect(page).toHaveURL(/\/freelancer\/dashboard$/);
  await page.getByRole('button', { name: el.app.notifications.unread(1) }).click();
  await expect(page.getByRole('dialog').getByText(el.app.notifications.types.ACCOUNT_APPROVED)).toBeVisible();
  await page.keyboard.press('Escape');

  await decide(admin, freelancer.username, false, `E2E ${stamp} ανακαλείται`);
  // The open page learns it from its next request or from the socket, whichever comes first.
  await page
    .getByRole('link', { name: el.app.freelancer.nav.applications, exact: true })
    .first()
    .click({ timeout: 5_000 })
    .catch(() => {}); // the redirect may already have happened
  await expect(page).toHaveURL(/\/login\?(pending|expired)=1$/, { timeout: 45_000 });
  await expect(page.getByRole('alert')).toBeVisible();

  healthy();
  adminHealthy();
  await admin.context().close();
});

test('an admin deletes a fresh account and it leaves the list', async ({ browser }) => {
  const gone = registration('gone', 'CLIENT');
  expect((await send('POST', '/api/register', undefined, gone)).status).toBe(201);

  const admin = await signedIn(browser, account('admin'));
  const healthy = watch(admin);
  await find(admin, gone.username);
  const row = admin.getByRole('listitem').filter({ hasText: gone.email });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: a.deleteUserFor(gone.username), exact: true }).click();
  const dialog = admin.getByRole('alertdialog');
  await expect(dialog).toContainText(a.confirmDeleteUser(gone.username));
  await dialog.getByRole('button', { name: a.deleteUserConfirm, exact: true }).click();
  await expect(admin.getByText(a.userDeleted)).toBeVisible();
  await expect(row).toHaveCount(0);
  await admin.reload();
  await admin.getByPlaceholder(a.filters.usersPlaceholder).fill(gone.username);
  await expect(admin.getByText(a.filters.noMatches)).toBeVisible();
  healthy();
  await admin.context().close();
});

test('a wrong password says so', async ({ page }) => {
  await signIn(page, account('client').username, 'not-the-password');
  await expect(page.getByRole('alert')).toContainText(el.auth.invalidCredentials);
  await expect(page).toHaveURL(/\/login$/);
});
