/**
 * Provider sign-in on the real stack, with GitHub replaced by a stand-in
 * (docker/docker-compose.e2e-oauth.yml). Run with E2E_FAKE_OAUTH=1.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, freshAccount, signedIn, stamp, watch } from '../support/live';
import { requestLink, setPassword } from '../support/reset';
import { base } from '../support/session';

test.skip(process.env.E2E_FAKE_OAUTH !== '1', 'needs the fake provider: set E2E_FAKE_OAUTH=1');

const fakeProvider = process.env.E2E_FAKE_OAUTH_URL ?? 'http://localhost:3999';
const github = 'GitHub';

type ProviderAccount = { id: number; email: string; deny?: boolean };

/** Provider accounts outlive a run in the database, so their ids never repeat. */
let issued = 0;
const providerAccount = (email: string): ProviderAccount => ({
  id: Date.now() * 100 + test.info().parallelIndex * 10 + issued++,
  email,
});
const device = () => (test.info().project.name === 'flows' ? 'd' : 'm');

/** Tells the stand-in which provider account this browser is signed in to. */
async function asProviderUser(page: Page, user: ProviderAccount) {
  const value = Buffer.from(JSON.stringify(user)).toString('base64url');
  await page.context().addCookies([{ name: 'fake_user', value, url: fakeProvider }]);
}

async function visitor(browser: Browser, user: ProviderAccount): Promise<Page> {
  const { viewport, contextOptions } = test.info().project.use;
  const context = await browser.newContext({ ...contextOptions, viewport, baseURL: base });
  const page = await context.newPage();
  await asProviderUser(page, user);
  return page;
}

async function continueWithProvider(page: Page) {
  await page.goto('/login');
  await page.getByRole('link', { name: el.oauth.continueWith(github) }).click();
}

test('signUpThroughTheProviderThenSignInAndKeepTheOnlyMethod', async ({ browser }) => {
  const username = `e2e_gh${device()}_${stamp}`;
  const email = `${username}@example.test`;
  const page = await visitor(browser, providerAccount(email));
  const healthy = watch(page);

  await continueWithProvider(page);
  await expect(page).toHaveURL('/oauth/complete');
  const address = page.getByLabel(el.auth.email);
  await expect(address).toHaveValue(email);
  await expect(address).not.toBeEditable();
  await page.getByLabel(el.auth.username).fill(username);
  await page.getByRole('button', { name: el.auth.registerSubmit }).click();
  await expect(page).toHaveURL('/pending');

  const admin = await api(account('admin'));
  expect(
    (await admin.put(`/api/user/${username}/verify`, { data: { verified: true, reason: 'E2E' } })).ok(),
  ).toBeTruthy();
  await admin.dispose();

  await continueWithProvider(page);
  await expect(page).toHaveURL('/client/dashboard');

  await page.goto('/account/security');
  await expect(page.getByText(el.oauth.security.passwordMissing)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: el.oauth.security.removeNamed(github) }).click();
  await expect(page.getByText(el.oauth.lastMethod)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  healthy();
  await page.context().close();
});

test('aProviderSignUpAfterAPasswordSignUpInTheSameTab', async ({ browser }) => {
  const first = `e2e_first${device()}_${stamp}`;
  const second = `e2e_second${device()}_${stamp}`;
  const password = `E2e-${stamp}-pw`;
  const page = await visitor(browser, providerAccount(`${second}@example.test`));
  const healthy = watch(page);
  const kept = () =>
    page.evaluate(() => ({
      token: localStorage.getItem('token'),
      username: localStorage.getItem('username'),
      pending: sessionStorage.getItem('ergohub.pendingLogin'),
    }));

  await page.goto('/register');
  await page.getByLabel(el.auth.username).fill(first);
  await page.getByLabel(el.auth.email).fill(`${first}@example.test`);
  await page.getByLabel(el.auth.password, { exact: true }).fill(password);
  await page.getByLabel(el.auth.confirmPassword).fill(password);
  await page.getByRole('button', { name: el.auth.registerSubmit }).click();
  await expect(page).toHaveURL('/pending');

  await continueWithProvider(page);
  await page.getByLabel(el.auth.username).fill(second);
  await page.getByRole('button', { name: el.auth.registerSubmit }).click();
  await expect(page).toHaveURL('/pending');

  const admin = await api(account('admin'));
  expect((await admin.put(`/api/user/${first}/verify`, { data: { verified: true, reason: 'E2E' } })).ok()).toBeTruthy();
  await admin.dispose();
  // Two polls of the pending page: the approved first account must not be signed in here.
  await page.waitForTimeout(12_000);
  await expect(page).toHaveURL('/pending');
  expect(await kept()).toMatchObject({ token: null, pending: null });

  await page.goto('/login');
  await page.getByLabel(el.auth.username).fill(first);
  await page.getByLabel(el.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
  await expect(page).toHaveURL('/client/dashboard');
  await page.getByRole('button', { name: el.app.logout }).click();
  await expect(page).toHaveURL('/login');
  expect(await kept()).toEqual({ token: null, username: null, pending: null });
  healthy();
  await page.context().close();
});

test('aProviderAccountGetsItsFirstPasswordByEmail', async ({ browser }) => {
  test.setTimeout(90_000);
  const username = `e2e_ghpw${device()}_${stamp}`;
  const email = `${username}@example.test`;
  const password = `E2e-${stamp}-pw`;
  const page = await visitor(browser, providerAccount(email));
  const healthy = watch(page);

  await continueWithProvider(page);
  await page.getByLabel(el.auth.username).fill(username);
  await page.getByRole('button', { name: el.auth.registerSubmit }).click();
  await expect(page).toHaveURL('/pending');
  const admin = await api(account('admin'));
  expect(
    (await admin.put(`/api/user/${username}/verify`, { data: { verified: true, reason: 'E2E' } })).ok(),
  ).toBeTruthy();
  await admin.dispose();

  await setPassword(page, await requestLink(page, email), password);
  await expect(page).toHaveURL('/login');
  await page.getByLabel(el.auth.username).fill(username);
  await page.getByLabel(el.auth.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
  await expect(page).toHaveURL('/client/dashboard');

  // The provider confirmed the address, so it stays a way in.
  await page.goto('/account/security');
  await expect(page.getByText(el.oauth.security.passwordSet)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole('button', { name: el.oauth.security.removeNamed(github) })).toBeVisible();
  healthy();
  await page.context().close();
});

test('cancellingAtTheProviderReturnsToSignIn', async ({ browser }) => {
  const page = await visitor(browser, { ...providerAccount('nobody@example.test'), deny: true });
  const healthy = watch(page);
  await continueWithProvider(page);
  await expect(page).toHaveURL(/\/login\?oauth_error=OAUTH_CANCELLED&provider=github$/);
  await expect(page.getByRole('alert')).toHaveText(el.oauth.cancelled(github));
  healthy();
  await page.context().close();
});

test('anExistingEmailIsNotTakenOver', async ({ browser }) => {
  const owner = await freshAccount('ghown', 'CLIENT');
  const page = await visitor(browser, providerAccount(`${owner.username}@example.test`));
  const healthy = watch(page);
  await continueWithProvider(page);
  await expect(page).toHaveURL(/\/login\?oauth_error=OAUTH_EMAIL_IN_USE&provider=github$/);
  await expect(page.getByRole('alert')).toHaveText(el.oauth.emailInUse(github));
  healthy();
  await page.context().close();
});

test('aPasswordUserLinksAndRemovesTheProvider', async ({ browser }) => {
  const who = await freshAccount('ghlink', 'FREELANCER');
  const page = await signedIn(browser, who);
  const healthy = watch(page);
  const email = `${who.username}@provider.example.test`;
  await asProviderUser(page, providerAccount(email));

  await page.goto('/account/security');
  await page.getByRole('button', { name: el.oauth.security.linkNamed(github) }).click();
  await expect(page).toHaveURL('/account/security?linked=github');
  await expect(page.getByText(el.oauth.security.linked(github))).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: el.oauth.security.removeNamed(github) }).click();
  await expect(page.getByText(el.oauth.security.removed(github))).toBeVisible();
  await expect(page.getByRole('button', { name: el.oauth.security.linkNamed(github) })).toBeVisible();
  healthy();
  await page.context().close();
});
