import { readFileSync } from 'node:fs';
import path from 'node:path';

const css = readFileSync(path.resolve(import.meta.dirname, '../app.css'), 'utf8');
const base = css.slice(css.indexOf('@layer base'), css.indexOf('/* shadcn theme'));

test('colour is set on the v2 root only, so descendants can override it by inheritance', () => {
  const descendantRule = base.match(/\[data-ui='v2'\]\s*\*[^{]*\{[^}]*\}/g) ?? [];
  expect(descendantRule.join('\n')).not.toMatch(/(^|[;\s{])color\s*:/);
});

test('links inside v2 inherit colour and are not underlined', () => {
  expect(base).toMatch(/\[data-ui='v2'\]\s+a\s*\{[^}]*color:\s*inherit[^}]*text-decoration:\s*none/s);
});

test('text without spaces wraps inside v2 instead of widening the page', () => {
  expect(base).toMatch(/\[data-ui='v2'\]\s*\{[^}]*overflow-wrap:\s*anywhere/s);
});
