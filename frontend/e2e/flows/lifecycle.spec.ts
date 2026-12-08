/** One project from posting to reviews and a report, with all roles signed in at once. */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, signedIn, stamp, watch } from '../support/live';
import { send, type Account } from '../support/session';

const { admin: a, client: c, freelancer: f, messenger: m, tools, notifications: n } = el.app;
/** The bell and the other counters poll every 30 seconds when nothing is pushed. */
const LIVE = { timeout: 45_000 };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bellName = new RegExp(`^(${escape(n.open)}|${escape(n.unread(0)).replace('0', '\\d+')})$`);
const bell = (page: Page) => page.getByRole('button', { name: bellName });
const unread = async (page: Page) => Number((await bell(page).getAttribute('aria-label'))!.match(/\d+/)?.[0] ?? 0);
const rises = (page: Page, from: number) => expect.poll(() => unread(page), LIVE).toBeGreaterThan(from);

/** Accounts of this test alone: the two projects run side by side and count notifications. */
async function freshAccounts(admin: { put: (url: string, o: object) => Promise<{ ok(): boolean }> }, tag: string) {
  const make = async (kind: string, role: 'CLIENT' | 'FREELANCER'): Promise<Account> => {
    const username = `e2e_${kind}${tag}_${stamp}`;
    const password = `E2e-${stamp}-pw`;
    const body = { username, email: `${username}@example.test`, role, password };
    expect((await send('POST', '/api/register', undefined, body)).status).toBe(201);
    expect(
      (await admin.put(`/api/user/${username}/verify`, { data: { verified: true, reason: 'E2E' } })).ok(),
    ).toBeTruthy();
    return { username, password };
  };
  return {
    client: await make('cl', 'CLIENT'),
    winner: await make('fa', 'FREELANCER'),
    other: await make('fb', 'FREELANCER'),
  };
}

async function open(browser: Browser, who: Account, path: string) {
  const page = await signedIn(browser, who);
  page.setDefaultTimeout(15_000);
  const healthy = watch(page);
  await page.goto(path);
  return { page, healthy };
}

async function post(client: Page, title: string, image: Buffer) {
  await client.getByRole('button', { name: c.newProject }).click();
  await client.getByLabel(c.fTitle, { exact: true }).fill(title);
  await client.getByLabel(c.fDescription, { exact: true }).fill('Μια σελίδα παρουσίασης για μικρή επιχείρηση.');
  await client.getByLabel(c.fBudget, { exact: true }).fill('450');
  await client.getByLabel(c.fDeadline, { exact: true }).fill('2027-06-30');
  await client.locator('input[type=file]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: image });
  await client.getByRole('button', { name: c.publish }).click();
  await expect(client.getByRole('heading', { level: 3, name: title })).toBeVisible();
}

/** The card of one project or application, found by its heading. */
const card = (page: Page, title: string): Locator =>
  page.locator('article, li').filter({ has: page.getByRole('heading', { level: 3, name: title }) });

async function apply(page: Page, title: string, cv?: Buffer) {
  await page.goto('/freelancer/projects');
  await page.getByPlaceholder(f.findPlaceholder).fill(title);
  await page.getByRole('button', { name: f.apply }).click();
  await page.getByLabel(f.coverLetter).fill('Μπορώ να ξεκινήσω αμέσως.');
  if (cv)
    await page.locator('input[type=file]').setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: cv });
  await page.getByRole('button', { name: f.applySend }).dblclick();
  await expect(page.getByText(f.applyDone)).toBeVisible();
}

test('a project goes through all three roles', async ({ browser, page: blank }) => {
  test.setTimeout(480_000);
  const tag = test.info().project.name === 'flows' ? 'd' : 'm';
  const title = `E2E ${stamp} κύκλος ${tag}`;
  const refused = `E2E ${stamp} απορριπτέο ${tag}`;
  const reason = `E2E ${stamp} λείπει η περιγραφή του παραδοτέου`;

  await blank.setContent('<h1>CV</h1>');
  const image = await blank.screenshot();
  const pdf = await blank.pdf({ format: 'A4' });

  const adminApi = await api(account('admin'));
  const users = await freshAccounts(adminApi, tag);
  await adminApi.dispose();

  const admin = await open(browser, account('admin'), '/admin/dashboard');
  const client = await open(browser, users.client, '/client/projects');
  const winner = await open(browser, users.winner, '/freelancer/dashboard');
  const other = await open(browser, users.other, '/freelancer/projects');

  await test.step('the client posts and the admin decides', async () => {
    const before = await unread(admin.page);
    await post(client.page, title, image);
    await expect(card(client.page, title).getByRole('img', { name: el.app.image.alt(title) })).toBeVisible();
    await post(client.page, refused, image);
    await rises(admin.page, before);

    await admin.page.goto('/admin/projects');
    await admin.page.getByPlaceholder(a.filters.projectsPlaceholder).fill(refused);
    await admin.page.getByRole('button', { name: a.denyProjectFor(refused) }).click();
    await admin.page.getByLabel(a.reasonLabel).fill(reason);
    await admin.page.getByRole('form', { name: a.denyProject }).getByRole('button', { name: a.denyProject }).click();
    await expect(admin.page.getByText(a.saved)).toBeVisible();

    await admin.page.getByPlaceholder(a.filters.projectsPlaceholder).fill(title);
    await admin.page.getByRole('button', { name: a.approveProjectFor(title) }).click();
    await admin.page
      .getByRole('form', { name: a.approveProject })
      .getByRole('button', { name: a.approveProject })
      .click();
    await expect(card(admin.page, title).getByText(el.app.status.APPROVED)).toBeVisible();

    await client.page.reload();
    await expect(card(client.page, refused).getByText(reason)).toBeVisible();
  });

  await test.step('two freelancers apply', async () => {
    const before = await unread(client.page);
    await apply(winner.page, title, pdf);
    await apply(other.page, title);
    await rises(client.page, before);
  });

  const question = 'Πότε μπορείτε να ξεκινήσετε;';
  const answer = 'Από αύριο το πρωί.';
  const markup = '<img src=x onerror="window.__pwned=1">';
  await test.step('the client talks to one applicant before hiring', async () => {
    await winner.page.goto('/freelancer/applications');
    await expect(card(winner.page, title)).toBeVisible();
    await expect(winner.page.getByRole('link', { name: m.openChatAbout(title) })).toHaveCount(0);

    await client.page.goto('/client/applications');
    await client.page.getByRole('link', { name: m.openChatWith(users.winner.username, title) }).click();
    const input = client.page.getByRole('textbox', { name: m.inputLabel, exact: true });
    await input.fill(question);
    await input.press('Enter');
    await expect(client.page.getByRole('group', { name: m.title }).getByText(question)).toBeVisible();

    await winner.page.reload();
    await winner.page.getByRole('link', { name: m.openChatAbout(title) }).click();
    await expect(winner.page.getByRole('group', { name: m.title }).getByText(question)).toBeVisible();
    const reply = winner.page.getByRole('textbox', { name: m.inputLabel, exact: true });
    await reply.fill(answer);
    await reply.press('Enter');
    // Pushed into the client's open conversation.
    await expect(client.page.getByRole('group', { name: m.title }).getByText(answer)).toBeVisible(LIVE);

    // The other applicant has no conversation.
    await other.page.goto('/freelancer/applications');
    await expect(card(other.page, title)).toBeVisible();
    await expect(other.page.getByRole('link', { name: m.openChatAbout(title) })).toHaveCount(0);
  });

  await test.step('one of them is chosen', async () => {
    await client.page.goto('/client/applications');
    const accept = client.page.getByRole('button', { name: c.approveFor(users.winner.username, title) });
    await expect(accept).toHaveCount(1);
    const saved = client.page.waitForEvent('download');
    await client.page
      .getByRole('button', { name: el.app.cv.downloadFor(`${users.winner.username}, «${title}»`) })
      .click();
    const bytes = await (await saved).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of bytes) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).subarray(0, 4).toString()).toBe('%PDF');

    await accept.click();
    await expect(client.page.getByRole('button', { name: c.approveFor(users.other.username, title) })).toHaveCount(0);

    await other.page.goto('/freelancer/applications');
    await expect(card(other.page, title).getByText(el.app.status.REJECTED)).toBeVisible();
    await bell(other.page).click();
    await expect(other.page.getByRole('dialog').getByText(n.types.APPLICATION_REJECTED)).toBeVisible();
    await other.page.keyboard.press('Escape');
  });

  await test.step('they chat in real time', async () => {
    const badge = winner.page.getByRole('navigation', { name: el.layout.mainNav }).getByText(m.unread(1));
    await winner.page.goto('/freelancer/dashboard');
    await client.page.getByRole('link', { name: m.openChatWith(users.winner.username, title) }).click();
    // Hiring keeps the same conversation and its history.
    await expect(client.page.getByRole('group', { name: m.title }).getByText(answer)).toBeVisible();
    const input = client.page.getByRole('textbox', { name: m.inputLabel, exact: true });
    await input.fill('Καλησπέρα, ξεκινάμε;');
    await input.press('Enter');
    // On a phone the navigation, and the counter in it, sit behind the menu button.
    const menu = winner.page.getByRole('button', { name: el.layout.openMenu });
    if (await menu.isVisible()) await menu.click();
    await expect(badge).toBeVisible(LIVE);

    await winner.page.goto('/freelancer/messages');
    await winner.page.getByRole('button', { name: new RegExp(escape(title)) }).click();
    const incoming = winner.page.getByRole('group', { name: m.title });
    await expect(incoming.getByText('Καλησπέρα, ξεκινάμε;')).toBeVisible();
    await expect(badge).toHaveCount(0);
    const sent = client.page
      .getByRole('group', { name: m.title })
      .getByRole('listitem')
      .filter({ hasText: 'Καλησπέρα, ξεκινάμε;' });
    await expect(sent.getByLabel(m.read)).toBeVisible();

    await input.fill(markup);
    await input.press('Enter');
    // Received on the open conversation, without a reload, and only as text.
    await expect(incoming.getByText(markup)).toBeVisible();
    await expect(incoming.locator('img')).toHaveCount(0);
    expect(await winner.page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
    await expect(input).toHaveValue('');
    await client.page.reload();
    await expect(client.page.getByRole('group', { name: m.title }).getByText(markup)).toHaveCount(1);
  });

  await test.step('notifications are read one by one and all together', async () => {
    await winner.page.goto('/freelancer/dashboard');
    await expect.poll(() => unread(winner.page), LIVE).toBeGreaterThan(1);
    const before = await unread(winner.page);
    await bell(winner.page).click();
    await winner.page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(escape(n.types.APPLICATION_ACCEPTED)) })
      .click();
    await expect(winner.page).toHaveURL(/\/freelancer\/applications$/);
    await expect.poll(() => unread(winner.page)).toBe(before - 1);
    await bell(winner.page).click();
    await winner.page.getByRole('button', { name: n.markAll }).click();
    await expect.poll(() => unread(winner.page)).toBe(0);
    await winner.page.keyboard.press('Escape');
  });

  await test.step('the work is completed and both sides review it', async () => {
    const comment = { client: `E2E ${stamp} άψογη δουλειά ${tag}`, winner: `E2E ${stamp} καθαρές οδηγίες ${tag}` };
    await winner.page.goto('/freelancer/work');
    await card(winner.page, title).getByRole('button', { name: f.complete }).click();
    await expect(winner.page.getByText(f.completeDone)).toBeVisible();

    for (const [who, page, path] of [
      ['client', client.page, '/client/projects'],
      ['winner', winner.page, '/freelancer/work'],
    ] as const) {
      await page.goto(path);
      const own = card(page, title);
      await own.getByRole('button', { name: tools.review, exact: true }).click();
      await own.getByLabel(tools.comment).fill(comment[who]);
      await own.getByRole('button', { name: tools.reviewSend }).dblclick();
      await expect(own.getByText(tools.reviewDone)).toBeVisible();
    }

    await blank.goto(`/freelancers/${users.winner.username}`);
    // A freelancer without a profile has no public page yet.
    const profile = await api(users.winner);
    const saved = await profile.put('/api/me/profile', { data: { displayName: `E2E ${stamp} νικητής ${tag}` } });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    await profile.dispose();
    await blank.reload();
    await expect(blank.getByText(comment.client)).toHaveCount(1);
  });

  await test.step('the client reports and the admin answers', async () => {
    const complaint = `E2E ${stamp} καθυστέρηση στην παράδοση ${tag}`;
    const answer = `E2E ${stamp} το εξετάσαμε ${tag}`;
    const own = card(client.page, title);
    await client.page.goto('/client/projects');
    await own.getByRole('button', { name: tools.report, exact: true }).click();
    await own.getByLabel(tools.reason).fill(complaint);
    await own.getByRole('button', { name: tools.reportSend }).click();
    await expect(own.getByText(tools.reportDone)).toBeVisible();
    const before = await unread(client.page);

    await admin.page.goto('/admin/reports');
    await admin.page.getByPlaceholder(a.filters.reportsPlaceholder).fill(complaint);
    const report = admin.page.getByRole('form', { name: title });
    // While the report is open the admin reads that conversation, as text only.
    const reportCard = admin.page.getByRole('listitem').filter({ has: report });
    await reportCard.getByRole('button', { name: a.chat.show }).click();
    const transcript = admin.page.getByRole('region', { name: a.chat.title(users.winner.username) });
    await expect(transcript.getByText(question)).toBeVisible();
    await expect(transcript.getByText(markup)).toBeVisible();
    await expect(transcript.locator('img')).toHaveCount(0);
    await expect(transcript.getByRole('textbox')).toHaveCount(0);

    await report.getByLabel(a.reportStatusFor(title)).selectOption('RESOLVED');
    await report.getByLabel(a.response).fill(answer);
    await report.getByLabel(a.reporterReply).fill(`Ευχαριστούμε, το εξετάσαμε. ${answer}`);
    await report.getByRole('button', { name: el.app.save }).click();
    await expect(report.getByText(a.saved)).toBeVisible();
    // A closed report gives no access any more.
    await expect(transcript).toHaveCount(0);
    await expect(reportCard.getByRole('button', { name: new RegExp(`${a.chat.show}|${a.chat.hide}`) })).toHaveCount(0);

    await rises(client.page, before);
    await bell(client.page).click();
    await expect(client.page.getByRole('dialog').getByText(n.types.REPORT_STATUS_CHANGED).first()).toBeVisible();
  });

  for (const role of [admin, client, winner, other]) {
    role.healthy();
    await role.page.context().close();
  }
});
