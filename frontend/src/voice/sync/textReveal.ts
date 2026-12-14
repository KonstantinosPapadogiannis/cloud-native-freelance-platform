/**
 * Shows an answer together with its voice (§8): each word appears when it is about to be said. The words that
 * wait are painted transparent through the CSS Custom Highlight API, over the text React rendered, so the DOM of
 * the messages never changes and a screen reader has the whole text from the start. The sound gives the pace per
 * sentence; within a sentence the words are spread evenly over its duration. A transparent word still leaves its
 * bullet or its box on the screen, so what lies wholly after the last word shown is hidden by a sheet of ours.
 */
import type { SpeechProgress } from '../tts/answerSpeaker';
import { mapWords, type Word } from './textMap';

export type TextReveal = {
  /** False when the browser has no Highlight API: the text then simply shows as it arrives. */
  readonly supported: boolean;
  /** Starts hiding what is not yet said in the message that is child `index` of the log. */
  follow(target: { log: Element; index: number; progress: () => SpeechProgress }): void;
  /** The message text (markdown) that is on the screen. */
  source(text: string): void;
  showAll(): void;
};

/** Longest time text may wait while nothing is heard: before the first sound, or if a sentence is late. */
const PATIENCE_MS = 3000;
const FADE_MS = 140;
const FADE_STEP_MS = 70;

const HIDE = 'w-hide';
const FADES = ['w-f1', 'w-f2'] as const;

const rangeOf = (from: Word, to: Word) =>
  new StaticRange({
    startContainer: from.node,
    startOffset: from.start,
    endContainer: to.node,
    endOffset: to.end,
  });

const nth = (e: Element) => ` > :nth-child(${[...e.parentElement!.children].indexOf(e) + 1})`;

/** Selects every element of the message that starts after `node`, or all of them without one. */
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

export function createTextReveal({ reducedMotion }: { reducedMotion: () => boolean }): TextReveal {
  const supported = typeof Highlight !== 'undefined' && typeof CSS !== 'undefined' && 'highlights' in CSS;

  let target: Parameters<TextReveal['follow']>[0] | null = null;
  let text = '';
  let words: Word[] | null = null;
  /** Offset in the message text up to which words show. Only grows, so no word is ever taken back. */
  let shown = 0;
  let silentSince = 0;
  /** The voice is late: until it is heard again, text shows as it arrives. */
  let late = false;
  let fading: { at: number; since: number }[] = [];
  let painted = '';
  let frame = 0;

  let sheet: CSSStyleSheet | null = null;

  /** Opacity, not visibility: a screen reader must still find it. */
  function hideAfter(root: Element, index: number, node: Node | null) {
    const selector = selectAfter(root, `[role='log'] > :nth-child(${index + 1}) .assistant-md`, node);
    if (!sheet) {
      sheet = new CSSStyleSheet();
      document.adoptedStyleSheets.push(sheet);
    }
    sheet.replaceSync(selector && `${selector} { opacity: 0 }`);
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

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    target = null;
    words = null;
    painted = '';
    if (supported) [HIDE, ...FADES].forEach((name) => set(name, []));
    const at = sheet ? document.adoptedStyleSheets.indexOf(sheet) : -1;
    if (at >= 0) document.adoptedStyleSheets.splice(at, 1);
    sheet = null;
  }

  /** Moves `shown` to where the voice is. Returns false when everything may show. */
  function follow(now: number, progress: SpeechProgress, all: Word[]): boolean {
    if (progress.rest) return false;
    const before = shown;
    shown = Math.max(shown, progress.said);
    if (progress.piece) {
      silentSince = now;
      late = false;
      const { from, to, part } = progress.piece;
      const piece = all.filter((w) => w.at >= from && w.at < to);
      const last = piece[Math.min(piece.length - 1, Math.floor(part * piece.length))];
      if (last) shown = Math.max(shown, last.at + 1);
    } else if (late || now - silentSince >= PATIENCE_MS) {
      late = true;
      shown = Math.max(shown, text.length);
    } else if (!all.some((w) => w.at >= shown)) {
      silentSince = now; // nothing is waiting
    }
    fading = fading.filter((w) => now - w.since < FADE_MS);
    if (progress.piece && shown > before && !reducedMotion()) {
      for (const w of all) if (w.at >= before && w.at < shown) fading.push({ at: w.at, since: now });
    }
    return true;
  }

  function paint(now: number) {
    if (!target) return;
    const message = target.log.isConnected ? target.log.children[target.index] : null;
    if (!message) {
      clear();
      return;
    }
    const root = message.querySelector('.assistant-md');
    if (!words) {
      words = root ? mapWords(root, text) : [];
      painted = '';
    }
    if (!follow(now, target.progress(), words)) {
      clear();
      return;
    }
    const waiting = words.findIndex((w) => w.at >= shown);
    const steps = FADES.map((_, step) =>
      words!.filter((w) =>
        fading.some((f) => f.at === w.at && Math.floor((now - f.since) / FADE_STEP_MS) === step),
      ),
    );
    const key = [waiting, ...steps.map((s) => s.map((w) => w.at).join())].join('|');
    if (key === painted) return;
    painted = key;
    set(HIDE, waiting < 0 ? [] : [rangeOf(words[waiting], words[words.length - 1])]);
    FADES.forEach((name, step) => set(name, steps[step].map((w) => rangeOf(w, w))));
    if (root && waiting >= 0) hideAfter(root, target.index, words[waiting - 1]?.node ?? null);
    else sheet?.replaceSync('');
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
      shown = 0;
      fading = [];
      late = false;
      silentSince = performance.now();
      observer!.observe(next.log, { subtree: true, childList: true, characterData: true });
      loop();
    },
    source(next) {
      if (next === text) return;
      text = next;
      words = null;
      if (target) paint(performance.now());
    },
    showAll: clear,
  };
}
