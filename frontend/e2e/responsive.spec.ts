/**
 * Every route in both themes, on every screen and engine listed in playwright.config.ts.
 *
 * Public routes run against the real backend and again with long intercepted strings. Role routes
 * run with intercepted long strings, and against real accounts when global setup could create them
 * (E2E_ADMIN_USER / E2E_ADMIN_PASS) or was given some (E2E_CLIENT_*, E2E_FREELANCER_*).
 */
import { existsSync, readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import el from '../src/i18n/el';
import { fakeToken, serveLongData, type Role } from './support/longData';
import { interceptedPublicRoutes, open, publicRoutes, roleRoutes, slug, themes } from './support/routes';

const shot = (theme: string, name: string) => `test-results/screens/${test.info().project.name}/${theme}/${name}.png`;

/** The page does not scroll sideways, and nothing is cut off past the right or left edge. */
async function expectFits(page: Page) {
  // Entrance animations start outside their resting box, so a misfit counts only if it lasts.
  let report = await measureFit(page);
  for (let i = 0; i < 12 && (report.cut.length > 0 || report.scroll > report.width); i++) {
    await page.waitForTimeout(250);
    report = await measureFit(page);
  }
  expect.soft(report.scroll, 'horizontal scroll').toBeLessThanOrEqual(report.width);
  expect.soft(report.cut, 'elements past the screen edge').toEqual([]);
}

function measureFit(page: Page) {
  return page.evaluate(() => {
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
      // A form field scrolls its own text, which WebKit still reports as visible overflow.
      const spills =
        !el.matches('input, textarea, select') &&
        el.scrollWidth > el.clientWidth + 1 &&
        style.overflowX === 'visible' &&
        el.clientWidth > 0 &&
        box.left + el.scrollWidth > width + 1;
      if ((box.right > width + 1 || box.left < -1 || spills) && !contained(el)) {
        cut.push(
          `${el.tagName.toLowerCase()}.${el.getAttribute('class')?.slice(0, 80)} [${Math.round(box.left)}..${Math.round(box.right)}] "${el.textContent?.trim().slice(0, 30)}"`,
        );
      }
    }
    return { scroll: document.documentElement.scrollWidth, width, cut: cut.slice(0, 6) };
  });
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
        if (lines.size > 1)
          found.push(
            `${match[0]} <${parent.tagName.toLowerCase()} class="${parent.getAttribute('class')?.slice(0, 80)}">`,
          );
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
  // The widget takes 0.9s to slide away once the page is scrolled down.
  await page.waitForTimeout(1500);
  const covered = await page.evaluate(() => {
    const button = document.querySelector('[data-slot="assistant-launcher"]')!.getBoundingClientRect();
    const controls = [
      ...document.querySelectorAll('main a, main button, main input, main textarea, main select, footer a'),
    ].filter(
      (el) => el.getBoundingClientRect().height > 1 && !el.closest('.sr-only, [data-slot="assistant-launcher"]'),
    );
    return controls
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < button.right && r.right > button.left && r.top < button.bottom && r.bottom > button.top;
      })
      .map((el) => el.textContent?.trim() || el.getAttribute('aria-label') || el.tagName);
  });
  expect.soft(covered, 'controls under the assistant button').toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  // And 0.9s to slide back: measured halfway it would count as cut off.
  await page.waitForTimeout(1200);
}

async function expectBellInside(page: Page) {
  // The header and the desktop toolbar each render a bell; only one is on screen.
  await page
    .getByRole('button', { name: /ειδοποι/i })
    .filter({ visible: true })
    .click();
  const panel = page.getByRole('dialog', { name: 'Ειδοποιήσεις' });
  await expect(panel).toBeVisible();
  await expectInViewport(page, panel, 'bell panel');
  await expectFits(page);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

/** An open overlay lies entirely on screen once its animation ends. */
async function expectInViewport(page: Page, overlay: Locator, what: string) {
  await page.waitForTimeout(600);
  const box = (await overlay.boundingBox())!;
  const view = page.viewportSize()!;
  expect.soft(box.x, `${what} left edge`).toBeGreaterThanOrEqual(-1);
  expect.soft(box.y, `${what} top edge`).toBeGreaterThanOrEqual(-1);
  expect.soft(box.x + box.width, `${what} right edge`).toBeLessThanOrEqual(view.width + 1);
  expect.soft(box.y + box.height, `${what} bottom edge`).toBeLessThanOrEqual(view.height + 1);
}

/** Below the desktop breakpoint, every entry of the menu can be reached. */
async function expectMenuUsable(page: Page, theme: string, name: string) {
  const opener = page.getByRole('button', { name: el.layout.openMenu }).filter({ visible: true });
  if ((await opener.count()) === 0) return;
  await opener.click();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  await expectInViewport(page, menu, 'menu');
  await page.screenshot({ path: shot(theme, `${name}-menu`) });
  for (const item of await menu.locator('a, button, input').filter({ visible: true }).all()) {
    await item.scrollIntoViewIfNeeded();
    await expect.soft(item, 'menu entry out of reach').toBeInViewport();
  }
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
}

/** The open assistant fits the screen and its message box can be typed into. */
async function expectAssistantUsable(page: Page, theme: string, name: string) {
  const opener = page.getByRole('button', { name: el.assistant.open }).filter({ visible: true });
  if ((await opener.count()) === 0) return;
  await opener.click();
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  await expectInViewport(page, panel, 'assistant');
  const input = panel.locator('textarea, input').first();
  if (await input.count()) await expect.soft(input, 'assistant message box').toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: shot(theme, `${name}-assistant`) });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

const ADMIN_SELECTS = '[data-slot="filter-select"] select';
const TALENT_SELECTS = 'form[role="search"] select';

/**
 * A closed select shows its option on one line, so the field must be as wide as the browser makes it on its own:
 * a max-content clone measures the longest option plus padding and the native arrow.
 * The admin filters hold fixed copy, so they are always checked. /talent's categories are backend data: checked with
 * the real backend only, since the 40-character names of the long-strings data cannot fit a closed select.
 */
async function expectSelectsFit(page: Page, selector: string) {
  const tooLong = await page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .map((s) => s as HTMLSelectElement)
        .filter((s) => s.getBoundingClientRect().width > 0)
        .flatMap((s) => {
          const clone = s.cloneNode(true) as HTMLSelectElement;
          Object.assign(clone.style, {
            position: 'absolute',
            visibility: 'hidden',
            width: 'max-content',
            minWidth: '0',
            maxWidth: 'none',
          });
          s.parentElement!.append(clone);
          const need = clone.getBoundingClientRect().width;
          clone.remove();
          const has = s.getBoundingClientRect().width;
          // The select sits inside its label, so only the label's own first text node is the name.
          const name = s.labels?.[0]?.firstChild?.textContent?.trim() || s.getAttribute('aria-label') || s.name;
          return has + 0.5 < need ? [`${name}: needs ${Math.ceil(need)}px, has ${Math.floor(has)}px`] : [];
        }),
    selector,
  );
  expect.soft(tooLong, 'select option wider than its field').toEqual([]);
}

/** The first work of a portfolio opens with all its controls on screen. */
async function expectLightboxUsable(page: Page, theme: string, name: string) {
  const work = page.locator('section[aria-labelledby="pf-work"] li button').first();
  if ((await work.count()) === 0) return;
  await work.click();
  const box = page.locator('[data-slot="lightbox"]');
  await expect(box).toBeVisible();
  for (const button of await box.getByRole('button').all()) {
    await expect.soft(button, 'lightbox button').toBeInViewport({ ratio: 1 });
  }
  await page.screenshot({ path: shot(theme, `${name}-lightbox`) });
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
}

/** Opens the first conversation; with intercepted data there must be one. */
async function expectComposerVisible(page: Page, theme: string, name: string, required: boolean) {
  const conversation = page.locator('button[data-thread]').first();
  if (!required && (await conversation.count()) === 0) return;
  await conversation.click();
  const composer = page.locator('main form textarea');
  await expect(composer).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect.soft(composer, 'chat composer').toBeInViewport({ ratio: 1 });
  const box = (await composer.boundingBox())!;
  const onTop = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('textarea, input') !== null, [
    box.x + box.width / 2,
    box.y + box.height / 2,
  ] as const);
  expect.soft(onTop, 'something covers the chat composer').toBe(true);
  const send = page.getByRole('button', { name: el.app.messenger.send, exact: true });
  await expect.soft(send, 'send button').toBeInViewport({ ratio: 1 });
  const target = (await send.boundingBox())!;
  const reachable = await page.evaluate(
    ([x, y, label]) =>
      document
        .elementFromPoint(x as number, y as number)
        ?.closest('button')
        ?.getAttribute('aria-label') === label,
    [target.x + target.width / 2, target.y + target.height / 2, el.app.messenger.send],
  );
  expect.soft(reachable, 'something covers the send button').toBe(true);
  await expectFits(page);
  await page.screenshot({ path: shot(theme, `${name}-thread`) });
}

async function checkRoute(page: Page, path: string, theme: string, name: string, signedIn: boolean) {
  await expectFits(page);
  await expectWordsWhole(page);
  await expectSelectsFit(page, name.startsWith('long-') ? ADMIN_SELECTS : `${ADMIN_SELECTS}, ${TALENT_SELECTS}`);
  await page.screenshot({ path: shot(theme, name), fullPage: true, animations: 'disabled', scale: 'css' });
  await expectLauncherClear(page);
  if (signedIn) await expectBellInside(page);
  await expectMenuUsable(page, theme, name);
  await expectLightboxUsable(page, theme, name);
  await expectAssistantUsable(page, theme, name);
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
    for (const path of interceptedPublicRoutes) {
      test(path, async ({ page }) => {
        const unknown: string[] = [];
        await serveLongData(page, unknown);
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
          await serveLongData(page, unknown);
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
          test.skip(!account, 'no account: set E2E_ADMIN_USER/PASS, or E2E_<ROLE>_USER/PASS');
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
  test.skip(test.info().project.name !== 'responsive', 'sets its own viewport, one run is enough');
  await page.setViewportSize({ width: 1024, height: 800 });
  await open(page, '/how-it-works', 'light');
  await expectFits(page);
  await expectWordsWhole(page);
  await page.screenshot({ path: 'test-results/header-1024.png' });
});

// The narrowest width with all four filter columns; an active filter adds the clear button to that row.
test('/talent at 1280 with a filter on: the category still fits', async ({ page }) => {
  test.skip(test.info().project.name !== 'responsive', 'sets its own viewport, one run is enough');
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '/talent?city=Αθήνα', 'light');
  await expect(page.getByRole('button', { name: el.talent.clear })).toBeVisible();
  await expectSelectsFit(page, TALENT_SELECTS);
});

// The dialog is portaled out of the page root, so it must not take the root's full-height rule.
test('admin/projects: the delete dialog is only as tall as its content', async ({ page }) => {
  test.skip(test.info().project.name !== 'responsive', 'one run is enough');
  const unknown: string[] = [];
  await serveLongData(page, unknown);
  await open(page, '/admin/projects', 'light', fakeToken('ADMIN'));
  await page.locator('[aria-label^="Διαγραφή project «"]').first().click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toHaveAttribute('data-state', 'open');
  await dialog.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
  const box = (await dialog.boundingBox())!;
  const buttons = await Promise.all((await dialog.getByRole('button').all()).map((b) => b.boundingBox()));
  const lastButtonBottom = Math.max(...buttons.map((b) => b!.y + b!.height));
  // p-6 below the last button, nothing more.
  expect(box.y + box.height - lastButtonBottom).toBeLessThanOrEqual(25);
  expect(unknown, 'unanswered API calls').toEqual([]);
});

// Same rule, same portal: the idle-session warning must not stretch to the full screen height either.
test('the idle-session warning is only as tall as its content', async ({ page }) => {
  test.skip(test.info().project.name !== 'responsive', 'one run is enough');
  const unknown: string[] = [];
  await serveLongData(page, unknown);
  // 90 s left is inside the 120 s warning window, so the warning opens on the first check.
  await page.route(/\/api\/session(\/activity)?$/, (route) =>
    route.fulfill({ json: { idleTimeoutSeconds: 1800, expiresInSeconds: 90 } }),
  );
  await open(page, '/admin/projects', 'light', fakeToken('ADMIN'));
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toHaveAttribute('data-state', 'open');
  await dialog.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
  const box = (await dialog.boundingBox())!;
  const buttons = await Promise.all((await dialog.getByRole('button').all()).map((b) => b.boundingBox()));
  const lastButtonBottom = Math.max(...buttons.map((b) => b!.y + b!.height));
  // p-6 below the last button, nothing more.
  expect(box.y + box.height - lastButtonBottom).toBeLessThanOrEqual(25);
  expect(unknown, 'unanswered API calls').toEqual([]);
});

// The note shown while the assistant's code downloads sits in <body> too, outside any page root.
test('the assistant loading note is only as tall as its text', async ({ page }) => {
  test.skip(test.info().project.name !== 'responsive', 'one run is enough');
  const unknown: string[] = [];
  await serveLongData(page, unknown);
  // Hold the panel's module until the note has been measured; open() would wait for it, so navigate directly.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/AssistantPanel\.tsx/, async (route) => {
    await held;
    await route.continue();
  });
  await page.addInitScript((jwt) => localStorage.setItem('token', jwt), fakeToken('ADMIN'));
  await page.goto('/admin/projects');
  await page.getByRole('button', { name: el.assistant.open }).filter({ visible: true }).click();
  const note = page.locator('p.fixed[role="status"]', { hasText: el.states.loading });
  await expect(note).toBeVisible();
  expect((await note.boundingBox())!.height).toBeLessThan(80);
  release();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(unknown, 'unanswered API calls').toEqual([]);
});

// Real names are made of ordinary words. At 320 px a freelancer's name next to the avatar must wrap
// between words, never inside one (the long-string runs above only cover unbroken runs of letters).
for (const theme of themes) {
  test(`${theme}: /client/applications keeps the words of a real name whole`, async ({ page }) => {
    test.skip(test.info().project.name !== 'responsive-320', 'the narrowest screen is the one that breaks');
    const unknown: string[] = [];
    await serveLongData(page, unknown);
    await page.route(/\/api\/me\/(project-applications|applications)$/, (route) =>
      route.fulfill({
        json: ['WAITING', 'APPROVED', 'REJECTED'].map((applicationStatus, i) => ({
          id: i + 1,
          projectTitle: 'Ανανέωση ιστότοπου εστιατορίου',
          project_id: i + 1,
          cover_letter: 'Έχω δουλέψει σε παρόμοια έργα.',
          applicationStatus,
          freelancer: 'e2e_visitable',
          freelancerName: 'E2E 1766076000000 Επισκέψιμος',
          created_at: '2026-12-18T10:00:00Z',
        })),
      }),
    );
    await open(page, '/client/applications', theme, fakeToken('CLIENT'));
    await expect(page.getByText('Επισκέψιμος').first()).toBeVisible();
    await expectFits(page);
    await expectWordsWhole(page);
    expect(unknown, 'unanswered API calls').toEqual([]);
  });
}
