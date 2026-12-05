/**
 * The keyboard pass: every Tab stop of every route is visibly focused and not covered, and the
 * main flows of each role work without a pointer. Data is intercepted (see support/longData.ts).
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import el from '../src/i18n/el';
import { fakeToken, serveLongData, type Role } from './support/longData';
import { open, publicRoutes, roleRoutes, themes } from './support/routes';

/** What is wrong with the focused element, or null when it is visibly focused. */
async function inspectFocus(page: Page): Promise<{ done: boolean; left?: boolean; problem: string | null }> {
  return page.evaluate(async () => {
    const node = document.activeElement as HTMLElement | null;
    if (!node || node === document.body) return { done: false, left: true, problem: null };
    if (node.dataset.kbSeen) return { done: true, problem: null };
    node.dataset.kbSeen = '1';
    // On the calendar button of a date field the browser draws its own ring, inside the shadow tree.
    if (node.matches('input[type="date"]:not(:focus)')) return { done: false, problem: null };
    const what = `${node.tagName.toLowerCase()} "${(node.getAttribute('aria-label') ?? node.textContent ?? '').trim().slice(0, 40)}" ${node.getAttribute('class')?.slice(0, 60) ?? ''}`;
    const settle = () => new Promise((done) => setTimeout(done, 250));
    // A ring may be drawn by the control itself, by a wrapper (has-/focus-within) or by a sibling.
    const painted = () => {
      const near = [
        node,
        node.parentElement,
        node.parentElement?.parentElement,
        ...(node.parentElement?.children ?? []),
      ];
      return near
        .map((n) => {
          if (!n) return '';
          const s = getComputedStyle(n);
          const outline =
            s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0 ? '' : `${s.outlineColor} ${s.outlineWidth}`;
          return [
            outline,
            s.boxShadow,
            s.borderColor,
            s.backgroundColor,
            s.color,
            s.textDecorationLine,
            s.opacity,
            s.transform,
            s.translate,
          ].join('|');
        })
        .join('#');
    };
    await settle();
    const box = node.getBoundingClientRect();
    const focused = painted();
    const onScreen = box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < window.innerWidth;
    // WCAG 2.4.11 (AA): the focused control must not be hidden entirely, so its centre and corners are sampled.
    const inset = 3;
    const hidden = [
      [0.5, 0.5],
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ].map(([fx, fy]) => {
      const x = Math.min(window.innerWidth - 1, Math.max(0, box.left + inset + fx * (box.width - 2 * inset)));
      const y = Math.min(window.innerHeight - 1, Math.max(0, box.top + inset + fy * (box.height - 2 * inset)));
      const top = document.elementFromPoint(x, y);
      const own =
        !top ||
        node.contains(top) ||
        top.contains(node) ||
        top.closest('label')?.contains(node) ||
        node.parentElement?.contains(top);
      return own ? null : top;
    });
    const covered = hidden.every(Boolean) ? hidden[0] : null;
    node.blur();
    await settle();
    const blurred = painted();
    node.focus({ preventScroll: true });
    const problem = !onScreen
      ? 'off screen'
      : focused === blurred
        ? 'no visible focus'
        : covered
          ? `covered by ${covered.tagName.toLowerCase()}.${covered.getAttribute('class')?.slice(0, 40)}`
          : null;
    return { done: false, problem: problem && `${problem}: ${what}` };
  });
}

/** Tabs from the top of the page until focus comes round again. */
async function walk(page: Page) {
  // The network can go idle before a lazy route has painted; there is nothing to tab through yet.
  await expect(page.locator('h1').first()).toBeVisible();
  const problems: string[] = [];
  let stops = 0;
  // Focus passes through the browser chrome (body) once when the walk starts partway down the page.
  let left = 0;
  while (stops < 120) {
    await page.keyboard.press('Tab');
    const result = await inspectFocus(page);
    if (result.done || (result.left && ++left > 1)) break;
    if (result.left) continue;
    stops++;
    if (result.problem) problems.push(result.problem);
  }
  expect(stops, 'tab stops').toBeGreaterThan(0);
  expect.soft(problems, 'focus problems').toEqual([]);
}

/** Reaches a control with Tab alone and checks that it shows focus. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 150; i++) {
    if (await target.evaluate((node) => node === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`not reachable with Tab: ${target}`);
}

async function activate(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

const sent = (page: Page, method: string, path: RegExp) =>
  page.waitForRequest((r) => r.method() === method && path.test(new URL(r.url()).pathname));

const visibleButton = (page: Page, name: string | RegExp) =>
  page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .filter({ visible: true })
    .first();

async function signedIn(page: Page, role: Role, path: string, theme = 'light') {
  await serveLongData(page, []);
  await open(page, path, theme, fakeToken(role));
}

for (const theme of themes) {
  test.describe(`${theme}: every tab stop is visible`, () => {
    for (const path of publicRoutes) {
      test(path, async ({ page }) => {
        // The policy pages have more than a hundred tab stops, at 250 ms each; /policies/privacy took 29.9 s.
        test.setTimeout(90_000);
        await open(page, path, theme);
        await walk(page);
      });
    }
    for (const [role, paths] of Object.entries(roleRoutes) as Array<[Role, string[]]>) {
      for (const path of paths) {
        // /account/security belongs to every role, so the title names the role.
        test(`${role} ${path}`, async ({ page }) => {
          await signedIn(page, role, path, theme);
          await walk(page);
        });
      }
    }
    test('chat thread', async ({ page }) => {
      await signedIn(page, 'CLIENT', '/client/messages?project=3', theme);
      await walk(page);
    });
  });
}

for (const role of Object.keys(roleRoutes) as Role[]) {
  const home = roleRoutes[role][0];

  test.describe(`${role} by keyboard`, () => {
    test('signs in', async ({ page }) => {
      await serveLongData(page, []);
      await page.route('**/api/login', (route) => route.fulfill({ json: { token: fakeToken(role) } }));
      await open(page, '/login', 'light');
      await tabTo(page, page.getByLabel(el.auth.username));
      await page.keyboard.type('e2e');
      await tabTo(page, page.getByLabel(el.auth.password));
      await page.keyboard.type('secret-password');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await expect(page.locator('main')).toBeFocused();
    });

    test('opens the bell and returns', async ({ page }) => {
      await signedIn(page, role, home);
      const bell = visibleButton(page, /ειδοποι/i);
      await activate(page, bell);
      const panel = page.getByRole('dialog', { name: el.app.notifications.title });
      await expect(panel).toBeVisible();
      await expect(panel).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(panel.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(bell).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(panel).toBeVisible();
      await walk(page);
      await expect(panel).toBeHidden();
    });

    test('asks the assistant and returns', async ({ page }) => {
      await signedIn(page, role, home);
      const opener = visibleButton(page, el.assistant.open);
      await activate(page, opener);
      const panel = page.getByRole('dialog');
      await expect(panel.locator('textarea:focus, input:focus')).toHaveCount(1);
      await walk(page);
      await expect(panel.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(opener).toBeFocused();
    });

    test('changes the theme', async ({ page }) => {
      await signedIn(page, role, home);
      // With unread messages the button's name also announces their number.
      const menu = visibleButton(page, new RegExp(`^${el.layout.openMenu}`));
      if (await menu.count()) await activate(page, menu);
      const group = page.getByRole('group', { name: el.theme.label }).filter({ visible: true });
      await tabTo(page, group.getByRole('radio', { name: el.theme.light }));
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(group.getByRole('radio', { name: el.theme.dark })).toBeFocused();
      expect((await inspectFocus(page)).problem).toBeNull();
    });
  });
}

for (const role of ['CLIENT', 'FREELANCER'] as const) {
  test(`${role} by keyboard: opens a conversation and sends a message`, async ({ page }) => {
    await signedIn(page, role, `/${role.toLowerCase()}/messages`);
    await page.route(/\/api\/chat\/3\/send(\?|$)/, (route) =>
      route.fulfill({
        json: { id: 99, content: 'Καλημέρα', sender: 'e2e', timestamp: '2026-11-27T11:00:00', readAt: null },
      }),
    );
    await activate(page, page.locator('button[data-thread^="3/"]'));
    await tabTo(page, page.getByLabel(el.app.messenger.inputLabel, { exact: true }));
    await page.keyboard.type('Καλημέρα');
    const request = sent(page, 'POST', /\/api\/chat\/3\/send$/);
    await page.keyboard.press('Enter');
    await request;
    await expect(page.getByLabel(el.app.messenger.inputLabel, { exact: true })).toBeFocused();
  });
}

test('ADMIN by keyboard: approves a user', async ({ page }) => {
  await signedIn(page, 'ADMIN', '/admin/users');
  await page.route('**/api/user/*/verify', (route) => route.fulfill({ json: {} }));
  const name = `${'u'.repeat(30)}0`;
  await activate(page, visibleButton(page, el.app.admin.verifyFor(name)));
  const form = page.locator('main form');
  await expect(form.locator('textarea')).toBeFocused();
  const request = sent(page, 'PUT', /\/verify$/);
  await activate(page, form.locator('button[type="submit"]'));
  await request;
});

test('CLIENT by keyboard: posts a project', async ({ page }) => {
  await signedIn(page, 'CLIENT', '/client/projects');
  await page.route('**/api/project/post', (route) => route.fulfill({ json: { id: 9 } }));
  const t = el.app.client;
  await activate(page, visibleButton(page, t.newProject));
  await expect(page.getByLabel(t.fTitle)).toBeFocused();
  await page.keyboard.type('Νέα αγγελία');
  await tabTo(page, page.getByLabel(t.fDescription));
  await page.keyboard.type('Περιγραφή της αγγελίας');
  await tabTo(page, page.getByLabel(t.fBudget));
  await page.keyboard.type('500');
  await tabTo(page, page.getByLabel(t.fDeadline));
  // A native date field takes its parts in the order of the browser locale.
  await page.keyboard.type('01012030');
  await walk(page);
  const request = sent(page, 'POST', /\/api\/project\/post$/);
  await activate(page, page.locator('main form button[type="submit"]'));
  await request;
});

test('FREELANCER by keyboard: applies to a project', async ({ page }) => {
  await signedIn(page, 'FREELANCER', '/freelancer/projects');
  await page.route('**/api/me/applications', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/projects/*/applications', (route) => route.fulfill({ json: {} }));
  await page.reload();
  await page.waitForLoadState('networkidle');
  const t = el.app.freelancer;
  await activate(page, visibleButton(page, new RegExp(`^${t.apply}`)));
  await expect(page.locator('main form textarea')).toBeFocused();
  await page.keyboard.type('Θέλω να αναλάβω την αγγελία.');
  const request = sent(page, 'POST', /\/applications$/);
  await activate(page, page.locator('main form button[type="submit"]'));
  await request;
});

test('visitor by keyboard: opens a portfolio work, moves through it and returns', async ({ page }) => {
  await serveLongData(page, []);
  await open(page, `/freelancers/${'u'.repeat(30)}`, 'light');
  const work = page.locator('section[aria-labelledby="pf-work"] li button').first();
  await activate(page, work);
  const box = page.locator('[data-slot="lightbox"]');
  await expect(box).toBeVisible();
  await expect(box.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await walk(page);
  await expect(box.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(work).toBeFocused();
});
