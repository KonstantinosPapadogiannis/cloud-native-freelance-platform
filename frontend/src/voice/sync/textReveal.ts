/**
 * Shows an answer together with its voice (§8): the answer grows as it is said, and what is seen of it ends with
 * the line being said. Nothing here changes the DOM of the messages, and a screen reader has the whole answer
 * from the start: only the CSS Custom Highlight API and a sheet of ours act on what is painted.
 * - On the line being said, the words that wait are painted transparent.
 * - The lines after it are cut off by a height limit on the text, so they take no room.
 * - What lies wholly after the last word shown (a bullet, a box) is transparent as well.
 * - What follows the text (records, sources, cards) is out of the layout, in the pattern that keeps it for
 *   assistive technology, until the voice is done with the text. It then fades in, one after another.
 * The sound gives the pace per sentence; within a sentence the words are spread evenly over its duration.
 */
import type { SpeechProgress } from '../tts/answerSpeaker';
import { mapWords, type Word } from './textMap';

/** Keeps the line being said on the screen. */
export type Follower = {
  /** A new answer is about to be said in `log`. */
  begin(log: Element): void;
  /** Where the voice is, in client px: the line of the last word heard, or the top of the answer before it. */
  line(top: number, bottom: number): void;
  /** The voice is done with the text, or stopped. */
  release(): void;
};

export type TextReveal = {
  /** False when the browser has no Highlight API: the text then simply shows as it arrives. */
  readonly supported: boolean;
  /** Starts holding back what is not yet said in the message that is child `index` of the log. */
  follow(target: { log: Element; index: number; progress: () => SpeechProgress }): void;
  /**
   * The message text (markdown) that is on the screen, and how many elements of the message follow the text:
   * MessageList puts the records, then the sources, then the cards after it.
   */
  source(text: string, after?: number): void;
  showAll(): void;
};

/** Longest time text may wait while nothing is heard: before the first sound, or if a sentence is late. */
const PATIENCE_MS = 3000;
const FADE_MS = 140;
const FADE_STEP_MS = 70;
/** What follows the text fades in, each element this long after the one before it. */
const ENTER_MS = 200;
const ENTER_STEP_MS = 80;
/** Waiting words looked at to find where the next line starts: far more than a line holds. */
const LINE_SCAN = 200;

const HIDE = 'w-hide';
const FADES = ['w-f1', 'w-f2'] as const;
/** Out of the layout but kept for assistive technology. voice.css gives --voice-unsaid its value. */
const OUT_OF_SIGHT =
  'position: var(--voice-unsaid); width: 1px; height: 1px; margin: -1px; padding: 0; overflow: clip; ' +
  'clip-path: inset(50%); white-space: nowrap';

const rangeOf = (from: Word, to: Word) =>
  new StaticRange({
    startContainer: from.node,
    startOffset: from.start,
    endContainer: to.node,
    endOffset: to.end,
  });

/** Where a word is painted; nothing where the browser cannot tell (jsdom). */
function rectsOf(w: Word): DOMRect[] {
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return [];
  range.setStart(w.node, w.start);
  range.setEnd(w.node, w.end);
  return [...range.getClientRects()];
}

/**
 * The height, in px from the top of the text, that ends the text with the line of the last word shown: halfway
 * to the next line that has a word waiting. Null when no such line follows.
 */
function cutAt(root: Element, all: Word[], waiting: number): number | null {
  if (waiting === 0) return 0;
  const last = rectsOf(all[waiting - 1]).at(-1);
  if (!last) return null;
  for (let i = waiting; i < Math.min(all.length, waiting + LINE_SCAN); i++) {
    const next = rectsOf(all[i])[0];
    if (next && next.top >= last.bottom - 1) {
      return Math.max(0, Math.round((last.bottom + next.top) / 2 - root.getBoundingClientRect().top));
    }
  }
  return null;
}

const nth = (e: Element) => ` > :nth-child(${[...e.parentElement!.children].indexOf(e) + 1})`;

/** Selects every element of the text that starts after `node`, or all of them without one. */
function selectAfter(root: Element, base: string, node: Node | null): string {
  if (!node) return `${base} > *`;
  const found: string[] = [];
  for (let n: Node = node; n !== root; n = n.parentNode!) {
    let next = n.nextSibling;
    while (next && !(next instanceof Element)) next = next.nextSibling;
    if (!next) continue;
    let path = '';
    for (let e = next.parentElement!; e !== root; e = e.parentElement!) path = nth(e) + path;
    const from = [...next.parentElement!.children].indexOf(next) + 1;
    found.push(`${base}${path} > :nth-child(n + ${from})`);
  }
  return found.join(', ');
}

export function createTextReveal({
  reducedMotion,
  follower,
}: {
  reducedMotion: () => boolean;
  follower?: Follower;
}): TextReveal {
  const supported = typeof Highlight !== 'undefined' && typeof CSS !== 'undefined' && 'highlights' in CSS;

  let target: Parameters<TextReveal['follow']>[0] | null = null;
  let text = '';
  /** How many elements of the message follow the text. */
  let trail = 0;
  let words: Word[] | null = null;
  /** Offset in the message text up to which words show. Only grows, so no word is ever taken back. */
  let shown = 0;
  /** Offset up to which words have been heard: `shown` runs ahead of it while the voice is late. */
  let voiced = 0;
  let silentSince = 0;
  /** The voice is late: until it is heard again, text shows as it arrives. */
  let late = false;
  /** What follows the text has been shown, and stays so. */
  let released = false;
  let fading: { at: number; since: number }[] = [];
  let painted = '';
  let frame = 0;
  /** As last painted: the first word waiting, and how many elements after the text are kept out. */
  let waiting = -1;
  let kept = 0;
  let begun = false;
  let entering = 0;

  let sheet: CSSStyleSheet | null = null;

  function write(rules: string[]) {
    if (!rules.length) {
      drop();
      return;
    }
    if (!sheet) {
      sheet = new CSSStyleSheet();
      document.adoptedStyleSheets.push(sheet);
    }
    sheet.replaceSync(rules.join('\n'));
  }

  function drop() {
    clearTimeout(entering);
    entering = 0;
    const at = sheet ? document.adoptedStyleSheets.indexOf(sheet) : -1;
    if (at >= 0) document.adoptedStyleSheets.splice(at, 1);
    sheet = null;
  }

  const observer = supported
    ? new MutationObserver(() => {
        words = null;
        paint(performance.now());
      })
    : null;

  function set(name: string, ranges: AbstractRange[]) {
    if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
    else CSS.highlights.delete(name);
  }

  /** Stops following the voice. The sheet stays: it may still bring in what follows the text. */
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    target?.log.removeEventListener('focusin', onFocus);
    target = null;
    words = null;
    painted = '';
    waiting = -1;
    kept = 0;
    if (supported) [HIDE, ...FADES].forEach((name) => set(name, []));
    if (begun) {
      begun = false;
      follower?.release();
    }
  }

  function clear() {
    stop();
    drop();
  }

  /** How many elements after the text to keep out: never the text, nor the label before it. */
  function keptOut(message: Element, root: Element | null): number {
    if (released || trail === 0) return 0;
    const children = [...message.children];
    const after = root ? children.length - 1 - children.indexOf(root) : children.length - 1;
    return Math.max(0, Math.min(trail, after));
  }

  /** The voice is done with the text: all of it shows, and what follows it comes in. */
  function finish(message: Element, root: Element | null) {
    const count = keptOut(message, root);
    const base = `[role='log'] > :nth-child(${target!.index + 1})`;
    stop();
    if (!count || reducedMotion()) {
      drop();
      return;
    }
    const rules: string[] = [];
    for (let k = 0; k < count; k++) {
      rules.push(
        `${base} > :nth-last-child(${count - k}) { animation: voice-enter ${ENTER_MS}ms cubic-bezier(0.22,1,0.36,1) ` +
          `both; animation-delay: ${k * ENTER_STEP_MS}ms }`,
      );
    }
    write(rules);
    entering = window.setTimeout(drop, (count - 1) * ENTER_STEP_MS + ENTER_MS + 20);
  }

  /** Moves `shown` and `voiced` to where the voice is. */
  function advance(now: number, progress: SpeechProgress, all: Word[]) {
    const before = shown;
    shown = Math.max(shown, progress.said);
    voiced = Math.max(voiced, progress.said);
    if (progress.piece) {
      silentSince = now;
      late = false;
      const { from, to, part } = progress.piece;
      const piece = all.filter((w) => w.at >= from && w.at < to);
      const last = piece[Math.min(piece.length - 1, Math.floor(part * piece.length))];
      if (last) {
        shown = Math.max(shown, last.at + 1);
        voiced = Math.max(voiced, last.at + 1);
      }
    } else if (late || now - silentSince >= PATIENCE_MS) {
      late = true;
      released = true;
      shown = Math.max(shown, text.length);
    } else if (!all.some((w) => w.at >= shown)) {
      silentSince = now; // nothing is waiting
    }
    fading = fading.filter((w) => now - w.since < FADE_MS);
    if (progress.piece && shown > before && !reducedMotion()) {
      for (const w of all) if (w.at >= before && w.at < shown) fading.push({ at: w.at, since: now });
    }
  }

  function paint(now: number) {
    if (!target) return;
    const message = target.log.isConnected ? target.log.children[target.index] : null;
    if (!message) {
      clear();
      return;
    }
    const root = message.querySelector(':scope > .assistant-md');
    if (!words) {
      words = root ? mapWords(root, text) : [];
      painted = '';
    }
    const progress = target.progress();
    if (progress.rest) {
      finish(message, root);
      return;
    }
    advance(now, progress, words);
    const all = words;
    waiting = all.findIndex((w) => w.at >= shown);
    kept = keptOut(message, root);
    let heard = -1;
    while (heard + 1 < all.length && all[heard + 1].at < voiced) heard++;
    const steps = FADES.map((_, step) =>
      all.filter((w) => fading.some((f) => f.at === w.at && Math.floor((now - f.since) / FADE_STEP_MS) === step)),
    );
    const width = root?.clientWidth ?? 0;
    const key = [waiting, heard, kept, width, ...steps.map((s) => s.map((w) => w.at).join())].join('|');
    if (key === painted) return;
    painted = key;
    set(HIDE, waiting < 0 ? [] : [rangeOf(all[waiting], all[all.length - 1])]);
    FADES.forEach((name, step) => set(name, steps[step].map((w) => rangeOf(w, w))));

    const base = `[role='log'] > :nth-child(${target.index + 1})`;
    const rules: string[] = [];
    if (root && waiting >= 0) {
      // Opacity, not visibility: a screen reader must still find it.
      const after = selectAfter(root, `${base} > .assistant-md`, all[waiting - 1]?.node ?? null);
      if (after) rules.push(`${after} { opacity: 0 }`);
      const cut = cutAt(root, all, waiting);
      if (cut !== null) {
        // The text lays its parts out in a column: none of them may be squeezed to fit the limit.
        rules.push(`${base} > .assistant-md { max-height: ${cut}px; overflow-y: clip }`);
        rules.push(`${base} > .assistant-md > * { min-height: min-content }`);
      }
    }
    if (kept) rules.push(`${base} > :nth-last-child(-n + ${kept}) { ${OUT_OF_SIGHT} }`);
    write(rules);

    const rect = heard >= 0 ? rectsOf(all[heard]).at(-1) : undefined;
    const top = rect?.top ?? (root ?? message).getBoundingClientRect().top;
    follower?.line(top, rect?.bottom ?? top);
  }

  /** Focus must never land on something not yet seen: then everything shows. */
  /** The browser scrolled to where it was; with all of the text in place, it has moved further down. */
  function showFocused(e: Element) {
    clear();
    e.scrollIntoView?.(false);
  }

  function onFocus(event: Event) {
    const focused = event.target as Element;
    const message = target?.log.children[target.index];
    if (!message?.contains(focused) || !words) return;
    const children = [...message.children];
    if (kept && children.slice(-kept).some((c) => c.contains(focused))) {
      showFocused(focused);
      return;
    }
    const root = message.querySelector(':scope > .assistant-md');
    if (!root?.contains(focused) || waiting < 0) return;
    const last = words[waiting - 1];
    if (!last || last.node.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING) showFocused(focused);
  }

  function loop() {
    paint(performance.now());
    frame = target ? requestAnimationFrame(loop) : 0;
  }

  return {
    supported,
    follow(next) {
      clear();
      if (!supported) return;
      target = next;
      text = '';
      trail = 0;
      shown = 0;
      voiced = 0;
      fading = [];
      late = false;
      released = false;
      silentSince = performance.now();
      observer!.observe(next.log, { subtree: true, childList: true, characterData: true });
      next.log.addEventListener('focusin', onFocus);
      begun = Boolean(follower);
      follower?.begin(next.log);
      loop();
    },
    source(next, after = 0) {
      if (next === text && after === trail) return;
      if (next !== text) words = null;
      text = next;
      trail = after;
      if (target) paint(performance.now());
    },
    showAll: clear,
  };
}
