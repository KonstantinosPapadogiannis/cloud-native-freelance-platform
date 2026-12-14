import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Markdown } from '@/components/assistant/Markdown';
import { stubHighlights } from '../testing/fakeHighlights';
import type { SpeechProgress } from '../tts/answerSpeaker';
import { createTextReveal, type TextReveal } from './textReveal';

const TEXT = 'Ένα δύο τρία τέσσερα. Πέντε έξι επτά οκτώ. Τέλος εδώ.';
const SECOND = TEXT.indexOf('. Πέντε') + 1;
const THIRD = TEXT.indexOf('. Τέλος') + 1;
const WAITING: SpeechProgress = { said: 0, piece: null, rest: false };

let hl: ReturnType<typeof stubHighlights>;
let reveal: TextReveal;
let progress: SpeechProgress;
let reduced: boolean;

/** A log as MessageList renders it: one child a message, then an end marker. */
function Log({ answer }: { answer: string }) {
  return (
    <div role="log">
      <div>Ερώτηση</div>
      <div>{answer !== '' && <Markdown>{answer}</Markdown>}</div>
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

function start(answer = TEXT) {
  const view = render(<Log answer={answer} />);
  reveal.follow({ log: view.getByRole('log'), index: 1, progress: () => progress });
  reveal.source(answer);
  return { ...view, answer: (text: string) => (reveal.source(text), view.rerender(<Log answer={text} />)) };
}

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
