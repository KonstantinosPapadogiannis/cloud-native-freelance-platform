import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Markdown } from '@/components/assistant/Markdown';
import { stubHighlights, stubLines } from '../testing/fakeHighlights';
import type { SpeechProgress } from '../tts/answerSpeaker';
import { createTextReveal, type Follower, type TextReveal } from './textReveal';

const TEXT = 'Ένα δύο τρία τέσσερα. Πέντε έξι επτά οκτώ. Τέλος εδώ.';
const SECOND = TEXT.indexOf('. Πέντε') + 1;
const THIRD = TEXT.indexOf('. Τέλος') + 1;
const WAITING: SpeechProgress = { said: 0, piece: null, rest: false };

let hl: ReturnType<typeof stubHighlights>;
let reveal: TextReveal;
let progress: SpeechProgress;
let reduced: boolean;

/**
 * A log as MessageList renders it: each message a child, then an end marker. In the answer, a label for screen
 * readers, the text, then what follows the text (records, sources, cards).
 */
function Log({ answer, after = [] }: { answer: string; after?: string[] }) {
  return (
    <div role="log">
      <div>Ερώτηση</div>
      <div>
        <span>Ο βοηθός:</span>
        {answer !== '' && <Markdown>{answer}</Markdown>}
        {after.map((name) => (
          <section key={name} aria-label={name}>
            <button type="button">{name}</button>
          </section>
        ))}
      </div>
      <div />
    </div>
  );
}

const frames = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const during = (from: number, to: number, part: number, said = from): SpeechProgress => ({
  said,
  piece: { from, to, part },
  rest: false,
});

function start(answer = TEXT, after: string[] = []) {
  const view = render(<Log answer={answer} after={after} />);
  reveal.follow({ log: view.getByRole('log'), index: 1, progress: () => progress });
  reveal.source(answer, after.length);
  return {
    ...view,
    answer: (text: string) => (reveal.source(text, after.length), view.rerender(<Log answer={text} after={after} />)),
  };
}

const names = (found: Element[]) => found.map((e) => e.getAttribute('aria-label'));

beforeEach(() => {
  vi.useFakeTimers();
  hl = stubHighlights();
  reduced = false;
  progress = WAITING;
  reveal = createTextReveal({ reducedMotion: () => reduced });
});
afterEach(() => {
  reveal.showAll();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('text that follows the voice', () => {
  it('hides the answer until its sound starts', () => {
    start();
    expect(hl.waiting()).toBe(TEXT);
  });

  it('shows a sentence word by word while it is heard, and no word of the next', async () => {
    start();
    progress = during(0, SECOND, 0);
    await frames(20);
    expect(hl.waiting()).toBe(TEXT.slice(TEXT.indexOf('δύο')));
    progress = during(0, SECOND, 0.5);
    await frames(20);
    expect(hl.waiting()).toBe(TEXT.slice(TEXT.indexOf('τέσσερα')));
    progress = during(0, SECOND, 1);
    await frames(20);
    expect(hl.waiting()).toBe(TEXT.slice(TEXT.indexOf('Πέντε')));
  });

  it('shows the whole piece when its sound ends, even if the estimate fell behind', async () => {
    start();
    progress = during(0, SECOND, 0.3);
    await frames(20);
    progress = during(SECOND, THIRD, 0);
    await frames(20);
    expect(hl.waiting()).toBe(TEXT.slice(TEXT.indexOf('έξι')));
  });

  it('never takes back a word it has shown', async () => {
    start();
    progress = during(0, SECOND, 0.9);
    await frames(20);
    const before = hl.waiting();
    progress = during(0, SECOND, 0.2); // the duration turned out longer than the estimate
    await frames(20);
    expect(hl.waiting()).toBe(before);
  });

  it('fades each new word in two steps over 140 ms', async () => {
    start();
    progress = during(0, SECOND, 0);
    await frames(20);
    expect(hl.fading()).toEqual(['Ένα', '']);
    await frames(80);
    expect(hl.fading()).toEqual(['', 'Ένα']);
    await frames(80);
    expect(hl.fading()).toEqual(['', '']);
  });

  it('has no fade under reduced motion, but still goes word by word', async () => {
    reduced = true;
    start();
    progress = during(0, SECOND, 0.5);
    await frames(20);
    expect(hl.fading()).toEqual(['', '']);
    expect(hl.waiting()).toBe(TEXT.slice(TEXT.indexOf('τέσσερα')));
  });

  it('shows the rest when nothing more will be said, and leaves nothing behind', async () => {
    start();
    progress = during(0, SECOND, 0.5);
    await frames(20);
    progress = { said: THIRD, piece: null, rest: true };
    await frames(20);
    expect(hl.waiting()).toBe('');
    expect(vi.getTimerCount()).toBe(0); // no frame is asked for any more
  });
});

describe('while the answer is still being written', () => {
  it('hides new text in the same turn, before the browser can paint it', async () => {
    const view = start('');
    expect(hl.waiting()).toBe('');
    view.answer('Ένα δύο');
    await Promise.resolve(); // microtasks run before the next frame
    expect(hl.waiting()).toBe('Ένα δύο');
  });

  it('keeps the place when React replaces the text', async () => {
    const view = start('**Ένα** δύο τρία');
    progress = during(0, 12, 0.5);
    await frames(20);
    expect(hl.waiting()).toBe('τρία');
    view.answer('**Ένα** δύο τρία **τέσσερα** πέντε');
    await Promise.resolve();
    expect(hl.waiting()).toBe('τρία τέσσερα πέντε');
  });
});

describe('text is never held back without sound', () => {
  it('shows what has arrived after 3 seconds without sound', async () => {
    const view = start('Ένα δύο');
    await frames(2900);
    expect(hl.waiting()).toBe('Ένα δύο');
    await frames(200);
    expect(hl.waiting()).toBe('');
    view.answer('Ένα δύο τρία');
    await frames(20);
    expect(hl.waiting()).toBe('');
  });

  it('counts the silence again after each sentence', async () => {
    const view = start();
    progress = during(0, SECOND, 0.5);
    await frames(5000);
    expect(hl.waiting()).not.toBe('');
    progress = { said: SECOND, piece: null, rest: false };
    await frames(2900);
    expect(hl.waiting()).toBe(TEXT.slice(TEXT.indexOf('Πέντε')));
    await frames(200);
    expect(hl.waiting()).toBe('');
    // The voice comes back: only what arrives from now on can wait for it.
    progress = during(SECOND, THIRD, 0.1);
    view.answer(`${TEXT} Και κάτι ακόμη.`);
    await frames(20);
    expect(hl.waiting()).toBe('Και κάτι ακόμη.');
  });

  it('shows everything at once on an interruption', async () => {
    start();
    progress = during(0, SECOND, 0.5);
    await frames(20);
    reveal.showAll();
    expect(hl.waiting()).toBe('');
    await frames(200);
    expect(hl.waiting()).toBe('');
  });

  it('shows everything when the message leaves the screen', async () => {
    const view = start();
    view.unmount();
    await frames(50);
    expect(hl.waiting()).toBe('');
  });

  it('hides nothing in a browser without the Highlight API', () => {
    vi.stubGlobal('CSS', {});
    vi.stubGlobal('Highlight', undefined);
    reveal = createTextReveal({ reducedMotion: () => false });
    expect(() => start()).not.toThrow();
    expect(reveal.supported).toBe(false);
  });
});

it('keeps back the boxes and bullets of what is not yet said, but nothing it has started to say', () => {
  const answer = 'Ένα δύο.\n\n- Τρία `npm`\n- Πέντε\n\n| Έργο |\n|---|\n| Κατάστημα |\n\nΤέλος.';
  const at = (word: string) => answer.indexOf(word);
  const unseen = () => hl.unseen().map((e) => e.textContent);
  const view = start(answer);
  const before = view.container.innerHTML;
  expect(unseen()).toEqual(['Ένα δύο.', expect.stringContaining('Τρία'), 'ΈργοΚατάστημα', 'Τέλος.']);

  progress = { said: at('δύο'), piece: null, rest: false };
  vi.advanceTimersByTime(20);
  expect(unseen()).toEqual([expect.stringContaining('Τρία'), 'ΈργοΚατάστημα', 'Τέλος.']);

  progress = { said: at('npm') - 1, piece: null, rest: false };
  vi.advanceTimersByTime(20);
  expect(unseen()).toEqual(['npm', 'Πέντε', 'ΈργοΚατάστημα', 'Τέλος.']);

  reveal.showAll();
  expect(unseen()).toEqual([]);
  expect(view.container.innerHTML).toBe(before);
});

it('never touches the DOM of the messages', async () => {
  const view = start();
  const before = view.container.innerHTML;
  const changes = vi.fn();
  const watch = new MutationObserver(changes);
  watch.observe(view.container, { subtree: true, childList: true, characterData: true, attributes: true });
  progress = during(0, SECOND, 0.5);
  await frames(300);
  progress = during(SECOND, THIRD, 0.5);
  await frames(300);
  reveal.showAll();
  await frames(20);
  expect(changes).not.toHaveBeenCalled();
  expect(view.container.innerHTML).toBe(before);
  watch.disconnect();
});

describe('what follows the text: records, sources and cards', () => {
  it('keeps it out of the layout while the text is said, but there for a screen reader', async () => {
    const view = start(TEXT, ['Πηγές', 'Κάρτα']);
    progress = during(0, SECOND, 0.5);
    await frames(20);
    expect(names(hl.outOfSight())).toEqual(['Πηγές', 'Κάρτα']);
    expect(hl.sheet()).not.toMatch(/display|visibility/);
    expect(view.getByRole('button', { name: 'Κάρτα' })).toBeInTheDocument();
  });

  it('keeps out what arrives before the text', async () => {
    const view = start('', ['Έργο']);
    expect(names(hl.outOfSight())).toEqual(['Έργο']);
    view.answer('Ένα δύο');
    await Promise.resolve();
    expect(names(hl.outOfSight())).toEqual(['Έργο']);
  });

  it('never takes the text itself out, whatever it is told follows it', () => {
    start(TEXT, ['Πηγές']);
    reveal.source(TEXT, 3);
    expect(hl.outOfSight().map((e) => e.tagName)).toEqual(['SECTION']);
  });

  it('brings it in, one after another, once the text is said, and then leaves nothing behind', async () => {
    start(TEXT, ['Έργα', 'Πηγές', 'Κάρτα']);
    progress = during(THIRD, TEXT.length, 0.5);
    await frames(20);
    progress = { said: TEXT.length, piece: null, rest: true };
    await frames(20);
    expect(hl.outOfSight()).toEqual([]);
    expect(hl.entering().map(({ e, delay }) => [e.getAttribute('aria-label'), delay])).toEqual([
      ['Έργα', 0],
      ['Πηγές', 80],
      ['Κάρτα', 160],
    ]);
    await frames(400);
    expect(hl.sheet()).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('brings it in at once under reduced motion', async () => {
    reduced = true;
    start(TEXT, ['Πηγές']);
    progress = { said: TEXT.length, piece: null, rest: true };
    await frames(20);
    expect(hl.sheet()).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows it at once on an interruption, even while it fades in', async () => {
    start(TEXT, ['Πηγές', 'Κάρτα']);
    progress = { said: TEXT.length, piece: null, rest: true };
    await frames(20);
    expect(hl.entering()).toHaveLength(2);
    reveal.showAll();
    expect(hl.sheet()).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows it for good once text shows without sound', async () => {
    start(TEXT, ['Πηγές']);
    await frames(3100);
    expect(hl.outOfSight()).toEqual([]);
    progress = during(0, SECOND, 0.5);
    await frames(20);
    expect(hl.outOfSight()).toEqual([]);
    progress = { said: TEXT.length, piece: null, rest: true };
    await frames(20);
    expect(hl.entering()).toEqual([]);
  });
});

describe('the answer grows line by line', () => {
  let unlay: () => void;
  beforeEach(() => {
    unlay = stubLines(20); // 'Πέντε' starts the second line, 'Τέλος' the third
  });
  afterEach(() => unlay());

  it('takes the lines not yet said out of the layout, and keeps the line being said', async () => {
    const view = start();
    const md = view.container.querySelector('.assistant-md')!;
    expect(hl.cutAt(md)).toBe(0);
    progress = during(0, SECOND, 0.5);
    await frames(20);
    expect(hl.cutAt(md)).toBe(21); // halfway between the first line (100 to 118) and the second (from 124)
    progress = during(SECOND, THIRD, 0);
    await frames(20);
    expect(hl.cutAt(md)).toBe(45);
    progress = during(THIRD, TEXT.length, 0);
    await frames(20);
    expect(hl.cutAt(md)).toBeNull(); // the rest of the last line only waits
  });

  it('keeps each part of the text at its own height while it cuts the text', async () => {
    const view = start();
    progress = during(0, SECOND, 0.5);
    await frames(20);
    const kept = [...hl.sheet().matchAll(/([^{}]+)\{ min-height: min-content \}/g)].map((m) => m[1].trim());
    expect(kept.some((selector) => view.container.querySelector('.assistant-md > p')!.matches(selector))).toBe(true);
  });

  it('cuts nothing once the text shows without sound', async () => {
    const view = start();
    await frames(3100);
    expect(hl.cutAt(view.container.querySelector('.assistant-md')!)).toBeNull();
  });
});

describe('the line being said, for the screen to follow', () => {
  let unlay: () => void;
  let follower: { [K in keyof Follower]: ReturnType<typeof vi.fn<Follower[K]>> };
  beforeEach(() => {
    unlay = stubLines(20);
    follower = { begin: vi.fn(), line: vi.fn(), release: vi.fn() };
    reveal = createTextReveal({ reducedMotion: () => reduced, follower });
  });
  afterEach(() => unlay());

  it('is the top of the answer before its first word, then the line of the last word heard', async () => {
    const view = start();
    expect(follower.begin).toHaveBeenCalledWith(view.getByRole('log'));
    expect(follower.line).toHaveBeenLastCalledWith(100, 100);
    progress = during(0, SECOND, 0.5);
    await frames(20);
    expect(follower.line).toHaveBeenLastCalledWith(100, 118);
    progress = during(SECOND, THIRD, 0);
    await frames(20);
    expect(follower.line).toHaveBeenLastCalledWith(124, 142);
  });

  it('does not move for text that shows without sound', async () => {
    start();
    await frames(3100);
    expect(follower.line).toHaveBeenLastCalledWith(100, 100);
  });

  it('is let go when the voice is done with the text, or stops', async () => {
    const view = start();
    progress = { said: TEXT.length, piece: null, rest: true };
    await frames(20);
    expect(follower.release).toHaveBeenCalledTimes(1);
    progress = { said: 0, piece: null, rest: false };
    reveal.follow({ log: view.getByRole('log'), index: 1, progress: () => progress });
    reveal.showAll();
    expect(follower.release).toHaveBeenCalledTimes(2);
  });
});

describe('focus never lands on what is not yet seen', () => {
  const LINKED = 'Ένα δύο τρία. Δες [το έργο](https://example.com/7) εδώ.';

  it('shows everything when focus reaches a link not yet said', async () => {
    const view = start(LINKED);
    progress = during(0, 13, 0.5);
    await frames(20);
    view.getByRole('link').focus();
    expect(hl.waiting()).toBe('');
    expect(hl.unseen()).toEqual([]);
  });

  it('shows everything when focus reaches a card kept out', async () => {
    const view = start(TEXT, ['Κάρτα']);
    view.getByRole('button', { name: 'Κάρτα' }).focus();
    expect(hl.sheet()).toBe('');
  });

  it('brings what took focus into view, now that it has its full place', async () => {
    const view = start(TEXT, ['Κάρτα']);
    const card = view.getByRole('button', { name: 'Κάρτα' });
    let sheet: string | undefined;
    card.scrollIntoView = vi.fn<typeof card.scrollIntoView>(() => void (sheet = hl.sheet()));
    card.focus();
    expect(card.scrollIntoView).toHaveBeenCalledWith(false);
    expect(sheet).toBe('');
  });

  it('goes on following when focus reaches what is already shown', async () => {
    const view = start(LINKED);
    progress = during(14, LINKED.length, 0.5);
    await frames(20);
    view.getByRole('link').focus();
    expect(hl.waiting()).not.toBe('');
  });
});
