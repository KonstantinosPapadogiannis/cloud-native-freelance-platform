import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

type Account = { username: string; password: string };
const accounts: Record<string, Account | undefined> = existsSync('e2e/.auth/accounts.json')
  ? JSON.parse(readFileSync('e2e/.auth/accounts.json', 'utf8'))
  : {};

// Errors the legacy app already throws on the CRA baseline. Do not grow this list.
const knownLegacyErrors: string[] = [];

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    if (!knownLegacyErrors.some((k) => e.message.includes(k))) errors.push(e.message);
  });
  return errors;
}

const publicPages = [
  { name: 'home', path: '/' },
  { name: 'login', path: '/login' },
  { name: 'register', path: '/register' },
  { name: 'not-found', path: '/no-such-page' },
];

for (const p of publicPages) {
  test(`legacy ${p.name} looks the same`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(p.path);
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot(`${p.name}.png`, { fullPage: true });
    expect(errors).toEqual([]);
  });
}

test('legacy login form posts to /api/login', async ({ page }) => {
  await page.goto('/login');
  await page.getByPlaceholder('Username').fill('no_such_user_e2e');
  await page.getByPlaceholder('Password').fill('wrong-password');
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/login')),
    page.getByRole('button', { name: 'Login' }).click(),
  ]);
  expect(response.status()).toBeLessThan(500);
  await expect(page.getByText('Invalid username or password')).toBeVisible();
});

const dashboards = [
  { role: 'client', path: '/client/dashboard', heading: 'Quick Overview' },
  { role: 'freelancer', path: '/freelancer/dashboard', heading: 'Welcome to Your Freelancer Dashboard' },
  { role: 'admin', path: '/admin/dashboard', heading: 'Welcome to Admin Dashboard' },
] as const;

for (const d of dashboards) {
  test(`legacy ${d.role} dashboard loads`, async ({ page }) => {
    const account = accounts[d.role];
    test.skip(!account, 'set E2E_ADMIN_USER and E2E_ADMIN_PASS to create the test accounts');
    const errors = watchErrors(page);
    const failed: string[] = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/') && r.status() >= 500) failed.push(`${r.status()} ${r.url()}`);
    });
    await page.goto('/login');
    await page.getByPlaceholder('Username').fill(account!.username);
    await page.getByPlaceholder('Password').fill(account!.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await page.waitForURL(`**${d.path}`);
    await expect(page.getByRole('heading', { name: d.heading }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
    expect(failed).toEqual([]);
  });
}
