/**
 * axe (WCAG 2.2 AA) on every route and its overlays, in both themes.
 *
 * Public routes run against the real backend. Role routes run with intercepted data, and against
 * real accounts when global setup could create them or was given some (see responsive.spec.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import el from '../src/i18n/el';
import { fakeToken, serveLongData, type Role } from './support/longData';
import { interceptedPublicRoutes, open, publicRoutes, roleRoutes, themes } from './support/routes';

type Theme = (typeof themes)[number];

const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

// Owner decision D1: orange stays as in v2. These text/background pairs are the only exceptions.
const orangeExceptions: Record<Theme, string[]> = {
  light: ['#ffffff on #ff6b35', '#ff6b35 on #f3f0ea', '#ff6b35 on #ffffff'],
  dark: ['#ffffff on #ff6b35'],
};

type ContrastData = { fgColor?: string; bgColor?: string };

/** Scrolls through the page so that sections revealed on scroll are painted before axe looks. */
async function reveal(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((done) => setTimeout(done, 60));
    }
    window.scrollTo(0, 0);
  });
}

async function expectNoViolations(page: Page, theme: Theme, where: string) {
  // Entrance animations fade text in; a half-faded colour is not the colour the reader gets.
  await page.waitForTimeout(900);
  const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
  const found = violations.flatMap((violation) =>
    violation.nodes.flatMap((node) => {
      const data = node.any[0]?.data as ContrastData | undefined;
      const pair = violation.id === 'color-contrast' ? `${data?.fgColor} on ${data?.bgColor}` : '';
      if (orangeExceptions[theme].includes(pair)) return [];
      return [`${violation.id} ${pair} ${node.target.join(' ')} ${node.html.slice(0, 120)}`];
    }),
  );
  expect.soft(found, where).toEqual([]);
}

/** Opens an overlay when the route offers it, checks the page with it open and closes it. */
async function checkOverlay(page: Page, theme: Theme, name: string | RegExp, what: string) {
  const opener = page.getByRole('button', { name }).filter({ visible: true }).first();
  if ((await opener.count()) === 0) return;
  await opener.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expectNoViolations(page, theme, what);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
}

async function checkRoute(page: Page, path: string, theme: Theme) {
  await reveal(page);
  await expectNoViolations(page, theme, 'page');
  await checkOverlay(page, theme, /ειδοποι/i, 'bell panel');
  await checkOverlay(page, theme, el.layout.openMenu, 'menu');
  await checkOverlay(page, theme, el.assistant.open, 'assistant');

  // The passkey rows have a second state: the inline rename form.
  const rename = page.getByRole('button', { name: new RegExp(`^${el.passkeys.rename} του passkey`) }).first();
  if (await rename.count()) {
    await rename.click();
    await expectNoViolations(page, theme, 'passkey rename');
    await page.getByRole('button', { name: el.passkeys.cancel, exact: true }).click();
  }

  const work = page.locator('section[aria-labelledby="pf-work"] li button').first();
  if (await work.count()) {
    await work.click();
    await expect(page.locator('[data-slot="lightbox"]')).toBeVisible();
    await expectNoViolations(page, theme, 'lightbox');
    await page.keyboard.press('Escape');
  }

  const conversation = page.locator('button[data-thread]').first();
  if (path.endsWith('/messages') && (await conversation.count())) {
    await conversation.click();
    await expect(page.locator('main form textarea')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoViolations(page, theme, 'chat thread');
  }
}

for (const theme of themes) {
  test.describe(`${theme}: public, real backend`, () => {
    for (const path of publicRoutes) {
      test(path, async ({ page }) => {
        await open(page, path, theme);
        await checkRoute(page, path, theme);
      });
    }

    test('/freelancers/:username', async ({ page, request }) => {
      const list = await (await request.get('/api/public/freelancers?size=1')).json();
      test.skip(!list.items?.length, 'no public freelancer in the database');
      await open(page, `/freelancers/${list.items[0].username}`, theme);
      await checkRoute(page, '/freelancers', theme);
    });

    test('/login and /register with field errors', async ({ page }) => {
      for (const [path, submit] of [
        ['/login', el.auth.loginSubmit],
        ['/register', el.auth.registerSubmit],
      ]) {
        await open(page, path, theme);
        await page.getByRole('button', { name: submit, exact: true }).click();
        await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
        await expectNoViolations(page, theme, `${path} errors`);
      }
    });
  });

  test.describe(`${theme}: public, intercepted data`, () => {
    for (const path of interceptedPublicRoutes) {
      test(path, async ({ page }) => {
        await serveLongData(page, []);
        await open(page, path, theme);
        await checkRoute(page, path, theme);
      });
    }
  });

  for (const [role, paths] of Object.entries(roleRoutes) as Array<[Role, string[]]>) {
    test.describe(`${theme}: ${role}, intercepted data`, () => {
      for (const path of paths) {
        test(path, async ({ page }) => {
          await serveLongData(page, []);
          await open(page, path, theme, fakeToken(role));
          await checkRoute(page, path, theme);
        });
      }

      if (role === 'ADMIN') {
        test('/admin/users with the user form and the delete dialog', async ({ page }) => {
          const t = el.app.admin;
          await serveLongData(page, []);
          await open(page, '/admin/users', theme, fakeToken(role));
          await page.getByRole('button', { name: t.newUser, exact: true }).click();
          await expect(page.getByRole('form', { name: t.newUser })).toBeVisible();
          await expectNoViolations(page, theme, 'new user form');
          await page.getByRole('button', { name: el.app.save, exact: true }).click();
          await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
          await expectNoViolations(page, theme, 'new user form with errors');
          await page.getByRole('button', { name: el.app.cancel, exact: true }).click();

          await page
            .getByRole('button', { name: new RegExp(`^${t.deleteUserFor('')}`) })
            .first()
            .click();
          await expect(page.getByRole('alertdialog')).toBeVisible();
          await expectNoViolations(page, theme, 'delete user dialog');
          await page.keyboard.press('Escape');
          await expect(page.getByRole('alertdialog')).toBeHidden();
        });

        test('/admin/projects with the edit form and the complete dialog', async ({ page }) => {
          const t = el.app.admin;
          await serveLongData(page, []);
          await open(page, '/admin/projects', theme, fakeToken(role));
          await page
            .getByRole('button', { name: new RegExp(`^${t.editProjectFor('').slice(0, -1)}`) })
            .first()
            .click();
          await expect(page.getByRole('form', { name: el.app.client.editProject })).toBeVisible();
          await expectNoViolations(page, theme, 'edit project form');
          await page.getByRole('button', { name: el.app.cancel, exact: true }).click();

          await page
            .getByRole('button', { name: new RegExp(`^${t.completeProjectFor('').slice(0, -1)}`) })
            .first()
            .click();
          await expect(page.getByRole('alertdialog')).toBeVisible();
          await expectNoViolations(page, theme, 'complete project dialog');
          await page.keyboard.press('Escape');
          await expect(page.getByRole('alertdialog')).toBeHidden();
        });
      }
    });

    test.describe(`${theme}: ${role}, real account`, () => {
      for (const path of paths) {
        test(path, async ({ page, request }) => {
          const file = 'e2e/.auth/accounts.json';
          const accounts = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
          const account = accounts[role.toLowerCase()];
          test.skip(!account, 'no account: set E2E_ADMIN_USER/PASS, or E2E_<ROLE>_USER/PASS');
          const login = await request.post('/api/login', { data: account });
          expect(login.ok()).toBe(true);
          await open(page, path, theme, (await login.json()).token);
          await checkRoute(page, path, theme);
        });
      }
    });
  }
}
