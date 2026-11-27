/** Editing a profile, a portfolio and a project, and finding them again in the admin lists. */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, signedIn, stamp, watch } from '../support/live';
import { send, type Account } from '../support/session';

const { admin: a, client: c, profile: p } = el.app;
const tag = () => (test.info().project.name === 'flows' ? 'd' : 'm');

async function freshAccount(kind: string, role: 'CLIENT' | 'FREELANCER'): Promise<Account> {
  const username = `e2e_${kind}${tag()}_${stamp}`;
  const password = `E2e-${stamp}-pw`;
  const body = { username, email: `${username}@example.test`, role, password };
  expect((await send('POST', '/api/register', undefined, body)).status).toBe(201);
  const admin = await api(account('admin'));
  expect((await admin.put(`/api/user/${username}/verify`, { data: { verified: true, reason: 'E2E' } })).ok()).toBeTruthy();
  await admin.dispose();
  return { username, password };
}

/** A real PNG of a solid colour, so a replaced image is a different file. */
async function picture(page: Page, colour: string) {
  await page.setViewportSize({ width: 320, height: 180 });
  await page.setContent(`<body style="margin:0;background:${colour}">`);
  return { name: `${colour}.png`, mimeType: 'image/png', buffer: await page.screenshot() };
}

test('a freelancer profile and portfolio show publicly as they are edited', async ({ browser, page: visitor }) => {
  test.setTimeout(180_000);
  const who = await freshAccount('pf', 'FREELANCER');
  const name = `E2E ${stamp} δημιουργός ${tag()}`;
  const first = `E2E ${stamp} αφίσα ${tag()}`;
  const renamed = `E2E ${stamp} αφίσα συναυλίας ${tag()}`;
  const green = await picture(visitor, 'green');
  await visitor.setViewportSize({ width: 1280, height: 900 });

  const page = await signedIn(browser, who);
  page.setDefaultTimeout(15_000);
  const healthy = watch(page);
  const publicPage = () => visitor.goto(`/freelancers/${who.username}`);
  await page.goto('/freelancer/profile');

  await page.getByLabel(p.displayName).fill(name);
  await page.getByLabel(p.jobTitle).fill('Γραφίστας');
  await page.getByLabel(p.city, { exact: true }).fill('Πάτρα');
  await page.getByRole('form', { name: p.details }).getByRole('button', { name: el.app.save }).click();
  await expect(page.getByText(p.saved)).toBeVisible();
  await page.locator('input[type=file][aria-label]').first().setInputFiles(green);
  await expect(page.getByText(p.avatarDone)).toBeVisible();

  await publicPage();
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByText('Γραφίστας').first()).toBeVisible();
  const publicProfile = await (await visitor.request.get(`/api/public/freelancers/${who.username}`)).json();
  expect(publicProfile.avatarUrl).toBeTruthy();
  await expect(visitor.locator(`main img[src$="${publicProfile.avatarUrl}"]`).first()).toBeVisible();

  await page.getByRole('button', { name: p.addWork }).click();
  const add = page.getByRole('form', { name: p.addWork });
  await add.getByLabel(p.workTitle).fill(first);
  await add.getByLabel(p.workImage).setInputFiles(green);
  await add.getByRole('button', { name: el.app.save }).click();
  await expect(page.getByText(p.workSaved)).toBeVisible();
  await publicPage();
  await expect(visitor.getByRole('button', { name: first, exact: true })).toBeVisible();

  const work = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: first }) });
  await work.getByRole('button', { name: el.app.edit }).click();
  const edit = page.getByRole('form', { name: p.editWork });
  await edit.getByLabel(p.workTitle).fill(renamed);
  await edit.getByRole('button', { name: el.app.save }).click();
  await expect(page.getByRole('heading', { name: renamed })).toBeVisible();
  await publicPage();
  await expect(visitor.getByRole('button', { name: renamed, exact: true })).toBeVisible();
  await expect(visitor.getByRole('button', { name: first, exact: true })).toHaveCount(0);

  page.once('dialog', (d) => d.accept());
  await page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: renamed }) })
    .getByRole('button', { name: el.app.delete })
    .click();
  await expect(page.getByText(p.workDeleted)).toBeVisible();
  await publicPage();
  await expect(visitor.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(visitor.getByRole('button', { name: renamed, exact: true })).toHaveCount(0);
  healthy();
  await page.context().close();
});

test('a client edits the avatar, a project and its image, and deletes it', async ({ browser, page: blank }) => {
  test.setTimeout(180_000);
  const who = await freshAccount('ed', 'CLIENT');
  const title = `E2E ${stamp} κατάλογος ${tag()}`;
  const renamed = `E2E ${stamp} νέος κατάλογος ${tag()}`;
  const green = await picture(blank, 'green');
  const blue = await picture(blank, 'blue');
  const own = await api(who);
  const created = await own.post('/api/project/post', {
    data: { title, description: 'Κατάλογος προϊόντων', budget: 200, deadline: '2027-06-30' },
  });
  expect(created.ok(), await created.text()).toBeTruthy();

  const page = await signedIn(browser, who);
  page.setDefaultTimeout(15_000);
  const healthy = watch(page);

  await page.goto('/client/profile');
  const avatar = page.getByRole('main').locator('img');
  await page.locator('input[type=file]').setInputFiles(green);
  await expect(page.getByText(c.profile.avatarDone)).toBeVisible();
  await expect(avatar.first()).toBeVisible();
  await page.getByRole('button', { name: c.profile.avatarRemove }).click();
  await expect(page.getByText(c.profile.avatarRemoved)).toBeVisible();
  await expect(avatar).toHaveCount(0);

  await page.goto('/client/projects');
  const card = (name: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { level: 3, name }) });
  const form = page.getByRole('form', { name: c.editProject });
  const editAndSave = async (name: string, change: () => Promise<void>) => {
    await card(name).getByRole('button', { name: el.app.edit }).click();
    await change();
    await form.getByRole('button', { name: el.app.save }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByText(c.saved)).toBeVisible();
  };
  const cover = card(renamed).getByRole('img', { name: el.app.image.alt(renamed) });

  await editAndSave(title, () => form.getByLabel(c.fTitle, { exact: true }).fill(renamed));
  await editAndSave(renamed, () => form.locator('input[type=file]').setInputFiles(green));
  await expect(cover).toBeVisible();
  const before = await cover.getAttribute('src');
  await editAndSave(renamed, () => form.locator('input[type=file]').setInputFiles(blue));
  await expect(cover).not.toHaveAttribute('src', before!);
  await editAndSave(renamed, () => form.getByRole('button', { name: c.imageRemove }).click());
  await expect(cover).toHaveCount(0);

  const remove = card(renamed).getByRole('button', { name: el.app.delete });
  page.once('dialog', (d) => d.dismiss());
  await remove.click();
  await expect(card(renamed)).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await remove.click();
  await expect(page.getByText(c.deleted)).toBeVisible();
  await expect(card(renamed)).toHaveCount(0);
  expect(await (await own.get('/api/project/my-projects')).json()).toEqual([]);
  await own.dispose();
  healthy();
  await page.context().close();
});

const json = async <T>(from: APIRequestContext, url: string) => (await (await from.get(url)).json()) as T;

test('the admin lists search, filter and page, and the dashboard matches the API', async ({ browser }) => {
  test.setTimeout(180_000);
  const who = await freshAccount('ls', 'CLIENT');
  const title = `E2E ${stamp} αναζήτηση ${tag()}`;
  const own = await api(who);
  expect(
    (await own.post('/api/project/post', { data: { title, description: 'Λίστα', budget: 90, deadline: '2027-06-30' } })).ok(),
  ).toBeTruthy();
  await own.dispose();
  const admin = await api(account('admin'));
  const page = await signedIn(browser, account('admin'));
  page.setDefaultTimeout(15_000);
  const healthy = watch(page);
  const f = a.filters;
  const search = page.getByRole('searchbox');
  const count = page.getByRole('status').filter({ hasText: /\d/ }).first();
  const shown = async () => ((await count.textContent())!.match(/\d+/g) ?? []).map(Number);
  /** The counter reads «12 συνολικά» unfiltered and «1 από 12» filtered. */
  const matches = (n: number) => expect.poll(async () => (await shown())[0]).toBe(n);

  /** On a long list the pager moves forward and back; a search brings it down to the match. */
  const pager = async (size: number) => {
    await expect(count).toBeVisible();
    const [total] = await shown();
    const nav = page.getByRole('navigation', { name: el.app.pager.nav });
    if (total <= size) return expect(nav).toHaveCount(0);
    const pages = Math.ceil(total / size);
    await expect(nav.getByText(el.app.pager.page(1, pages))).toBeVisible();
    await nav.getByRole('button', { name: el.app.pager.next }).click();
    await expect(nav.getByText(el.app.pager.page(2, pages))).toBeVisible();
    await nav.getByRole('button', { name: el.app.pager.prev }).click();
    await expect(nav.getByText(el.app.pager.page(1, pages))).toBeVisible();
  };

  await page.goto('/admin/users');
  await pager(20);
  await search.fill(who.username);
  await matches(1);
  await page.getByRole('combobox', { name: f.role }).selectOption('FREELANCER');
  await expect(page.getByText(f.noMatches)).toBeVisible();
  await page.getByRole('combobox', { name: f.role }).selectOption('CLIENT');
  await page.getByRole('combobox', { name: f.verified }).selectOption('no');
  await expect(page.getByText(f.noMatches)).toBeVisible();
  await page.getByRole('combobox', { name: f.verified }).selectOption('yes');
  await expect(page.getByText(`${who.username}@example.test`)).toBeVisible();

  await page.goto('/admin/projects');
  await pager(20);
  await search.fill(title);
  await matches(1);
  await page.getByRole('combobox', { name: f.status }).first().selectOption('COMPLETED');
  await expect(page.getByText(f.noMatches)).toBeVisible();
  await page.getByRole('combobox', { name: f.status }).first().selectOption('PENDING');
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.goto('/admin/reports');
  const reports = await json<{ projectTitle: string; status: string; description: string }[]>(admin, '/api/report');
  if (reports.length) {
    await pager(12);
    const one = reports[0];
    await search.fill(one.description);
    await expect(page.getByRole('form', { name: one.projectTitle }).first()).toBeVisible();
    await page.getByRole('combobox', { name: f.status }).first().selectOption(one.status);
    await expect(page.getByRole('form', { name: one.projectTitle }).first()).toBeVisible();
    await search.fill(`E2E ${stamp} καμία τέτοια αναφορά`);
    await expect(page.getByText(f.noMatches)).toBeVisible();
  }

  type Stats = Record<'totalUsers' | 'pendingUsers' | 'totalProjects' | 'openReports' | 'reviews', number>;
  const cards = [
    ['totalUsers', el.app.admin.stats.users, '/admin/users'],
    ['pendingUsers', el.app.admin.stats.pending, '/admin/users?verified=no'],
    ['totalProjects', el.app.admin.stats.projects, '/admin/projects'],
    ['openReports', el.app.admin.stats.openReports, '/admin/reports'],
  ] as const;
  const stat = (label: string) => page.getByRole('main').getByText(label, { exact: true }).locator('xpath=..');
  // Other tests create records meanwhile, so both sides are read again until they describe the same moment.
  await expect(async () => {
    await page.goto('/admin/dashboard');
    for (const [key, label] of [...cards, ['reviews', el.app.admin.stats.reviews]] as const) {
      const expected = (await json<Stats>(admin, '/api/admin/stats'))[key];
      await expect(stat(label).locator('span').nth(1)).toHaveText(String(expected), { timeout: 3_000 });
    }
  }).toPass({ timeout: 60_000 });
  for (const [, label, to] of cards) {
    await page.goto('/admin/dashboard');
    await stat(label).click();
    await expect(page).toHaveURL(new RegExp(`${to.replace('?', '\\?')}$`));
  }
  await admin.dispose();
  healthy();
  await page.context().close();
});
