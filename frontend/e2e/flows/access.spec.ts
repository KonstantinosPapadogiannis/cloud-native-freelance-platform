/** What each role is refused, in the browser and by the API, and what the assistant shows it. */
import { expect, test, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, freshAccount, signedIn, stamp, watch, type Account } from '../support/live';
import { base } from '../support/session';

const routes = {
  admin: ['dashboard', 'users', 'projects', 'reports'],
  client: ['dashboard', 'projects', 'applications', 'messages', 'profile'],
  freelancer: ['dashboard', 'projects', 'applications', 'work', 'messages', 'profile'],
};
const paths = (role: keyof typeof routes) => routes[role].map((r) => `/${role}/${r}`);

test('a signed-out visitor is sent to sign in from every role page', async ({ page }) => {
  for (const path of (['admin', 'client', 'freelancer'] as const).flatMap(paths)) {
    await page.goto(path);
    await expect(page, path).toHaveURL(`${base}/login`);
  }
});

test('other roles and outsiders get neither the pages nor the data', async ({ browser }) => {
  test.setTimeout(180_000);
  const secret = `E2E ${stamp} εμπιστευτικό μήνυμα`;
  const title = `E2E ${stamp} κλειστό project`;
  const owner = await freshAccount('ow', 'CLIENT');
  const worker = await freshAccount('wk', 'FREELANCER');
  const otherClient = await freshAccount('oc', 'CLIENT');
  const otherFreelancer = await freshAccount('of', 'FREELANCER');
  const [admin, own, work, strangerC, strangerF] = await Promise.all(
    [account('admin'), owner, worker, otherClient, otherFreelancer].map(api),
  );

  const created = await own.post('/api/project/post', {
    data: { title, description: 'Δοκιμή δικαιωμάτων', budget: 150, deadline: '2027-06-30' },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const id = (await created.json()).id as number;
  expect((await admin.put(`/api/project/${id}/approve`, { data: { reason: 'E2E' } })).ok()).toBeTruthy();
  expect(
    (await work.post(`/api/projects/${id}/applications`, { data: { coverLetter: 'Καλησπέρα' } })).ok(),
  ).toBeTruthy();
  const mine = (await (await own.get('/api/me/project-applications')).json()) as { id: number; projectTitle: string }[];
  const application = mine.find((a) => a.projectTitle === title)!.id;

  const refused = async (label: string, response: Promise<{ status(): number }>) =>
    expect((await response).status(), label).toBe(403);
  const pending = await own.post('/api/project/post', {
    data: { title: `${title} β`, description: 'Σε αναμονή', budget: 50, deadline: '2027-06-30' },
  });
  const waiting = (await pending.json()).id as number;
  for (const [who, caller] of [
    ['client', own],
    ['freelancer', work],
  ] as const) {
    await refused(
      `${who} approves a project`,
      caller.put(`/api/project/${waiting}/approve`, { data: { reason: 'E2E' } }),
    );
    await refused(
      `${who} verifies a user`,
      caller.put(`/api/user/${otherClient.username}/verify`, { data: { verified: false, reason: 'E2E' } }),
    );
  }
  await refused('freelancer accepts an application', work.put(`/api/application/${application}/approve`));
  await refused('another client accepts it', strangerC.put(`/api/application/${application}/approve`));

  expect((await own.put(`/api/application/${application}/approve`)).ok()).toBeTruthy();
  expect((await own.post(`/api/chat/${id}/send`, { data: { content: secret } })).ok()).toBeTruthy();
  for (const [who, caller] of [
    ['another client', strangerC],
    ['another freelancer', strangerF],
    ['admin', admin],
  ] as const) {
    await refused(`${who} reads the chat`, caller.get(`/api/chat/${id}/messages`));
    await refused(`${who} writes in the chat`, caller.post(`/api/chat/${id}/send`, { data: { content: 'E2E' } }));
  }

  /** Every API answer a page receives, searched for what is not its user's to see. */
  const visit = async (who: Account, targets: string[], landsOn: (path: string) => string) => {
    const page = await signedIn(browser, who);
    page.setDefaultTimeout(15_000);
    const healthy = watch(page);
    const leaks: string[] = [];
    const reading: Promise<unknown>[] = [];
    page.on('response', (r) => {
      const { pathname } = new URL(r.url());
      if (!pathname.startsWith('/api/') || pathname.startsWith('/api/public/')) return;
      reading.push(
        r.text().then(
          (body) =>
            [secret, title, owner.username, worker.username].some((s) => body.includes(s)) && leaks.push(pathname),
          () => undefined,
        ),
      );
    });
    for (const path of targets) {
      await page.goto(path);
      await expect(page, `${who.username} on ${path}`).toHaveURL(`${base}${landsOn(path)}`);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await expect(page.getByText(secret)).toHaveCount(0);
    }
    await Promise.all(reading);
    expect(leaks, who.username).toEqual([]);
    healthy();
    await page.context().close();
  };
  await visit(otherClient, [...paths('admin'), ...paths('freelancer')], () => '/');
  await visit(otherFreelancer, [...paths('admin'), ...paths('client')], () => '/');
  for (const [who, role] of [
    [otherClient, 'client'],
    [otherFreelancer, 'freelancer'],
  ] as const) {
    const link = `/${role}/messages?project=${id}`;
    await visit(who, [link], () => link);
    const page = await signedIn(browser, who);
    await page.goto(link);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('textbox', { name: el.app.messenger.inputLabel })).toHaveCount(0);
    await page.context().close();
  }
  await Promise.all([admin, own, work, strangerC, strangerF].map((c) => c.dispose()));
});

const a = el.assistant;
const panel = (page: Page) => page.getByRole('dialog', { name: a.title });

test('the assistant opens with the suggestions of the role and closes', async ({ browser }) => {
  for (const role of ['admin', 'client', 'freelancer'] as const) {
    const page = await signedIn(browser, account(role));
    page.setDefaultTimeout(15_000);
    const healthy = watch(page);
    await page.goto(`/${role}/dashboard`);
    await page.getByRole('button', { name: a.open }).click();
    // A conversation left from an earlier visit is opened again; suggestions belong to a new one.
    const suggestion = panel(page).getByRole('button', { name: a.suggestions[role.toUpperCase() as 'ADMIN'][0] });
    const fresh = panel(page).getByRole('button', { name: a.newChat });
    await expect(suggestion.or(fresh).first()).toBeVisible();
    if (await fresh.isVisible()) await fresh.click();
    for (const text of a.suggestions[role.toUpperCase() as 'ADMIN']) {
      await expect(panel(page).getByRole('button', { name: text })).toBeVisible();
    }
    await panel(page).getByRole('button', { name: a.close }).click();
    await expect(panel(page)).toBeHidden();
    healthy();
    await page.context().close();
  }
});

test('one question to the assistant answers with my project and writes nothing', async ({ browser }) => {
  test.skip(process.env.E2E_ASSISTANT !== '1', 'asks the real model: E2E_ASSISTANT=1');
  test.setTimeout(240_000);
  const owner = await freshAccount('as', 'CLIENT');
  const title = `E2E ${stamp} ανακαίνιση λογοτύπου`;
  const own = await api(owner);
  expect(
    (
      await own.post('/api/project/post', {
        data: { title, description: 'Νέο λογότυπο', budget: 250, deadline: '2027-06-30' },
      })
    ).ok(),
  ).toBeTruthy();
  const records = async () => ({
    projects: await (await own.get('/api/project/my-projects')).json(),
    applications: await (await own.get('/api/me/project-applications')).json(),
  });
  const before = await records();

  const page = await signedIn(browser, owner);
  const healthy = watch(page);
  await page.goto('/client/dashboard');
  await page.getByRole('button', { name: a.open }).click();
  await panel(page).getByRole('textbox', { name: a.inputLabel }).fill('Ποια είναι τα project μου;');
  await panel(page).getByRole('button', { name: a.send }).click();
  await expect(panel(page).getByRole('log').getByText(title).first()).toBeVisible({ timeout: 180_000 });
  await expect(panel(page).getByRole('button', { name: a.stop })).toHaveCount(0, { timeout: 60_000 });
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
  await expect(panel(page).getByText(a.confirm.heading)).toHaveCount(0);
  expect(await records()).toEqual(before);
  await own.dispose();
  healthy();
  await page.context().close();
});
