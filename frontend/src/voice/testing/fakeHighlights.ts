/** jsdom has no CSS Custom Highlight API and no sheets from script: this records both, and tells what they hide. */
import { vi } from 'vitest';

class FakeHighlight extends Set<AbstractRange> {
  constructor(...ranges: AbstractRange[]) {
    super(ranges);
  }
}

class FakeSheet {
  rules = '';
  replaceSync(rules: string) {
    this.rules = rules;
  }
}

const textOf = (r: AbstractRange) => {
  const range = document.createRange();
  range.setStart(r.startContainer, r.startOffset);
  range.setEnd(r.endContainer, r.endOffset);
  return range.toString();
};

export function stubHighlights() {
  const registry = new Map<string, FakeHighlight>();
  vi.stubGlobal('Highlight', FakeHighlight);
  vi.stubGlobal('CSS', { highlights: registry });
  vi.stubGlobal('CSSStyleSheet', FakeSheet);
  const sheets: FakeSheet[] = [];
  Object.defineProperty(document, 'adoptedStyleSheets', { value: sheets, configurable: true });
  /** The outermost elements no part of which may be seen yet. */
  const unseen = () => {
    const rules = sheets.map((s) => s.rules).join('');
    const found = rules ? [...document.querySelectorAll(rules.slice(0, rules.indexOf('{')))] : [];
    return found.filter((e) => !found.some((other) => other !== e && other.contains(e)));
  };
  const text = (name: string) => [...(registry.get(name) ?? [])].map(textOf).join('|');
  return { registry, unseen, waiting: () => text('w-hide'), fading: () => [text('w-f1'), text('w-f2')] };
}
