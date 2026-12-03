/**
 * Files in a conversation, a report filed from it and the email about an unread message, on the real stack.
 * The backend must run with APP_CHAT_UNREAD_EMAIL_DELAY=PT5S and APP_CHAT_UNREAD_EMAIL_CRON="*\/5 * * * * *".
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIResponse, type Page } from '@playwright/test';
import el from '../../src/i18n/el';
import { account, api, freshAccount, signedIn, stamp, watch } from '../support/live';
import { latestMailTo } from '../support/mailhog';
import type { Account } from '../support/session';

const { admin: a, messenger: m, tools, emailSettings: mail } = el.app;
const SUBJECT = 'Έχεις αδιάβαστο μήνυμα στο ErgoHub';

// Owner decision D1: orange stays as in v2 (same list as a11y.spec.ts).
const orange = ['#ffffff on #ff6b35', '#ff6b35 on #f3f0ea', '#ff6b35 on #ffffff'];

/** axe in both themes, no sideways scrolling at 320px, and a screenshot when E2E_SHOTS names a folder. */
async function checkState(page: Page, name: string) {
  const shots = process.env.E2E_SHOTS;
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
  for (const dark of [false, true]) {
    await page.evaluate((on) => document.documentElement.classList.toggle('dark', on), dark);
    await page.waitForTimeout(900);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const found = violations.flatMap((v) =>
      v.nodes.flatMap((node) => {
        const data = node.any[0]?.data as { fgColor?: string; bgColor?: string } | undefined;
        const pair = v.id === 'color-contrast' ? `${data?.fgColor} on ${data?.bgColor}` : '';
        return orange.includes(pair) ? [] : [`${v.id} ${pair} ${node.target.join(' ')}`];
      }),
    );
    expect.soft(found, `${name} ${dark ? 'dark' : 'light'}`).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect.soft(overflow, `${name} at 320px`).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/${name}-320.png` });
  await page.setViewportSize(size);
}

async function ok(response: Promise<APIResponse>) {
  const res = await response;
  expect(res.ok(), `${res.url()} ${res.status()}`).toBeTruthy();
  return res.json();
}

/** One project of a fresh client, assigned to a fresh freelancer, set up through the API. */
async function assignedProject(client: Account, freelancer: Account, title: string) {
  const [asClient, asFreelancer, asAdmin] = await Promise.all([api(client), api(freelancer), api(account('admin'))]);
  const project = await ok(
    asClient.post('/api/project/post', {
      data: { title, description: 'Σελίδα παρουσίασης για μικρή επιχείρηση.', budget: 450, deadline: '2027-06-30' },
    }),
  );
  await ok(asAdmin.put(`/api/project/${project.id}/approve`, { data: { reason: 'E2E' } }));
  const application = await ok(
    asFreelancer.post(`/api/projects/${project.id}/applications`, { data: { coverLetter: 'Ξεκινώ αμέσως.' } }),
  );
  await ok(asClient.put(`/api/application/${application.id}/approve`));
  await Promise.all([asClient.dispose(), asFreelancer.dispose(), asAdmin.dispose()]);
  return project.id as number;
}

test('files, a report from the conversation and the unread email', async ({ browser, page: blank }) => {
  test.setTimeout(240_000);
  const title = `E2E ${stamp} συνημμένα`;
  const client = await freshAccount('chatcl', 'CLIENT');
  const freelancer = await freshAccount('chatfr', 'FREELANCER');
  const id = await assignedProject(client, freelancer, title);

  await blank.setContent('<h1>Προσφορά</h1>');
  const png = await blank.screenshot({ clip: { x: 0, y: 0, width: 600, height: 300 } });
  const pdf = await blank.pdf({ format: 'A4' });

  const sender = await signedIn(browser, client);
  const senderHealthy = watch(sender);
  await sender.goto(`/client/messages?project=${id}&freelancer=${freelancer.username}`);
  const outgoing = sender.getByRole('group', { name: m.title });
  const picker = sender.getByTestId('chat-file');

  await test.step('the client sends a PDF and an image', async () => {
    await picker.setInputFiles({ name: 'brief.pdf', mimeType: 'application/pdf', buffer: pdf });
    await checkState(sender, 'chat-file-chosen');
    await sender.getByRole('button', { name: m.send, exact: true }).click();
    await expect(outgoing.getByRole('button', { name: m.downloadFile('brief.pdf') })).toBeVisible();
    await picker.setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: png });
    await sender.getByRole('button', { name: m.send, exact: true }).click();
    await expect(outgoing.getByRole('img', { name: 'sketch.png' })).toBeVisible();
    await checkState(sender, 'chat-files-sent');
  });

  await test.step('the freelancer, who has not read them, gets one email', async () => {
    const address = `${freelancer.username}@example.test`;
    await expect.poll(async () => (await latestMailTo(address)).subject, { timeout: 40_000 }).toBe(SUBJECT);
    const { body } = await latestMailTo(address);
    expect(body).toContain(`/freelancer/messages?project=${id}&freelancer=${freelancer.username}`);
    expect(body).toContain(title);
    expect(body).not.toContain('brief.pdf');
  });

  const receiver = await signedIn(browser, freelancer);
  const receiverHealthy = watch(receiver);

  await test.step('the freelancer downloads the file', async () => {
    await receiver.goto(`/freelancer/messages?project=${id}&freelancer=${freelancer.username}`);
    const incoming = receiver.getByRole('group', { name: m.title });
    await expect(incoming.getByRole('img', { name: 'sketch.png' })).toBeVisible();
    const download = receiver.waitForEvent('download');
    await incoming.getByRole('button', { name: m.downloadFile('brief.pdf') }).click();
    const chunks: Buffer[] = [];
    for await (const chunk of await (await download).createReadStream()) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).equals(pdf)).toBe(true);
    await checkState(receiver, 'chat-files-received');
  });

  const complaint = `E2E ${stamp} το αρχείο δεν είναι αυτό που ζητήσαμε`;
  await test.step('the freelancer reports from the conversation', async () => {
    await receiver.getByRole('button', { name: m.actions }).click();
    await receiver.getByRole('menuitem', { name: m.report }).click();
    const dialog = receiver.getByRole('dialog');
    await dialog.getByLabel(tools.reason).fill(complaint);
    await checkState(receiver, 'chat-report-dialog');
    await dialog.getByRole('button', { name: tools.reportSend }).click();
    await expect(receiver.getByText(tools.reportDone)).toBeVisible();
  });

  await test.step('the admin opens the file from the report', async () => {
    const admin = await signedIn(browser, account('admin'));
    const healthy = watch(admin);
    await admin.goto('/admin/reports');
    await admin.getByPlaceholder(a.filters.reportsPlaceholder).fill(complaint);
    await admin.getByRole('button', { name: a.chat.show }).click();
    const transcript = admin.getByRole('region', { name: a.chat.title(freelancer.username) });
    const download = admin.waitForEvent('download');
    await transcript.getByRole('button', { name: m.downloadFile('brief.pdf') }).click();
    expect((await download).suggestedFilename()).toBe('brief.pdf');
    await checkState(admin, 'admin-report-files');
    healthy();
    await admin.context().close();
  });

  await test.step('the freelancer switches the emails off', async () => {
    await receiver.goto('/freelancer/profile');
    const toggle = receiver.getByRole('switch', { name: mail.chatSwitch });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    const saved = receiver.waitForResponse((r) => r.url().includes('/api/me/notification-settings') && r.ok());
    await toggle.click();
    await saved;
    await receiver.reload();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.scrollIntoViewIfNeeded();
    await checkState(receiver, 'profile-email-setting');
  });

  senderHealthy();
  receiverHealthy();
  await sender.context().close();
  await receiver.context().close();
});
