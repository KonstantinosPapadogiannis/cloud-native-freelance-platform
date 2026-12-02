import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getTheme, setTheme, subscribeTheme, watchSystemTheme } from '../theme';

const boot = readFileSync(path.resolve(import.meta.dirname, '../../../public/theme.js'), 'utf8');
const html = document.documentElement;
const meta = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

let listeners: (() => void)[] = [];
let osDark = false;
function setOs(dark: boolean) {
  osDark = dark;
  listeners.forEach((l) => l());
}

beforeEach(() => {
  listeners = [];
  osDark = false;
  vi.mocked(window.matchMedia).mockImplementation(
    () =>
      ({
        get matches() {
          return osDark;
        },
        addEventListener: (_: string, l: () => void) => listeners.push(l),
        removeEventListener: (_: string, l: () => void) => (listeners = listeners.filter((x) => x !== l)),
      }) as unknown as MediaQueryList,
  );
  localStorage.clear();
  html.removeAttribute('data-theme');
  document.head.innerHTML = '<meta name="theme-color" content="#F3F0EA">';
});
afterEach(() => vi.restoreAllMocks());

const blockStorage = () => {
  const fail = () => {
    throw new Error('blocked');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(fail);
};

// theme.js runs before the bundle; lib/theme.ts takes over afterwards. Both must agree.
describe.each([
  ['theme.js', () => new Function(boot)()],
  ['lib/theme', () => watchSystemTheme()()],
])('%s applies', (_, run) => {
  it.each([
    [null, false, 'light'],
    [null, true, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['system', true, 'dark'],
    ['purple', true, 'light'],
  ])('stored %s with a dark OS %s gives %s', (stored, os, expected) => {
    osDark = os;
    if (stored) localStorage.setItem('ergohub.theme', stored);
    run();
    expect(html.dataset.theme).toBe(expected);
    expect(meta()).toBe(expected === 'dark' ? '#1A1714' : '#F3F0EA');
  });

  it('stays light on a dark OS when storage throws', () => {
    blockStorage();
    osDark = true;
    run();
    expect(html.dataset.theme).toBe('light');
  });
});

describe('lib/theme', () => {
  it.each([null, 'purple'])('reads %s as light', (stored) => {
    if (stored) localStorage.setItem('ergohub.theme', stored);
    expect(getTheme()).toBe('light');
  });

  it('keeps a saved system choice', () => {
    setTheme('system');
    expect(getTheme()).toBe('system');
  });

  it('reads light when storage throws', () => {
    blockStorage();
    expect(getTheme()).toBe('light');
  });

  it('saves and applies a choice, and tells subscribers', () => {
    const seen = vi.fn();
    const off = subscribeTheme(seen);
    setTheme('dark');
    off();
    expect([localStorage.getItem('ergohub.theme'), html.dataset.theme, getTheme()]).toEqual(['dark', 'dark', 'dark']);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('follows OS changes only while the choice is system', () => {
    localStorage.setItem('ergohub.theme', 'system');
    const stop = watchSystemTheme();
    setOs(true);
    expect(html.dataset.theme).toBe('dark');
    setTheme('light');
    setOs(false);
    setOs(true);
    expect(html.dataset.theme).toBe('light');
    stop();
    expect(listeners).toEqual([]);
  });

  // Last: it leaves a choice that lives only in memory until the next successful write.
  it('keeps a choice for this visit when it cannot be saved', () => {
    blockStorage();
    setTheme('dark');
    const stop = watchSystemTheme();
    expect([getTheme(), html.dataset.theme]).toEqual(['dark', 'dark']);
    stop();
    vi.restoreAllMocks();
    setTheme('system');
  });
});

describe('index.html', () => {
  const index = readFileSync(path.resolve(import.meta.dirname, '../../../index.html'), 'utf8');

  it('runs theme.js in the head, as an external classic script, after the meta it updates', () => {
    const head = index.slice(0, index.indexOf('</head>'));
    expect(head).toContain('<script src="/theme.js"></script>');
    expect(head.indexOf('/theme.js')).toBeGreaterThan(head.indexOf('name="theme-color"'));
  });

  it('paints the dark background before the stylesheet loads', () => {
    expect(index).toMatch(/\[data-theme='dark'\][^{]*\{[^}]*background:\s*#1a1714/i);
  });
});
