import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubHighlights } from '../testing/fakeHighlights';
import { createScrollFollow, type ScrollFollow } from './scrollFollow';

/** The top of the scrolled list of messages on the screen, in client px. */
const TOP = 50;

let highlights: ReturnType<typeof stubHighlights>;
let reduced: boolean;
let detached: ReturnType<typeof vi.fn<(detached: boolean) => void>>;
let follow: ScrollFollow;

/**
 * The panel's messages in a scrolled box. jsdom lays nothing out: the heights and the scroll position live here,
 * and the room the follower asks for (padding under the list) adds to the height of the content.
 */
function setUp({ height = 600, content = 2000 } = {}) {
  document.body.innerHTML =
    '<div data-slot="assistant-panel"><div data-testid="box" style="overflow-y: auto">' +
    '<div role="log"><div>Ερώτηση</div><div>Απάντηση</div><div></div></div><p>Ειδοποίηση</p></div></div>';
  const box = document.querySelector<HTMLElement>('[data-testid="box"]')!;
  const log = box.querySelector('[role="log"]')!;
  const view = { height, content, top: 0 };
  const moves: number[] = [];
  const room = () => Number(/padding-bottom: (\d+)px/.exec(highlights.sheet())?.[1] ?? 0);
  const max = () => Math.max(0, view.content + room() - view.height);
  Object.defineProperties(box, {
    clientHeight: { get: () => view.height, configurable: true },
    scrollHeight: { get: () => view.content + room(), configurable: true },
    scrollTop: {
      get: () => view.top,
      set: (y: number) => void (view.top = Math.min(Math.max(0, y), max())),
      configurable: true,
    },
  });
  box.getBoundingClientRect = () => new DOMRect(0, TOP, 300, view.height);
  // As in a browser, the scroll event comes after the scroll, not inside it.
  box.scrollTo = ((options: ScrollToOptions) => {
    box.scrollTop = options.top ?? box.scrollTop;
    moves.push(view.top);
    setTimeout(() => box.dispatchEvent(new Event('scroll')));
  }) as typeof box.scrollTo;
  return {
    box,
    log,
    view,
    moves,
    room,
    /** The line being said, `y` px from the top of the content. */
    lineAt: (y: number, high = 18) => follow.line(TOP + y - view.top, TOP + y - view.top + high),
    /** The user scrolls the list, by the scrollbar or otherwise. */
    scroll(y: number) {
      box.scrollTop = y;
      box.dispatchEvent(new Event('scroll'));
    },
    touch(type: 'touchstart' | 'touchmove', y: number) {
      const event = new Event(type);
      Object.defineProperty(event, 'touches', { value: [{ clientY: y }] });
      box.dispatchEvent(event);
    },
  };
}

const frames = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  highlights = stubHighlights();
  reduced = false;
  detached = vi.fn<(detached: boolean) => void>();
  follow = createScrollFollow({ reducedMotion: () => reduced, onDetach: detached });
});

afterEach(() => {
  follow.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('the line being said, a third down the messages', () => {
  it('glides there instead of jumping', async () => {
    const { log, view, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    await frames(16);
    expect(view.top).toBeGreaterThan(0);
    expect(view.top).toBeLessThan(400);
    await frames(1000);
    expect(view.top).toBe(800);
  });

  it('moves once per line, not once per word', async () => {
    const { log, view, moves, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    const glided = moves.length;
    lineAt(1003);
    lineAt(1000, 18);
    await frames(500);
    expect(moves).toHaveLength(glided);
    lineAt(1024);
    await frames(1000);
    expect(view.top).toBe(824);
  });

  it('starts from the top of the answer before its first word', async () => {
    const { log, view, moves, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000, 0);
    await frames(1000);
    const glided = moves.length;
    lineAt(1003);
    await frames(500);
    expect(moves).toHaveLength(glided);
    expect(view.top).toBe(800);
  });

  it('goes straight there under reduced motion', () => {
    reduced = true;
    const { log, view, moves, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    expect(view.top).toBe(800);
    expect(moves).toEqual([800]);
  });

  it('never scrolls past the top', async () => {
    const { log, view, moves, lineAt } = setUp();
    follow.begin(log);
    lineAt(120);
    await frames(1000);
    expect(view.top).toBe(0);
    expect(moves).toEqual([]);
  });

  it('leaves room under the list, so that even its last line can sit there', async () => {
    const { log, view, room, lineAt } = setUp({ content: 1100 });
    follow.begin(log);
    expect(room()).toBe(400);
    expect(highlights.sheet()).toContain('overflow-anchor: none');
    lineAt(1000);
    await frames(1000);
    expect(view.top).toBe(800);
  });

  it('keeps the list from scrolling to its own end meanwhile', () => {
    const { log } = setUp();
    follow.begin(log);
    const rule = /([^{}\n]+)\{ display: none \}/.exec(highlights.sheet());
    expect(rule).not.toBeNull();
    expect(log.lastElementChild!.matches(rule![1])).toBe(true);
    expect([...log.children].slice(0, -1).some((e) => e.matches(rule![1]))).toBe(false);
  });
});

describe('the user scrolls away', () => {
  async function following(options?: { height?: number; content?: number }) {
    const panel = setUp(options);
    follow.begin(panel.log);
    panel.lineAt(1000);
    await frames(1000);
    return panel;
  }

  it('lets go for the wheel turned up, and stays where the user is', async () => {
    const { box, view, scroll, lineAt } = await following();
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
    expect(detached).toHaveBeenLastCalledWith(true);
    scroll(700);
    lineAt(1024);
    lineAt(1048);
    await frames(1000);
    expect(view.top).toBe(700);
    expect(detached).toHaveBeenCalledTimes(1);
  });

  it('does not let go for the wheel turned down, or a pinch', async () => {
    const { box } = await following();
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: 40 }));
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, ctrlKey: true }));
    expect(detached).not.toHaveBeenCalled();
  });

  it('lets go for a finger drawn down the screen, past a tremor', async () => {
    const { touch } = await following();
    touch('touchstart', 300);
    touch('touchmove', 304);
    expect(detached).not.toHaveBeenCalled();
    touch('touchmove', 320);
    expect(detached).toHaveBeenLastCalledWith(true);
  });

  it('lets go for the keys that scroll up, but not inside a field', async () => {
    const { log } = await following();
    const press = (target: Element, key: string, shiftKey = false) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
    const field = document.createElement('textarea');
    log.children[1].append(field);
    press(field, 'ArrowUp');
    press(log.children[1], 'ArrowDown');
    press(log.children[1], ' ');
    expect(detached).not.toHaveBeenCalled();
    press(log.children[1], ' ', true);
    expect(detached).toHaveBeenLastCalledWith(true);
  });

  it.each(['ArrowUp', 'PageUp', 'Home'])('lets go for %s', async (key) => {
    const { log } = await following();
    log.children[1].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(detached).toHaveBeenLastCalledWith(true);
  });

  it('lets go for the scrollbar drawn up', async () => {
    const { scroll } = await following();
    scroll(500);
    expect(detached).toHaveBeenLastCalledWith(true);
  });

  it('does not take its own scrolling for the user', async () => {
    const { log, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    lineAt(400);
    await frames(1000);
    expect(detached).not.toHaveBeenCalled();
  });

  it('takes no notice of the wheel while there is nothing above', async () => {
    const { log, box, lineAt } = setUp();
    follow.begin(log);
    lineAt(120);
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
    expect(detached).not.toHaveBeenCalled();
  });

  it('follows again when the user comes back down to the line', async () => {
    const { box, view, scroll, lineAt } = await following();
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
    scroll(600);
    lineAt(1024);
    scroll(700);
    expect(detached).toHaveBeenCalledTimes(1);
    scroll(824);
    expect(detached).toHaveBeenLastCalledWith(false);
    lineAt(1048);
    await frames(1000);
    expect(view.top).toBe(848);
  });

  it('follows again from the button, gliding back', async () => {
    const { box, view, scroll, lineAt } = await following();
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
    scroll(300);
    lineAt(1024);
    follow.attach();
    expect(detached).toHaveBeenLastCalledWith(false);
    await frames(16);
    expect(view.top).toBeGreaterThan(300);
    expect(view.top).toBeLessThan(824);
    await frames(1000);
    expect(view.top).toBe(824);
  });
});

describe('the voice is done with the text', () => {
  it('stops following, and hands the end of the list back to it', async () => {
    const { log, box, view, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    follow.release();
    expect(highlights.sheet()).not.toContain('display: none');
    lineAt(1200);
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
    await frames(1000);
    expect(view.top).toBe(800);
    expect(detached).not.toHaveBeenCalled();
  });

  it('gives the button up with it', async () => {
    const { log, box, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    box.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
    follow.release();
    expect(detached).toHaveBeenLastCalledWith(false);
  });

  it('keeps the room in sight until it can go without moving the screen', async () => {
    const { log, view, room, scroll, lineAt } = setUp({ content: 1100 });
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    follow.release();
    expect(room()).toBe(300);
    expect(view.top).toBe(800);
    view.content = 1250; // the sources come in
    await frames(16);
    expect(room()).toBe(150);
    expect(view.top).toBe(800);
    scroll(600);
    expect(highlights.sheet()).toBe('');
  });

  it('takes the room away when the next message comes', async () => {
    const { log, room, lineAt } = setUp({ content: 1100 });
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    follow.release();
    expect(room()).toBe(300);
    log.insertBefore(document.createElement('div'), log.lastElementChild);
    await frames(0);
    expect(highlights.sheet()).toBe('');
  });

  it('takes it away at once when voice closes', async () => {
    const { log, lineAt } = setUp({ content: 1100 });
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    follow.release();
    follow.dispose();
    expect(highlights.sheet()).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves nothing behind when the room is out of sight', async () => {
    const { log, lineAt } = setUp();
    follow.begin(log);
    lineAt(1000);
    await frames(1000);
    follow.release();
    expect(highlights.sheet()).toBe('');
    await frames(100);
    expect(vi.getTimerCount()).toBe(0);
  });
});
