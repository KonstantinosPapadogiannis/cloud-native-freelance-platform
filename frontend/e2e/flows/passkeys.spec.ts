/**
 * Passkeys on the real stack, with Chrome's virtual authenticator standing in for the device.
 * Passkeys are bound to APP_BASE_URL, so E2E_BASE_URL has to be that address.
 */
import { expect, test, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { freshAccount, signedIn, watch } from '../support/live';

const k = el.passkeys;

/** A platform authenticator that keeps discoverable credentials and approves every prompt. */
async function withAuthenticator(page: Page) {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  const { authenticatorId } = await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    credentials: async () => (await devtools.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length,
    /** The device is lost: its credentials go with it. */
    lose: () => devtools.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }),
  };
}

test('addRenameSignInAndRemoveAPasskey', async ({ browser }) => {
  const who = await freshAccount('pk', 'CLIENT');
  const page = await signedIn(browser, who);
  const { credentials } = await withAuthenticator(page);
  const healthy = watch(page);
  const signOut = async () => {
    await page.getByRole('button', { name: el.app.logout }).click();
    await expect(page).toHaveURL('/login');
  };

  await page.goto('/account/security');
  await expect(page.getByText(k.none)).toBeVisible();
  await page.getByLabel(k.name).fill('Φορητός');
  await page.getByRole('button', { name: k.add }).click();
  // The button is in the last panel of the page, the outcome above the first one.
  await expect(page.getByText(k.added('Φορητός'))).toBeInViewport();
  await expect(page.getByText(k.neverUsed)).toBeVisible();
  expect(await credentials()).toBe(1);

  // The authenticator already holds a passkey of this account, so it refuses a second one.
  await page.getByLabel(k.name).fill('Δεύτερο');
  await page.getByRole('button', { name: k.add }).click();
  await expect(page.getByRole('alert')).toHaveText(k.onThisDevice);
  expect(await credentials()).toBe(1);

  await page.getByRole('button', { name: k.renameNamed('Φορητός') }).click();
  await page.getByLabel(k.newName('Φορητός')).fill('Γραφείο');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: k.save }).click();
  await expect(page.getByText(k.renamed)).toBeVisible();
  await expect(page.getByText('Γραφείο', { exact: true })).toBeVisible();

  await signOut();
  await page.getByRole('button', { name: k.signIn }).click();
  await expect(page).toHaveURL('/client/dashboard');

  await page.goto('/account/security');
  await expect(page.getByText(k.neverUsed)).toBeHidden();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: k.removeNamed('Γραφείο') }).click();
  await expect(page.getByText(k.removed('Γραφείο'))).toBeVisible();
  await expect(page.getByText(k.none)).toBeVisible();

  // The device still holds the credential; the server no longer knows it.
  await signOut();
  await page.getByRole('button', { name: k.signIn }).click();
  await expect(page.getByRole('alert')).toHaveText(el.errors.byCode.PASSKEY_UNKNOWN);
  await expect(page).toHaveURL('/login');

  await page.getByLabel(el.auth.username).fill(who.username);
  await page.getByLabel(el.auth.password, { exact: true }).fill(who.password);
  await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
  await expect(page).toHaveURL('/client/dashboard');
  healthy();
  await page.context().close();
});

test('aLostPasskeyDeviceIsRemovedAfterAnotherSignIn', async ({ browser }) => {
  const who = await freshAccount('pklost', 'FREELANCER');
  const page = await signedIn(browser, who);
  const device = await withAuthenticator(page);
  const healthy = watch(page);

  await page.goto('/account/security');
  await page.getByLabel(k.name).fill('Χαμένο κινητό');
  await page.getByRole('button', { name: k.add }).click();
  await expect(page.getByText(k.added('Χαμένο κινητό'))).toBeVisible();
  await device.lose();
  await page.getByRole('button', { name: el.app.logout }).click();
  await expect(page).toHaveURL('/login');

  await page.getByLabel(el.auth.username).fill(who.username);
  await page.getByLabel(el.auth.password, { exact: true }).fill(who.password);
  await page.getByRole('button', { name: el.auth.loginSubmit, exact: true }).click();
  await expect(page).toHaveURL('/freelancer/dashboard');
  await page.goto('/account/security');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: k.removeNamed('Χαμένο κινητό') }).click();
  await expect(page.getByText(k.removed('Χαμένο κινητό'))).toBeVisible();
  await expect(page.getByText(k.none)).toBeVisible();
  healthy();
  await page.context().close();
});
