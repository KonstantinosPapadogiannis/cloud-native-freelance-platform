import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const src = path.resolve(import.meta.dirname, '../..');
const app = readFileSync(path.join(src, 'styles/app.css'), 'utf8');

test.each(['index.css', 'App.css', 'styles/auth.css'])('legacy stylesheet %s is gone', (file) => {
  expect(existsSync(path.join(src, file))).toBe(false);
});

test('no third-party font is loaded', () => {
  expect(app).not.toMatch(/Poppins|fonts\.googleapis/);
});

// Tailwind runs without preflight, so the page needs its own reset of the native body margin.
test('body has no native margin and sits on the page background', () => {
  expect(app).toMatch(/\bbody\s*\{[^}]*margin:\s*0;[^}]*background:\s*var\(--bg\);/);
});
