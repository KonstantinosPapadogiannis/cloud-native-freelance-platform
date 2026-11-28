/** Sign-in sessions on the real stack: logout ends the session on the server, and idleness ends it too. */
import { expect, test, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, signedIn, watch } from '../support/live';
import { send } from '../support/session';

async function tokenOf(page: Page): Promise<string> {
  const token = await page.evaluate(() => localStorage.getItem('token'));
  expect(token).toBeTruthy();
  return token as string;
}

test('logoutRevokesTheTokenOnTheServer', async ({ browser }) => {
  const page = await signedIn(browser, account('client'));
  const healthy = watch(page);
  await page.goto('/client/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const token = await tokenOf(page);

  await page.getByRole('button', { name: el.app.logout }).click();
  await expect(page).toHaveURL('/login');

  expect((await send('GET', '/api/session', token)).status).toBe(401);
  healthy();
  await page.context().close();
});

test('idleSessionEndsEvenWhileThePagePolls', async ({ browser }) => {
  const page = await signedIn(browser, account('client'));
  await page.goto('/client/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const token = await tokenOf(page);

  const status = await (await send('GET', '/api/session', token)).json();
  test.skip(status.idleTimeoutSeconds > 120, 'needs APP_SESSION_IDLE_TIMEOUT=PT1M on the stack');
  test.setTimeout(4 * status.idleTimeoutSeconds * 1000);
  const idleMs = status.idleTimeoutSeconds * 1000;

  // The dashboard keeps polling the API meanwhile; none of that counts as activity.
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible({ timeout: idleMs });
  await expect(dialog.getByRole('timer')).toBeVisible();
  await dialog.getByRole('button', { name: el.session.stay }).click();
  await expect(dialog).toBeHidden();

  const minutes = Math.max(1, Math.round(status.idleTimeoutSeconds / 60));
  await expect(page).toHaveURL(`/login?idle=${minutes}`, { timeout: 2 * idleMs });
  await expect(page.getByText(el.auth.signedOutIdle(minutes))).toBeVisible();

  const refused = await send('GET', '/api/session', token);
  expect(refused.status).toBe(401);
  expect((await refused.json()).code).toBe('SESSION_IDLE');
  await page.context().close();
});
