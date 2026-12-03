/** The landing against design/v2.html: the same data, then the computed styles side by side. */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import el from '../src/i18n/el';
import { serveV2Assets, serveV2Data } from './support/v2Fixtures';

type Probe = { selector: string; props: string[]; within?: string; tolerance?: number };

const type = ['font-family', 'font-weight', 'font-size', 'line-height', 'letter-spacing', 'color'];
const box = ['background-color', 'border-radius'];

/** For each element of the mockup: where it is in each page and what has to agree. */
const probes: Record<string, { mock: string; app: string } & Omit<Probe, 'selector'>> = {
  body: { mock: 'body', app: '[data-ui="v2"]:has(header)', props: ['background-color', 'font-family', 'color'] },
  logo: { mock: '.logo', app: 'header > a', props: ['font-family', 'font-weight', 'font-size', 'letter-spacing'] },
  logoMark: { mock: '.logo span', app: 'header > a span', props: [...box, 'padding-left'] },
  h1: { mock: 'h1', app: 'h1', props: type },
  h1em: { mock: 'h1 em', app: 'h1 em', props: [...box, 'padding-left', 'color', 'rotation'] },
  lead: {
    mock: '.lead',
    app: 'h1 + p',
    props: [...type.filter((p) => p !== 'letter-spacing'), 'max-width', 'margin-top'],
  },
  search: { mock: '.search', app: 'form[role=search]', props: [...box, 'padding-left', 'max-width', 'height'] },
  searchButton: { mock: '.search .b', app: 'form[role=search] button', props: [...box, 'color', 'font-weight'] },
  heroCard: { mock: '.c1', app: '[data-v2="hero-card-0"] a', props: [...box, 'padding-left', 'width'] },
  card1: {
    mock: '.c1',
    app: '[data-v2="hero-card-0"] a',
    within: 'stack',
    props: ['rotation', 'x', 'y'],
    tolerance: 8,
  },
  card2: {
    mock: '.c2',
    app: '[data-v2="hero-card-1"] a',
    within: 'stack',
    props: ['rotation', 'x', 'y', 'width'],
    tolerance: 8,
  },
  cardImage: {
    mock: '.c1 img.w',
    app: '[data-v2="hero-card-0"] a > div:first-child > :first-child',
    props: ['height', 'border-radius'],
  },
  sticker: {
    mock: '.sticker',
    app: '[data-v2="sticker"] p',
    props: [...box, 'font-family', 'font-weight', 'font-size', 'color'],
  },
  stickerPlace: {
    mock: '.sticker',
    app: '[data-v2="sticker"] p',
    within: 'stack',
    props: ['rotation', 'x', 'y'],
    tolerance: 8,
  },
  login: { mock: 'nav .b.ghost', app: 'header a[href="/login"]', props: ['font-size', 'font-weight', 'font-family'] },
  signup: { mock: 'nav .b.dark', app: 'header a[href="/register"]', props: ['font-size', 'font-weight', 'font-family'] },
  h2: {
    mock: 'h2',
    app: '#recent-work',
    props: ['font-family', 'font-weight', 'font-size', 'letter-spacing', 'margin-bottom'],
  },
  seeAll: {
    mock: 'h2 a',
    app: '#recent-work a',
    props: ['font-family', 'font-weight', 'font-size', 'letter-spacing', 'color'],
  },
  work: { mock: '.p', app: '[aria-labelledby=recent-work] li a', props: [...box, 'width'] },
  workImage: { mock: '.p img.w', app: '[aria-labelledby=recent-work] li a > div:first-child', props: ['height'] },
  workTags: { mock: '.chips', app: '[aria-labelledby=recent-work] li a ul', props: ['padding-left', 'margin-top'] },
  workTag: {
    mock: '.chips span',
    app: '[aria-labelledby=recent-work] li a ul li',
    props: [...box, 'font-size', 'padding-left'],
  },
  tag: { mock: '.tags span', app: 'form[role=search] + ul a', props: [...box, 'font-size', 'padding-left', 'height'] },
  assistant: {
    mock: '.ai',
    app: '[data-slot="assistant-launcher"] .assistant-dock-body > div',
    props: [...box, 'width', 'padding-left', 'right', 'bottom'],
  },
};

const stacks = { mock: '.stack', app: 'h1 >> xpath=../following-sibling::div' };

async function measure(page: Page, side: 'mock' | 'app') {
  const stack = await page.locator(stacks[side]).first().elementHandle();
  const found: Record<string, Record<string, string | number>> = {};
  for (const [name, probe] of Object.entries(probes)) {
    found[name] = await page
      .locator(probe[side])
      .first()
      .evaluate(
        (element, { props, stack }) => {
          const style = getComputedStyle(element);
          const result: Record<string, string | number> = {};
          // The tilt may sit on the element or on any wrapper, as separate `rotate` or inside `transform`.
          let rotation = 0;
          for (let node: Element | null = element; node && node !== document.body; node = node.parentElement) {
            const own = getComputedStyle(node);
            const m = new DOMMatrix(own.transform === 'none' ? undefined : own.transform);
            rotation += (Math.atan2(m.b, m.a) * 180) / Math.PI + (parseFloat(own.rotate) || 0);
          }
          const rect = element.getBoundingClientRect();
          const origin = stack!.getBoundingClientRect();
          for (const prop of props) {
            if (prop === 'rotation') result[prop] = Math.round(rotation * 10) / 10;
            // Centres do not move when an element is tilted.
            else if (prop === 'x') result[prop] = rect.x + rect.width / 2 - origin.x;
            else if (prop === 'y') result[prop] = rect.y + rect.height / 2 - origin.y;
            else if (prop === 'width') result[prop] = (element as HTMLElement).offsetWidth;
            else if (prop === 'height') result[prop] = (element as HTMLElement).offsetHeight;
            else if (prop === 'right') result[prop] = Math.round(document.documentElement.clientWidth - rect.right);
            else if (prop === 'bottom') result[prop] = Math.round(innerHeight - rect.bottom);
            else if (prop === 'font-family')
              result[prop] = style.fontFamily.split(',')[0].replace(/["']| Variable/g, '');
            else if (prop === 'border-radius') result[prop] = Math.min(parseFloat(style.borderTopLeftRadius), 999);
            else result[prop] = style.getPropertyValue(prop);
          }
          return result;
        },
        { props: probe.props, stack },
      );
  }
  return found;
}

/**
 * Differences kept on purpose, each with its reason. A difference that is not listed fails, and so does a listed
 * one that no longer differs.
 *
 * Not measured, also intentional: the first hero card is stacked above the second (the mockup covers its rate),
 * the sticker counts reviews rather than clients, and the theme switch, slideshow arrows, heading underline,
 * assistant dismiss button and footer are additions.
 */
const intentional: Record<string, string> = {
  'h1em.background-color': 'the flat orange became the animated accent gradient the owner asked for (.hero-mark)',
};

const near = (a: string | number, b: string | number, tolerance: number) => {
  const [x, y] = [parseFloat(String(a)), parseFloat(String(b))];
  return Number.isNaN(x) || Number.isNaN(y) || /[a-z]\(/.test(String(a)) ? a === b : Math.abs(x - y) <= tolerance;
};

async function open(page: Page) {
  await serveV2Data(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: el.cards.openProfile('Μαρία Κ.') })).toBeVisible();
  await expect(page.getByText(el.landing.stickerLabel('4,9', 120))).toBeVisible();
  await expect(page.getByRole('link', { name: el.cards.workBy('Mobile', 'Δημήτρης Ρ.') })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1_500); // entrance springs settle
}

async function openMock(page: Page) {
  await serveV2Assets(page);
  await page.goto(pathToFileURL(resolve('../design/v2.html')).href);
  await page.evaluate(() => document.fonts.ready);
}

test('the landing keeps the measures of the v2 reference', async ({ page, context }) => {
  const mockPage = await context.newPage();
  await openMock(mockPage);
  await open(page);
  const [mock, app] = [await measure(mockPage, 'mock'), await measure(page, 'app')];

  const differences: Record<string, string> = {};
  for (const [name, probe] of Object.entries(probes)) {
    for (const prop of probe.props) {
      const [want, got] = [mock[name][prop], app[name][prop]];
      if (!near(want, got, probe.tolerance ?? 1)) differences[`${name}.${prop}`] = `v2 ${want} | app ${got}`;
    }
  }
  const unexpected = Object.fromEntries(Object.entries(differences).filter(([key]) => !(key in intentional)));
  expect(unexpected).toEqual({});
  expect(Object.keys(intentional).filter((key) => !(key in differences))).toEqual([]);
});

test('the first piece of recent work starts where its title starts', async ({ page }) => {
  await open(page);
  const x = (selector: string) => page.locator(selector).first().evaluate((n) => n.getBoundingClientRect().left);
  const title = await x('#recent-work span');
  expect(await x('[aria-labelledby=recent-work] > div > ul > li:first-child')).toBeCloseTo(title, 0);
});

test('the landing looks as it did, and is saved beside the reference', async ({ page, context, browser }) => {
  await open(page);
  await expect(page).toHaveScreenshot('landing-v2.png', { fullPage: true });

  const mockPage = await context.newPage();
  await openMock(mockPage);
  const shots = [
    await mockPage.screenshot({ fullPage: true }),
    await page.screenshot({ fullPage: true, animations: 'disabled' }),
  ];
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 600 } });
  await sheet.setContent(
    `<body style="margin:0;display:flex;gap:16px;align-items:flex-start;background:#d33">${shots
      .map((s) => `<img style="width:792px" src="data:image/png;base64,${s.toString('base64')}">`)
      .join('')}`,
  );
  mkdirSync('test-results', { recursive: true });
  await sheet.screenshot({ path: 'test-results/landing-side-by-side.png', fullPage: true });
  await sheet.close();
});
