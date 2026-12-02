import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// WCAG 2.2 contrast over the colour pairs the UI really uses. Values come from tokens.css.
const src = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(src, file), 'utf8');

/** oklch to sRGB hex, clipped to the gamut as the browser shows it. */
function oklchToHex(l: number, c: number, h: number) {
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z,
    -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
    -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z,
  ];
  return `#${linear
    .map((v) => Math.min(1, Math.max(0, v)))
    .map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

const css = read('styles/tokens.css');
function parse(selector: string) {
  const start = css.indexOf(`${selector} {`);
  const block = start < 0 ? '' : css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([
    ...[...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2].toUpperCase()]),
    ...[...block.matchAll(/--([a-z0-9-]+):\s*oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)\s*;/gi)].map((m) => [
      m[1],
      oklchToHex(Number(m[2]) / 100, Number(m[3]), Number(m[4])),
    ]),
  ]);
}
const tokens: Record<string, string> = parse(':root');
const overrides: Record<string, string> = parse(":root[data-theme='dark']");
const themes: Record<'light' | 'dark', Record<string, string>> = {
  light: { ...tokens, white: '#FFFFFF' },
  dark: { ...tokens, ...overrides, white: '#FFFFFF' },
};
const both = ['light', 'dark'] as const;

test('oklch tokens convert to the sRGB colours the browser paints', () => {
  expect([tokens.danger, tokens['danger-bg'], tokens['danger-solid']]).toEqual(['#C10007', '#FEF2F2', '#E7000B']);
});

test.each([
  ['bg', '#1A1714'],
  ['surface', '#25211D'],
  ['ink', '#F3F0EA'],
  ['ink-2', '#C9C2B8'],
  ['ink-3', '#A39C92'],
])('dark %s is %s', (name, value) => {
  expect(overrides[name]).toBe(value);
});

test('solid and its text flip together in dark', () => {
  expect([overrides.solid, overrides['on-solid']]).toEqual(['#F3F0EA', '#141210']);
});

test('night, lime and orange are the same in both themes', () => {
  const fixed = Object.keys(overrides).filter((k) => /^(night|lime|accent|on-lime)/.test(k));
  expect(fixed).toEqual([]);
});

type Rgb = number[];
/** A colour name, optionally with alpha ('white/60'), composited over the layers behind it. */
function paint(layers: string[], palette: Record<string, string>): Rgb {
  return layers.reduceRight<Rgb>(
    (under, layer) => {
      const [name, alpha = '100'] = layer.split('/');
      const hex = palette[name];
      if (!hex) throw new Error(`unknown colour ${name}`);
      const a = Number(alpha) / 100;
      return [1, 3, 5].map((i, c) => parseInt(hex.slice(i, i + 2), 16) * a + under[c] * (1 - a));
    },
    [255, 255, 255],
  );
}
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(theme: keyof typeof themes, fg: string, ...under: string[]) {
  const palette = themes[theme];
  const [a, b] = [luminance(paint([fg, ...under], palette)), luminance(paint(under, palette))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

// [text, background, whatever shows through the background]
const textPairs: string[][] = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink', 'ink/10', 'bg'],
  ['ink-2', 'bg'],
  ['ink-2', 'surface'],
  ['ink-2', 'ink/10', 'bg'],
  ['ink-2', 'ink/10', 'surface'],
  ['ink-3', 'bg'],
  ['ink-3', 'surface'],
  ['on-solid', 'solid'],
  ['on-solid/70', 'solid'],
  ['on-solid/60', 'solid'],
  ['on-solid-accent', 'solid'],
  ['on-lime', 'lime'],
  ['on-lime-2', 'lime'],
  ['on-lime-3', 'lime'],
  ['white', 'night'],
  ['white/70', 'night'],
  ['white/60', 'night'],
  ['lime', 'night'],
  ['night-ink', 'night'],
  ['night-ink-2', 'night'],
  ['lime', 'night-2'],
  ['white', 'night-2'],
  ['night-ink', 'night-2'],
  ['night-ink-2', 'night-2'],
  ['white', 'white/10', 'night-2'],
  ['danger', 'bg'],
  ['danger', 'surface'],
  ['danger', 'danger-bg'],
  ['danger-strong', 'danger-strong-bg'],
  ['white', 'danger-solid'],
];

describe.each(both)('%s theme', (theme) => {
  test.each(textPairs)('text %s on %s meets 4.5:1', (...pair) => {
    const [fg, ...under] = pair.filter(Boolean);
    expect(contrast(theme, fg, ...under)).toBeGreaterThanOrEqual(4.5);
  });

  test.each([
    ['ink', 'bg'],
    ['ink', 'surface'],
    ['lime', 'night'],
    ['lime', 'night-2'],
  ])('focus ring %s on %s meets 3:1', (ring, bg) => {
    expect(contrast(theme, ring, bg)).toBeGreaterThanOrEqual(3);
  });
});

// Owner decision D1: orange stays as in v2. These are the only allowed exceptions.
const orangeExceptions: ['light' | 'dark', string, string][] = [
  ['light', 'white', 'accent'],
  ['light', 'accent', 'bg'],
  ['light', 'accent', 'surface'],
  ['dark', 'white', 'accent'],
];

test.each(orangeExceptions)('documented orange exception (%s): %s on %s', (theme, fg, bg) => {
  expect(contrast(theme, fg, bg)).toBeLessThan(4.5);
});

test.each(['bg', 'surface'])('orange text on dark %s needs no exception', (bg) => {
  expect(contrast('dark', 'accent', bg)).toBeGreaterThanOrEqual(4.5);
});

test('orange itself is unchanged', () => {
  expect(tokens.accent).toBe('#FF6B35');
});

const sources = (readdirSync(src, { recursive: true }) as string[])
  .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'))
  .map((f) => [f, read(f)]);
const filesWith = (pattern: RegExp) => sources.filter(([, text]) => pattern.test(text)).map(([f]) => f);

test('no focus ring is translucent', () => {
  expect(filesWith(/(focus|focus-visible|focus-within)(-visible\])?:ring-[a-z0-9-]+\/\d+/)).toEqual([]);
});

test('lime rings stay on night surfaces', () => {
  const light = ['components/public/AuthShell.tsx', 'pages/public/Landing.tsx', 'pages/public/Talent.tsx'];
  expect(light.filter((f) => /ring-lime/.test(read(f)))).toEqual([]);
});

test('the ring is ink on light surfaces and lime inside night ones, and unstyled controls get it too', () => {
  const css = read('styles/app.css');
  expect(css).toMatch(/--ring:\s*var\(--ink\);/);
  expect(css).toMatch(/\.bg-night \*,[^{]*\.on-night \*\s*\{\s*--ring:\s*var\(--lime\);/);
  expect(css).toMatch(/\[data-ui='v2'\] :focus-visible\s*\{\s*outline:\s*2px solid var\(--ring\);/);
  expect(read('pages/public/FreelancerProfile.tsx')).toContain('on-night');
});

test('a dimmed state never fades text', () => {
  expect(filesWith(/['"\s]opacity-60\b/)).toEqual([]);
});
