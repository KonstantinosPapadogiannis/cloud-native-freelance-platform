import { describe, expect, it } from 'vitest';
import el from '../el';

function collect(node: unknown, path: string, out: [string, string][]) {
  if (typeof node === 'string') out.push([path, node]);
  else if (typeof node === 'function') {
    // Sample every function with realistic arguments.
    const sample = (node as (...a: unknown[]) => unknown)('4,5', 3, 'Μαρία');
    if (typeof sample === 'string') out.push([path + '()', sample]);
  } else if (Array.isArray(node)) node.forEach((n, i) => collect(n, `${path}[${i}]`, out));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) collect(v, path ? `${path}.${k}` : k, out);
}

describe('el copy', () => {
  const strings: [string, string][] = [];
  collect(el, '', strings);

  it('has no empty strings', () => {
    for (const [path, text] of strings) expect(text.trim(), path).not.toBe('');
  });

  it('uses Greek punctuation only', () => {
    for (const [path, text] of strings) {
      if (/[Α-Ωα-ω]/.test(text)) {
        expect(text, path).not.toMatch(/\?/);
        expect(text, path).not.toMatch(/"/);
      }
    }
  });

  it('pluralises review and freelancer counts', () => {
    expect(el.profile.reviewCount(1)).toBe('1 κριτική');
    expect(el.profile.reviewCount(3)).toBe('3 κριτικές');
    expect(el.talent.results(1)).toBe('1 freelancer');
    expect(el.landing.stickerLabel('4,9', 120)).toBe('★ 4,9 από 120 κριτικές');
  });
});
