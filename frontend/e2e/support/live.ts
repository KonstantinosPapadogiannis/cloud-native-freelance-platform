/** Helpers for flows on the real stack: no request is intercepted here. */
import { existsSync, readFileSync } from 'node:fs';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { accountsFile, base, send, tokenFor, type Account, type Accounts, type Role } from './session';

export type { Account, Role };

const stored: Accounts = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf8')) : {};

/** HHMMSS of this run; it marks every user and project the run creates. */
export const stamp = stored.stamp ?? '';

export function account(role: Role): Account {
  const found = stored[role];
  expect(found, `no ${role} account: run with E2E_ADMIN_USER and E2E_ADMIN_PASS`).toBeDefined();
  return found!;
}

/** An API client signed in as the account. The caller disposes it. */
export async function api(who: Account): Promise<APIRequestContext> {
  const token = await tokenFor(who);
  return request.newContext({ baseURL: base, extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
}

/** A page in its own browser context, already signed in. The caller closes the context. */
export async function signedIn(browser: Browser, who: Account): Promise<Page> {
  const token = await tokenFor(who);
  const { viewport, contextOptions } = test.info().project.use;
  const context = await browser.newContext({ ...contextOptions, viewport, baseURL: base });
  await context.addInitScript((value) => {
    if (window.origin === 'null') return; // a browser's own PDF viewer runs this too, and has no storage
    // Only on the first load, so that signing out inside the test sticks.
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('token', value);
  }, token);
  return context.newPage();
}

/** Starts watching a page; the returned function fails on any script error or 5xx from the API. */
export function watch(page: Page): () => void {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500 && new URL(response.url()).pathname.startsWith('/api/')) {
      problems.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
  return () => expect(problems).toEqual([]);
}

/** A verified user of this run's own, so that a spec starts from an empty account. */
export async function freshAccount(kind: string, role: 'CLIENT' | 'FREELANCER'): Promise<Account> {
  // The desktop and mobile projects run side by side with one stamp: the names must differ.
  const username = `e2e_${kind}${test.info().project.name === 'flows' ? 'd' : 'm'}_${stamp}`;
  const password = `E2e-${stamp}-pw`;
  const body = { username, email: `${username}@example.test`, role, password };
  expect((await send('POST', '/api/register', undefined, body)).status).toBe(201);
  const admin = await api(account('admin'));
  expect(
    (await admin.put(`/api/user/${username}/verify`, { data: { verified: true, reason: 'E2E' } })).ok(),
  ).toBeTruthy();
  await admin.dispose();
  return { username, password };
}
