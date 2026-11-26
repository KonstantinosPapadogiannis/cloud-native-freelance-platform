import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// WCAG 2.2 contrast over the colour pairs the UI really uses. Values come from tokens.css.
const src = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(src, file), 'utf8');

const tokens = Object.fromEntries(
  [...read('styles/tokens.css').matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]),
);
// Tailwind palette colours used for errors, plus shadcn's --destructive (oklch(0.577 0.245 27.325)).
const palette: Record<string, string> = {
  ...tokens,
  white: '#FFFFFF',
  'red-50': '#FEF2F2',
  'red-100': '#FFE2E2',
  'red-700': '#C10007',
  'red-800': '#9F0712',
  destructive: '#E7000B',
};

type Rgb = number[];
/** A colour name, optionally with alpha ('white/60'), composited over the layers behind it. */
function paint(layers: string[]): Rgb {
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
function contrast(fg: string, ...under: string[]) {
  const [a, b] = [luminance(paint([fg, ...under])), luminance(paint(under))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

// [text, background, whatever shows through the background]
const textPairs: string[][] = [
  ['ink', 'bg'], ['ink', 'surface'], ['ink', 'lime'], ['ink', 'ink/10', 'bg'],
  ['ink-2', 'bg'], ['ink-2', 'surface'], ['ink-2', 'ink/10', 'bg'], ['ink-2', 'ink/10', 'surface'],
  ['ink-3', 'bg'], ['ink-3', 'surface'],
  ['white', 'ink'], ['white/70', 'ink'], ['white/60', 'ink'], ['lime', 'ink'],
  ['white', 'night'], ['white/70', 'night'], ['white/60', 'night'], ['lime', 'night'],
  ['night-ink', 'night'], ['night-ink-2', 'night'], ['lime', 'night-2'],
  ['white', 'night-2'], ['night-ink', 'night-2'], ['night-ink-2', 'night-2'], ['white', 'white/10', 'night-2'],
  ['red-700', 'bg'], ['red-700', 'surface'], ['red-700', 'red-50'], ['red-800', 'red-100'], ['white', 'destructive'],
];

test.each(textPairs)('text %s on %s meets 4.5:1', (...pair) => {
  const [fg, ...under] = pair.filter(Boolean);
  expect(contrast(fg, ...under)).toBeGreaterThanOrEqual(4.5);
});

// Owner decision D1: orange stays as in v2. These are the only allowed exceptions.
const orangeExceptions: [string, string][] = [
  ['white', 'accent'],
  ['accent', 'bg'],
  ['accent', 'surface'],
];

test.each(orangeExceptions)('documented orange exception: %s on %s', (fg, bg) => {
  expect(contrast(fg, bg)).toBeLessThan(4.5);
});

test('orange itself is unchanged', () => {
  expect(tokens.accent).toBe('#FF6B35');
});

test.each([['ink', 'bg'], ['ink', 'surface'], ['lime', 'night'], ['lime', 'night-2']])(
  'focus ring %s on %s meets 3:1',
  (ring, bg) => {
    expect(contrast(ring, bg)).toBeGreaterThanOrEqual(3);
  },
);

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
