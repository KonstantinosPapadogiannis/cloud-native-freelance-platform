/** jsdom has no CSS Custom Highlight API and no sheets from script: this records both, and tells what they do. */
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

type Rule = { selector: string; body: string };

const parse = (text: string): Rule[] =>
  [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2].trim() }));

const outermost = (found: Element[]) => found.filter((e) => !found.some((other) => other !== e && other.contains(e)));

export function stubHighlights() {
  const registry = new Map<string, FakeHighlight>();
  vi.stubGlobal('Highlight', FakeHighlight);
  vi.stubGlobal('CSS', { highlights: registry });
  vi.stubGlobal('CSSStyleSheet', FakeSheet);
  const sheets: FakeSheet[] = [];
  Object.defineProperty(document, 'adoptedStyleSheets', { value: sheets, configurable: true });
  const rules = () => sheets.flatMap((s) => parse(s.rules));
  const matching = (test: (body: string) => boolean) =>
    outermost(rules().flatMap((r) => (test(r.body) ? [...document.querySelectorAll(r.selector)] : [])));
  /** The outermost elements no part of which may be seen yet: transparent, or out of the layout. */
  const unseen = () => matching((body) => /opacity: 0\b|clip-path/.test(body));
  /** Out of the layout, but still there for assistive technology. */
  const outOfSight = () => matching((body) => body.includes('clip-path'));
  /** The elements that fade in, with the delay of each in ms. */
  const entering = () =>
    rules().flatMap((r) => {
      if (!r.body.includes('animation: voice-enter')) return [];
      const delay = Number(/animation-delay: (\d+)ms/.exec(r.body)?.[1] ?? 0);
      return [...document.querySelectorAll(r.selector)].map((e) => ({ e, delay }));
    });
  /** The height in px that `e` is cut at, or null. */
  const cutAt = (e: Element) => {
    const rule = rules().find((r) => /max-height/.test(r.body) && e.matches(r.selector));
    return rule ? Number(/max-height: (\d+)px/.exec(rule.body)![1]) : null;
  };
  const text = (name: string) => [...(registry.get(name) ?? [])].map(textOf).join('|');
  return {
    registry,
    sheet: () => sheets.map((s) => s.rules).join('\n'),
    unseen,
    outOfSight,
    entering,
    cutAt,
    waiting: () => text('w-hide'),
    fading: () => [text('w-f1'), text('w-f2')],
  };
}

/**
 * jsdom lays nothing out. This puts the text of each `.assistant-md` on lines of `perLine` characters, 24 px
 * apart, the text itself 18 px high, with the first line at `top`.
 */
export function stubLines(perLine = 20, top = 100) {
  const LINE = 24;
  const at = (node: Node, offset: number) => {
    const root = (node instanceof Element ? node : node.parentElement)?.closest('.assistant-md');
    if (!root) return 0;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let count = 0;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n === node) return count + offset;
      count += n.textContent!.length;
    }
    return count;
  };
  const rect = (p: number) => new DOMRect(0, top + Math.floor(p / perLine) * LINE, 10, 18);
  const ranges = Range.prototype as unknown as Record<'getClientRects' | 'getBoundingClientRect', unknown>;
  ranges.getClientRects = function (this: Range) {
    return [rect(at(this.startContainer, this.startOffset))];
  };
  ranges.getBoundingClientRect = function (this: Range) {
    return rect(at(this.startContainer, this.startOffset));
  };
  const element = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return new DOMRect(0, this.matches('.assistant-md') || this.querySelector('.assistant-md') ? top : 0, 300, 0);
  });
  return () => {
    Reflect.deleteProperty(ranges, 'getClientRects');
    Reflect.deleteProperty(ranges, 'getBoundingClientRect');
    element.mockRestore();
  };
}
