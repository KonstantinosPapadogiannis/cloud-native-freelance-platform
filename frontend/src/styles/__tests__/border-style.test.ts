import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const src = path.resolve(import.meta.dirname, '../..');
// A string literal (', " or `) that holds the class among others.
const borderSolid = /(["'`])(?:(?!\1).)*\bborder-solid\b(?:(?!\1).)*\1/;

// The theme defines a colour named "solid", so border-solid also sets border-color: var(--color-solid) and draws
// every divider in full ink. Preflight already makes borders solid, so the class is never needed.
test('no class list uses border-solid, which also sets the colour named "solid"', () => {
  const offenders = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !file.split(path.sep).includes('__tests__'))
    .filter((file) => borderSolid.test(readFileSync(path.join(src, file), 'utf8')));
  expect(offenders).toEqual([]);
});
