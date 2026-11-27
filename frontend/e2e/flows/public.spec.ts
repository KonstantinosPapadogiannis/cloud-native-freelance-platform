/** What a visitor sees without signing in, on the real stack. */
import { expect, test } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, stamp, watch } from '../support/live';

const displayName = `E2E ${stamp} Επισκέψιμος`;
const projectTitle = `E2E ${stamp} δημόσια αγγελία`;
const category = 'web-development';

test.beforeAll(async () => {
  const freelancer = await api(account('freelancer'));
  const profile = await freelancer.put('/api/me/profile', {
    data: { displayName, title: 'Δοκιμή', city: 'Αθήνα', skills: ['React'], categories: [category] },
  });
  expect(profile.ok(), await profile.text()).toBeTruthy();

  const client = await api(account('client'));
  const admin = await api(account('admin'));
  const created = await client.post('/api/project/post', {
    data: { title: projectTitle, description: 'Ορατό στους επισκέπτες', budget: 250, deadline: '2027-06-30' },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const approved = await admin.put(`/api/project/${(await created.json()).id}/approve`, { data: { reason: 'E2E' } });
  expect(approved.ok()).toBeTruthy();
  await Promise.all([freelancer.dispose(), client.dispose(), admin.dispose()]);
});

test('the landing search leads to the talent results and a profile', async ({ page }) => {
  const healthy = watch(page);
  await page.goto('/');
  await page.getByLabel(el.landing.searchLabel).fill(displayName);
  await page.getByRole('button', { name: el.landing.searchButton }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/talent' && url.searchParams.get('q') === displayName);
  await page.getByRole('link', { name: el.cards.openProfile(displayName) }).click();
  await expect(page).toHaveURL(new RegExp(`/freelancers/${account('freelancer').username}$`));
  await expect(page.getByRole('heading', { level: 1, name: displayName })).toBeVisible();
  healthy();
});

test('a category chip filters the talent list', async ({ page, request }) => {
  const healthy = watch(page);
  const categories = (await (await request.get('/api/public/categories')).json()) as { slug: string; name: string }[];
  const chosen = categories.find((c) => c.slug === category)!;
  const matching = await (await request.get(`/api/public/freelancers?category=${category}&size=12`)).json();

  await page.goto('/');
  await page.getByRole('list', { name: el.landing.categoriesLabel }).getByRole('link', { name: chosen.name }).click();
  await expect(page).toHaveURL(new RegExp(`/talent\\?category=${category}$`));
  await expect(page.getByLabel(el.talent.categoryLabel)).toHaveValue(category);
  for (const f of matching.items as { displayName: string }[]) {
    await expect(page.getByRole('link', { name: el.cards.openProfile(f.displayName) }).first()).toBeVisible();
  }
  await expect(page.locator('a[href^="/freelancers/"]')).toHaveCount(matching.items.length);
  healthy();
});

test('open jobs show the approved project and not who to e-mail', async ({ page, request }) => {
  const healthy = watch(page);
  const admin = await api(account('admin'));
  const users = (await (await admin.get('/api/user/all')).json()) as { username: string; email: string }[];
  const email = users.find((u) => u.username === account('client').username)!.email;
  await admin.dispose();

  await page.goto('/jobs');
  await expect(page.getByRole('heading', { level: 2, name: projectTitle })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(email);
  expect(await (await request.get('/api/public/projects?size=12')).text()).not.toContain(email);
  healthy();
});

test('how it works and an unknown address both render', async ({ page }) => {
  const healthy = watch(page);
  await page.goto('/how-it-works');
  await expect(page.getByRole('heading', { level: 1, name: el.howItWorks.title })).toBeVisible();
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: el.notFound.title })).toBeVisible();
  healthy();
});

test('the chosen theme survives a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('radio', { name: el.theme.dark }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('radio', { name: el.theme.dark }).first()).toBeChecked();
});
