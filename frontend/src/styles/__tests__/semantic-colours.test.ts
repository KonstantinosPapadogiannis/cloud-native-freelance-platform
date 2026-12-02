import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// A dark theme can only swap tokens, so components must not hardcode colours that depend on the theme.
const src = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(src, file), 'utf8');
const lines = (readdirSync(src, { recursive: true }) as string[])
  .filter((f) => /\.(tsx?|jsx?)$/.test(f) && !f.includes('__tests__'))
  .flatMap((f) =>
    read(f)
      .split('\n')
      .map((text, i) => ({ at: `${f}:${i + 1}`, file: f, text })),
  );
const offenders = (bad: (line: (typeof lines)[number]) => boolean) => lines.filter(bad).map((l) => l.at);

// Surfaces that stay dark in both themes, so white on them is correct.
const alwaysDark = [
  'components/assistant/',
  'layouts/Footer.tsx',
  'pages/public/FreelancerProfile.tsx',
  'components/public/ReviewSlider.tsx',
];
const onDark = (file: string) => alwaysDark.some((p) => file.startsWith(p));

test.each([
  ['--solid', '#141210'],
  ['--on-solid', '#ffffff'],
  ['--on-solid-accent', '#d7f25c'],
  ['--on-lime', '#141210'],
  ['--on-lime-2', '#55504a'],
  ['--on-lime-3', '#6a645d'],
  // The reds keep their exact oklch source values: rounding them to hex shifts anti-aliased pixels.
  ['--danger', 'oklch(50.5% 0.213 27.518)'],
  ['--danger-bg', 'oklch(97.1% 0.013 17.38)'],
  ['--danger-strong', 'oklch(44.4% 0.177 26.899)'],
  ['--danger-strong-bg', 'oklch(93.6% 0.032 17.717)'],
  ['--danger-solid', 'oklch(57.7% 0.245 27.325)'],
])('token %s is %s and has a Tailwind colour', (name, value) => {
  // CSS colours are case-insensitive, and the formatter is free to change the case of hex digits.
  expect(read('styles/tokens.css').toLowerCase()).toContain(`${name}: ${value};`);
  expect(read('styles/app.css')).toContain(`--color-${name.slice(2)}: var(${name});`);
});

test('shadcn colours come from the semantic tokens', () => {
  const css = read('styles/app.css');
  expect(css).toMatch(/--primary:\s*var\(--solid\);/);
  expect(css).toMatch(/--primary-foreground:\s*var\(--on-solid\);/);
  expect(css).toMatch(/--destructive:\s*var\(--danger-solid\);/);
  expect(css).toMatch(/--color-brand-foreground:\s*var\(--night\);/);
});

test('opaque white backgrounds exist only on dark surfaces', () => {
  expect(offenders((l) => !onDark(l.file) && /bg-white(?![\w/-])/.test(l.text))).toEqual([]);
});

test('translucent or bordered white exists only on dark surfaces', () => {
  expect(offenders((l) => !onDark(l.file) && /(bg|border)-white(?![\w-])/.test(l.text))).toEqual([]);
});

// Besides dark surfaces, white is allowed on the two fills that do not change with the theme.
test('white text sits only on night, orange or destructive fills', () => {
  expect(
    offenders((l) => !onDark(l.file) && /text-white/.test(l.text) && !/night|bg-brand|bg-destructive/.test(l.text)),
  ).toEqual([]);
});

test('no raw palette reds', () => {
  expect(offenders((l) => /-red-\d/.test(l.text))).toEqual([]);
});

test('solid ink fills use the solid token', () => {
  expect(offenders((l) => /bg-ink(?![\w/-])/.test(l.text))).toEqual([]);
});

// Lime stays lime in every theme, so its text must not follow --ink.
test('every lime fill sets its own text colour', () => {
  const decoration = /animate-ping|aria-current=true/;
  expect(
    offenders((l) =>
      [...l.text.matchAll(/(?<![\w\]-])(hover:)?bg-lime(?![\w/-])/g)].some(
        ([, hover = '']) => !decoration.test(l.text) && !l.text.includes(`${hover}text-on-lime`),
      ),
    ),
  ).toEqual([]);
});

// Tailwind's default dark variant follows the OS and would disagree with the toggle.
test('the dark variant follows data-theme', () => {
  expect(read('styles/app.css')).toContain(
    "@custom-variant dark (&:where([data-theme='dark'], [data-theme='dark'] *));",
  );
});

test('native controls follow the theme', () => {
  expect(read('styles/tokens.css')).toMatch(/color-scheme:\s*light;[\s\S]*color-scheme:\s*dark;/);
});

test('the read tick uses the accent made for solid fills', () => {
  expect(read('components/app/messenger/Thread.tsx')).toContain("read ? 'text-on-solid-accent'");
});
