/**
 * Keeps the line being said in sight, about a third down the messages (§8): the screen glides to each new line,
 * never to each word. Scrolling up by wheel, touch, keys or scrollbar lets go of it; the button of the bar, or
 * coming back down to the line, takes it up again.
 */
import type { Follower } from './textReveal';

/** Where the line being said sits, as a part of the height of the messages. */
const AT = 1 / 3;
/** The glide covers most of the way in this time, and nearly all of it in three times as long. */
const GLIDE_MS = 130;
/** Movement up to this many px is neither a scroll of the user nor a new line. */
const SLACK = 8;
const UP_KEYS = ['ArrowUp', 'PageUp', 'Home'];
const LOG = "[data-slot='assistant-panel'] [role='log']";

export type ScrollFollow = Follower & {
  /** Follows the voice again, after the user scrolled away. */
  attach(): void;
  /** Drops everything at once, the room under the list included: voice is closing. */
  dispose(): void;
};

const isField = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

function scrollerOf(log: Element): HTMLElement | null {
  for (let e = log.parentElement; e; e = e.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(e).overflowY)) return e;
  }
  return log.parentElement;
}

export function createScrollFollow({
  reducedMotion,
  onDetach,
}: {
  reducedMotion: () => boolean;
  onDetach(detached: boolean): void;
}): ScrollFollow {
  let log: Element | null = null;
  let box: HTMLElement | null = null;
  let sheet: CSSStyleSheet | null = null;
  /** Between `begin` and `release`. After it, only the room still in sight is left to take away. */
  let following = false;
  /** Empty px under the list, so that even its last line can sit a third down. */
  let room = 0;
  /** The line being said, in px from the top of what is scrolled; null before the first. */
  let line: number | null = null;
  /** Last scroll position known, to tell the user's scrolling up from the glide. */
  let last = 0;
  let detached = false;
  let frame = 0;
  let then = 0;
  let touch: number | null = null;

  const watch = new MutationObserver(() => done());

  function write() {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      document.adoptedStyleSheets.push(sheet);
    }
    const rules = [`${LOG} { padding-bottom: ${room}px; overflow-anchor: none }`];
    // The list scrolls its empty last element into view on every change; without a box that does nothing.
    if (following) rules.push(`${LOG} > :last-child:empty { display: none }`);
    sheet.replaceSync(rules.join('\n'));
  }

  function rest() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function done() {
    rest();
    watch.disconnect();
    if (box) {
      unlisten(box);
      box.removeEventListener('scroll', onScroll);
    }
    const at = sheet ? document.adoptedStyleSheets.indexOf(sheet) : -1;
    if (at >= 0) document.adoptedStyleSheets.splice(at, 1);
    sheet = null;
    following = false;
    line = null;
    log = null;
    box = null;
    if (detached) {
      detached = false;
      onDetach(false);
    }
  }

  /** Takes away the room below the screen: what is on it does not move. */
  function trim() {
    if (!box || !log?.isConnected) {
      done();
      return;
    }
    const below = Math.floor(box.scrollHeight - box.scrollTop - box.clientHeight);
    const left = Math.max(0, room - Math.max(0, below));
    if (left === 0) done();
    else if (left !== room) {
      room = left;
      write();
    }
  }

  const roomFor = (e: HTMLElement) => Math.ceil(e.clientHeight - e.clientHeight * AT);

  function target(e: HTMLElement) {
    const most = Math.max(0, e.scrollHeight - e.clientHeight);
    return Math.min(Math.max(0, Math.round((line ?? 0) - e.clientHeight * AT)), most);
  }

  function move(e: HTMLElement, y: number) {
    if (typeof e.scrollTo === 'function') e.scrollTo({ top: y, behavior: 'instant' });
    else e.scrollTop = y;
    last = e.scrollTop;
  }

  function step(now: number) {
    frame = 0;
    if (!box) return;
    const from = box.scrollTop;
    const gap = target(box) - from;
    if (gap === 0) return;
    const part = 1 - Math.exp(-Math.max(0, now - then) / GLIDE_MS);
    then = now;
    // At least one px at a time, or rounding would hold the glide just short of its end.
    move(box, from + Math.sign(gap) * Math.min(Math.abs(gap), Math.max(1, Math.abs(gap) * part)));
    if (box.scrollTop !== from) frame = requestAnimationFrame(step);
  }

  function glide() {
    if (!box || line === null) return;
    if (reducedMotion()) {
      rest();
      if (target(box) !== box.scrollTop) move(box, target(box));
    } else if (!frame) {
      then = performance.now();
      frame = requestAnimationFrame(step);
    }
  }

  function detach() {
    if (detached || line === null) return;
    detached = true;
    rest();
    onDetach(true);
  }

  /** The user means to scroll up, and there is something above. */
  function up() {
    if (box && box.scrollTop > 0) detach();
  }

  function onWheel(e: WheelEvent) {
    if (e.deltaY < 0 && !e.ctrlKey) up();
  }

  function onTouchStart(e: TouchEvent) {
    touch = e.touches[0]?.clientY ?? null;
  }

  function onTouchMove(e: TouchEvent) {
    const y = e.touches[0]?.clientY;
    if (touch !== null && y !== undefined && y - touch > SLACK) up();
  }

  function onKey(e: KeyboardEvent) {
    if (!isField(e.target) && (UP_KEYS.includes(e.key) || (e.key === ' ' && e.shiftKey))) up();
  }

  function onScroll() {
    if (!box) return;
    if (!following) {
      trim();
      return;
    }
    const y = box.scrollTop;
    if (detached) {
      if (y < target(box) - 2) return;
      detached = false;
      last = y;
      onDetach(false);
      return;
    }
    // At the very bottom it was pushed up by a list that got shorter, not by the user.
    const bottom = box.scrollHeight - box.clientHeight;
    if (y < last - SLACK && y < bottom - 1) detach();
    else last = y;
  }

  function listen(e: HTMLElement) {
    e.addEventListener('wheel', onWheel, { passive: true });
    e.addEventListener('touchstart', onTouchStart, { passive: true });
    e.addEventListener('touchmove', onTouchMove, { passive: true });
    e.addEventListener('keydown', onKey);
  }

  function unlisten(e: HTMLElement) {
    e.removeEventListener('wheel', onWheel);
    e.removeEventListener('touchstart', onTouchStart);
    e.removeEventListener('touchmove', onTouchMove);
    e.removeEventListener('keydown', onKey);
  }

  return {
    begin(next) {
      done();
      log = next;
      box = scrollerOf(next);
      if (!box) return;
      following = true;
      touch = null;
      last = box.scrollTop;
      room = roomFor(box);
      write();
      listen(box);
      box.addEventListener('scroll', onScroll, { passive: true });
    },
    line(top, bottom) {
      if (!box || !following) return;
      if (room !== roomFor(box)) {
        room = roomFor(box);
        write();
      }
      const y = top - box.getBoundingClientRect().top - box.clientTop + box.scrollTop;
      if (line !== null && Math.abs(y - line) < Math.max(SLACK, (bottom - top) / 2)) return;
      line = y;
      if (!detached) glide();
    },
    attach() {
      if (!detached) return;
      detached = false;
      if (box) last = box.scrollTop;
      onDetach(false);
      glide();
    },
    release() {
      if (!box || !log || !following) return;
      following = false;
      rest();
      unlisten(box);
      if (detached) {
        detached = false;
        onDetach(false);
      }
      watch.observe(log, { childList: true });
      write();
      trim();
      // Once more when what follows the text is back in the layout.
      if (box) frame = requestAnimationFrame(trim);
    },
    dispose: done,
  };
}
