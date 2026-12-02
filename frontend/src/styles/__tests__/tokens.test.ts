import { readFileSync } from 'node:fs';
import path from 'node:path';

// Read from disk: Vitest blanks CSS imports (even ?raw) while the Tailwind plugin is active.
const tokens = readFileSync(path.resolve(import.meta.dirname, '../tokens.css'), 'utf8');

test.each([
  ['--bg', '#F3F0EA'],
  ['--ink', '#141210'],
  ['--accent', '#FF6B35'],
  ['--lime', '#D7F25C'],
  ['--radius-md', '20px'],
  ['--radius-lg', '24px'],
  ['--radius-pill', '999px'],
])('token %s is %s', (name, value) => {
  expect(tokens).toMatch(new RegExp(`${name}:\\s*${value};`, 'i'));
});
