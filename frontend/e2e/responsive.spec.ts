/**
 * Every route at 375px, in both themes.
 *
 * Public routes run against the real backend and again with long intercepted strings. Role routes
 * run with intercepted long strings, and against real accounts when global setup could create them
 * (E2E_ADMIN_USER / E2E_ADMIN_PASS).
 */
import { existsSync, readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { fakeToken, useLongData, type Role } from './support/longData';

const themes = ['light', 'dark'] as const;

const publicRoutes = ['/', '/talent', '/jobs', '/how-it-works', '/login', '/register', '/pending', '/no-such-page'];

const roleRoutes: Record<Role, string[]> = {
  ADMIN: ['dashboard', 'users', 'projects', 'reports'].map((p) => `/admin/${p}`),
  CLIENT: ['dashboard', 'projects', 'applications', 'messages', 'profile'].map((p) => `/client/${p}`),
  FREELANCER: ['dashboard', 'projects', 'applications', 'work', 'messages', 'profile'].map((p) => `/freelancer/${p}`),
};

const slug = (path: string) => path.replace(/^\//, '').replace(/\//g, '-') || 'landing';

async function open(page: Page, path: string, theme: string, token?: string) {
  await page.addInitScript(
    ([t, jwt]) => {
      localStorage.setItem('ergohub.theme', t);
      if (jwt) localStorage.setItem('token', jwt);
    },
    [theme, token ?? ''] as const,
  );
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

/** The page does not scroll sideways, and nothing is cut off past the right or left edge. */
async function expectFits(page: Page) {
  const report = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    // Content inside its own horizontal scroller or a carousel track is reachable, not cut off.
    const contained = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        const box = p.getBoundingClientRect();
        const inside = box.left >= -1 && box.right <= width + 1;
        if (inside && ['auto', 'scroll'].includes(style.overflowX)) return true;
        if (p.matches('[aria-roledescription="carousel"], [data-overflow="ok"]')) return true;
        if (inside && style.textOverflow === 'ellipsis') return true;
      }
      return false;
    };
    const cut: string[] = [];
    const selector = 'h1,h2,h3,h4,p,a,button,input,textarea,select,label,dt,dd,td,th,li,span';
    for (const el of document.querySelectorAll(selector)) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width <= 1 || box.height <= 1 || style.visibility === 'hidden') continue;
      if (el.closest('[aria-hidden="true"], .sr-only, [inert]')) continue;
      // Skip links wait off screen until they receive focus.
      if (box.right <= 0 || box.bottom <= 0) continue;
      // A truncated or clamped element keeps its own box on screen while its text is longer.
      const spills = el.scrollWidth > el.clientWidth + 1 && style.overflowX === 'visible' && el.clientWidth > 0
        && box.left + el.scrollWidth > width + 1;
      if ((box.right > width + 1 || box.left < -1 || spills) && !contained(el)) {
        cut.push(`${el.tagName.toLowerCase()}.${el.getAttribute('class')?.slice(0, 80)} [${Math.round(box.left)}..${Math.round(box.right)}] "${el.textContent?.trim().slice(0, 30)}"`);
      }
    }
    return { scroll: document.documentElement.scrollWidth, width, cut: cut.slice(0, 6) };
  });
  expect.soft(report.scroll, 'horizontal scroll').toBeLessThanOrEqual(report.width);
  expect.soft(report.cut, 'elements past the screen edge').toEqual([]);
}

/** Ordinary words and amounts stay whole; only unbroken runs longer than a line may be split. */
async function expectWordsWhole(page: Page) {
  const broken = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!;
      if (parent.closest('[aria-hidden="true"], .sr-only, script, style, option')) continue;
      // Text that cannot wrap reports extra boxes when its card is tilted.
      if (getComputedStyle(parent).whiteSpace === 'nowrap') continue;
      for (const match of node.textContent!.matchAll(/[^\s\-–/·]+/g)) {
        if (match[0].length > 20) continue;
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        if (lines.size > 1) found.push(`${match[0]} <${parent.tagName.toLowerCase()} class="${parent.getAttribute('class')?.slice(0, 80)}">`);
      }
    }
    return found.slice(0, 8);
  });
  expect.soft(broken, 'words split across lines').toEqual([]);
}

/** At the end of the page, the floating assistant button leaves the last control free. */
async function expectLauncherClear(page: Page) {
  const launcher = page.locator('[data-slot="assistant-launcher"]');
  if ((await launcher.count()) === 0) return;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  // The landing card takes 0.9s to slide away from the footer.
  await page.waitForTimeout(1500);
  const covered = await page.evaluate(() => {
    const button = document.querySelector('[data-slot="assistant-launcher"]')!.getBoundingClientRect();
    const controls = [...document.querySelectorAll('main a, main button, main input, main textarea, main select, footer a')]
      .filter((el) => el.getBoundingClientRect().height > 1 && !el.closest('.sr-only, [data-slot="assistant-launcher"]'));
    return controls
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < button.right && r.right > button.left && r.top < button.bottom && r.bottom > button.top;
      })
      .map((el) => el.textContent?.trim() || el.getAttribute('aria-label') || el.tagName);
  });
  expect.soft(covered, 'controls under the assistant button').toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function expectBellInside(page: Page) {
  // The header and the desktop toolbar each render a bell; only one is on screen.
  await page.getByRole('button', { name: /ειδοποι/i }).filter({ visible: true }).click();
  const panel = page.getByRole('dialog', { name: 'Ειδοποιήσεις' });
  await expect(panel).toBeVisible();
  await page.waitForTimeout(400);
  const box = (await panel.boundingBox())!;
  expect.soft(box.x, 'bell panel left edge').toBeGreaterThanOrEqual(0);
  expect.soft(box.x + box.width, 'bell panel right edge').toBeLessThanOrEqual(375);
  expect.soft(box.y + box.height, 'bell panel bottom edge').toBeLessThanOrEqual(812);
  await expectFits(page);
  await page.keyboard.press('Escape');
}

/** Opens the first conversation; with intercepted data there must be one. */
async function expectComposerVisible(page: Page, theme: string, name: string, required: boolean) {
  const conversation = page.locator('button[data-project]').first();
  if (!required && (await conversation.count()) === 0) return;
  await conversation.click();
  const composer = page.locator('main form input');
  await expect(composer).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect.soft(composer, 'chat composer').toBeInViewport({ ratio: 1 });
  const box = (await composer.boundingBox())!;
  const onTop = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('textarea, input') !== null,
    [box.x + box.width / 2, box.y + box.height / 2] as const,
  );
  expect.soft(onTop, 'something covers the chat composer').toBe(true);
  await expectFits(page);
  await page.screenshot({ path: `test-results/375/${theme}/${name}-thread.png` });
}

async function checkRoute(page: Page, path: string, theme: string, name: string, signedIn: boolean) {
  await expectFits(page);
  await expectWordsWhole(page);
  await page.screenshot({ path: `test-results/375/${theme}/${name}.png`, fullPage: true, animations: 'disabled' });
  await expectLauncherClear(page);
  if (signedIn) await expectBellInside(page);
  if (path.endsWith('/messages')) await expectComposerVisible(page, theme, name, name.startsWith('long-'));
}

for (const theme of themes) {
  test.describe(`${theme}: public, real backend`, () => {
    for (const path of publicRoutes) {
      test(path, async ({ page }) => {
        await open(page, path, theme);
        await checkRoute(page, path, theme, slug(path), false);
      });
    }

    test('/freelancers/:username', async ({ page, request }) => {
      const list = await (await request.get('/api/public/freelancers?size=1')).json();
      test.skip(!list.items?.length, 'no public freelancer in the database');
      await open(page, `/freelancers/${list.items[0].username}`, theme);
      await checkRoute(page, '/freelancers', theme, 'freelancer-profile', false);
    });
  });

  test.describe(`${theme}: public, long strings`, () => {
    for (const path of ['/', '/talent', '/jobs', `/freelancers/${'u'.repeat(30)}`]) {
      test(path, async ({ page }) => {
        const unknown: string[] = [];
        await useLongData(page, unknown);
        await open(page, path, theme);
        await checkRoute(page, path, theme, `long-${slug(path).slice(0, 20)}`, false);
        expect(unknown, 'unanswered API calls').toEqual([]);
      });
    }
  });

  for (const [role, paths] of Object.entries(roleRoutes) as Array<[Role, string[]]>) {
    test.describe(`${theme}: ${role}, long strings`, () => {
      for (const path of paths) {
        test(path, async ({ page }) => {
          const unknown: string[] = [];
          await useLongData(page, unknown);
          await open(page, path, theme, fakeToken(role));
          await checkRoute(page, path, theme, `long-${slug(path)}`, true);
          expect(unknown, 'unanswered API calls').toEqual([]);
        });
      }
    });

    test.describe(`${theme}: ${role}, real account`, () => {
      for (const path of paths) {
        test(path, async ({ page, request }) => {
          const file = 'e2e/.auth/accounts.json';
          const accounts = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
          const account = accounts[role.toLowerCase()];
          test.skip(!account, 'set E2E_ADMIN_USER and E2E_ADMIN_PASS');
          const login = await request.post('/api/login', { data: account });
          expect(login.ok()).toBe(true);
          await open(page, path, theme, (await login.json()).token);
          await checkRoute(page, path, theme, slug(path), true);
        });
      }
    });
  }
}

// The narrowest width with the full public navigation, so the first one to run out of room.
test('public header at 1024: logo and links stay whole', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page, '/how-it-works', 'light');
  await expectFits(page);
  await expectWordsWhole(page);
  await page.screenshot({ path: 'test-results/header-1024.png' });
});
