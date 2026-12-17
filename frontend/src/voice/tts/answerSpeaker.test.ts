import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioContext, fakeContext } from '../testing/fakeAudio';
import { fakeSpeech, type Reply } from '../testing/fakeSpeech';
import type { SpeechRequest } from '../api/voiceApi';
import { createAnswerSpeaker, type AnswerSpeaker } from './answerSpeaker';
import { createAudioQueue, type AudioQueue } from './audioQueue';

const on = { onStart: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
let queue: AudioQueue;
let speaker: AnswerSpeaker;
let net: ReturnType<typeof fakeSpeech>;

async function setUp(reply?: (request: SpeechRequest, call: number) => Reply) {
  net = fakeSpeech(reply);
  queue = createAudioQueue({ onBlocked: () => speaker.blocked() });
  speaker = createAnswerSpeaker({ api: net.api, queue, ...on });
  await queue.unlock();
}

/** Sentences that follow each other in a message text of 100 characters each. */
const segments = (...said: string[]) => said.map((say, i) => ({ say, from: i * 100, to: (i + 1) * 100 }));
const whole = (...said: string[]) => ({ segments: segments(...said), notices: [], cards: [], final: true });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
});
afterEach(() => {
  speaker.stop();
  queue.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('saying an answer', () => {
  it('sends one request a sentence, in order, with the purpose of each', async () => {
    await setUp(() => ({ seconds: 0.5 }));
    speaker.begin();
    speaker.update({ segments: segments('Ένα.', 'Δύο.'), notices: ['Πίνακας.'], cards: ['Κάρτα.'], final: true });
    await pass(4000);
    expect(net.calls.map((c) => [c.text, c.purpose])).toEqual([
      ['Ένα.', 'answer'],
      ['Δύο.', 'answer'],
      ['Πίνακας.', 'notice'],
      ['Κάρτα.', 'card'],
    ]);
    expect(on.onStart).toHaveBeenCalledTimes(1);
    expect(on.onEnd).toHaveBeenCalledTimes(1);
    expect(on.onError).not.toHaveBeenCalled();
  });

  it('starts with the first sentence while the rest of the answer is still being written', async () => {
    await setUp();
    speaker.begin();
    speaker.update({ segments: segments('Ένα.'), notices: [], cards: [], final: false });
    await pass(150);
    expect(on.onStart).toHaveBeenCalledTimes(1);
    speaker.update({ segments: segments('Ένα.', 'Δύο.'), notices: [], cards: [], final: false });
    speaker.update(whole('Ένα.', 'Δύο.', 'Τρία.'));
    await pass(3000);
    expect(net.texts()).toEqual(['Ένα.', 'Δύο.', 'Τρία.']);
    expect(on.onStart).toHaveBeenCalledTimes(1);
    expect(on.onEnd).toHaveBeenCalledTimes(1);
  });

  it('keeps one sentence ahead, so an interruption never pays for the whole answer', async () => {
    await setUp(() => ({ seconds: 2 }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.', 'Τρία.', 'Τέσσερα.'));
    await pass(500);
    expect(net.texts()).toEqual(['Ένα.', 'Δύο.']);
    await pass(2000);
    expect(net.texts()).toEqual(['Ένα.', 'Δύο.', 'Τρία.']);
  });

  it('leaves no silence between two sentences', async () => {
    await setUp(() => ({ seconds: 1 }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.'));
    await pass(3000);
    const starts = fakeContext().sources.map((s) => s.startedAt!);
    const gaps = starts.slice(1).map((at, i) => at - starts[i]);
    expect(Math.max(...gaps)).toBeLessThan(0.11);
  });

  it('cuts a long card into requests of at most 400 characters', async () => {
    await setUp(() => ({ seconds: 0.2 }));
    speaker.begin();
    const card = `Χρειάζεται επιβεβαίωση: αλλαγή. ${'Περιγραφή του έργου με αρκετές λέξεις. '.repeat(14)}`.trim();
    speaker.update({ segments: [], notices: [], cards: [card], final: true });
    await pass(3000);
    expect(net.calls.length).toBeGreaterThan(1);
    expect(net.calls.every((c) => c.text.length <= 400 && c.purpose === 'card')).toBe(true);
    expect(net.texts().join(' ')).toBe(card);
  });

  it('has nothing to do for an answer without words', async () => {
    await setUp();
    speaker.begin();
    speaker.update({ segments: [], notices: [], cards: [], final: true });
    await pass(1000);
    expect(net.calls).toHaveLength(0);
    expect(speaker.progress().rest).toBe(true);
    expect(on.onStart).not.toHaveBeenCalled();
    expect(on.onEnd).not.toHaveBeenCalled();
  });
});

describe('request ids (§13: up to three sentences before, same answer only)', () => {
  it('sends the ids of the previous sentences, at most three', async () => {
    await setUp(() => ({ seconds: 0.2 }));
    speaker.begin();
    speaker.update(whole('α', 'β', 'γ', 'δ', 'ε'));
    await pass(3000);
    expect(net.calls.map((c) => c.previousRequestIds)).toEqual([
      [],
      ['req-1'],
      ['req-1', 'req-2'],
      ['req-1', 'req-2', 'req-3'],
      ['req-2', 'req-3', 'req-4'],
    ]);
  });

  it('starts the next answer without any', async () => {
    await setUp(() => ({ seconds: 0.2 }));
    speaker.begin();
    speaker.update(whole('α', 'β'));
    await pass(2000);
    speaker.begin();
    speaker.update(whole('γ'));
    await pass(500);
    expect(net.calls[2]).toMatchObject({ text: 'γ', previousRequestIds: [] });
  });

  it('skips a sentence the server gave no id for', async () => {
    await setUp((_, call) => ({ seconds: 0.2, requestId: call === 1 ? null : undefined }));
    speaker.begin();
    speaker.update(whole('α', 'β', 'γ'));
    await pass(2000);
    expect(net.calls[2].previousRequestIds).toEqual(['req-2']);
  });
});

describe('failures', () => {
  it('tries a sentence once more, and goes on as if nothing happened', async () => {
    await setUp((_, call) => (call === 1 ? { fail: 'VOICE_UNAVAILABLE' } : { seconds: 0.2 }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.'));
    await pass(3000);
    expect(net.texts()).toEqual(['Ένα.', 'Ένα.', 'Δύο.']);
    expect(on.onError).not.toHaveBeenCalled();
    expect(on.onEnd).toHaveBeenCalledTimes(1);
  });

  it('reports the second failure, shows the rest and says nothing more', async () => {
    await setUp(() => ({ fail: 'VOICE_TIMEOUT' }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.'));
    await pass(3000);
    expect(net.calls).toHaveLength(2);
    expect(on.onError.mock.calls).toEqual([['VOICE_TIMEOUT']]);
    expect(speaker.progress().rest).toBe(true);
    expect(on.onStart).not.toHaveBeenCalled();
  });

  it.each(['VOICE_BUDGET', 'VOICE_QUOTA', 'VOICE_RATE_LIMITED', 'VOICE_NOT_ALLOWED', 'VOICE_BAD_REQUEST'] as const)(
    'does not repeat a request refused with %s',
    async (fail) => {
      await setUp(() => ({ fail }));
      speaker.begin();
      speaker.update(whole('Ένα.'));
      await pass(3000);
      expect(net.calls).toHaveLength(1);
      expect(on.onError.mock.calls).toEqual([[fail]]);
    },
  );

  it('does not repeat a sentence that broke after it was heard; the sound it has plays out', async () => {
    await setUp((_, call) => (call === 2 ? { seconds: 1, breakAfter: 3 } : { seconds: 0.3 }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.', 'Τρία.'));
    await pass(300);
    expect(on.onError.mock.calls).toEqual([['VOICE_UNAVAILABLE']]);
    expect(speaker.progress().rest).toBe(true);
    expect(on.onEnd).not.toHaveBeenCalled();
    await pass(3000);
    expect(net.texts()).toEqual(['Ένα.', 'Δύο.']);
    expect(on.onEnd).toHaveBeenCalledTimes(1);
  });

  it('counts an empty sound as a failure', async () => {
    await setUp(() => ({ seconds: 0 }));
    speaker.begin();
    speaker.update(whole('Ένα.'));
    await pass(3000);
    expect(net.calls).toHaveLength(2);
    expect(on.onError.mock.calls).toEqual([['VOICE_UNAVAILABLE']]);
  });

  it('after three failures in a row leaves the server alone for 60 seconds', async () => {
    let down = true;
    await setUp(() => (down ? { fail: 'VOICE_UNAVAILABLE' } : { seconds: 0.2 }));
    speaker.begin();
    speaker.update(whole('Ένα.'));
    await pass(2000); // two failures
    expect(speaker.available()).toBe(true);
    speaker.begin();
    speaker.update(whole('Δύο.'));
    await pass(2000); // the third opens the breaker, so there is no second try
    expect(net.calls).toHaveLength(3);
    expect(speaker.available()).toBe(false);

    speaker.begin();
    speaker.update(whole('Τρία.'));
    expect(speaker.progress().rest).toBe(true);
    await pass(50_000);
    expect(net.calls).toHaveLength(3);

    down = false;
    await pass(10_000);
    expect(speaker.available()).toBe(true);
    speaker.begin();
    speaker.update(whole('Τέσσερα.'));
    await pass(2000);
    expect(net.texts()[3]).toBe('Τέσσερα.');
  });

  it('a sentence that was said clears the count', async () => {
    await setUp((_, call) => (call % 2 ? { fail: 'VOICE_UNAVAILABLE' } : { seconds: 0.1 }));
    speaker.begin();
    speaker.update(whole('α', 'β', 'γ', 'δ'));
    await pass(8000);
    expect(net.calls).toHaveLength(8);
    expect(on.onError).not.toHaveBeenCalled();
    expect(speaker.available()).toBe(true);
  });

  it('reports a browser that does not play', async () => {
    await setUp(() => ({ seconds: 1 }));
    FakeAudioContext.refuse = true;
    await fakeContext().suspend();
    speaker.begin();
    speaker.update(whole('Ένα.'));
    await pass(2500);
    expect(on.onError.mock.calls).toEqual([['VOICE_BLOCKED']]);
    expect(speaker.progress().rest).toBe(true);
    expect(speaker.available()).toBe(true);
  });
});

describe('interrupting', () => {
  it('is silent within 150 ms, cancels the request under way and starts no other', async () => {
    await setUp((_, call) => ({ seconds: 2, delay: call === 2 ? 1000 : 20 }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.', 'Τρία.'));
    await pass(600);
    const ctx = fakeContext();
    const t = ctx.currentTime;
    expect(ctx.audibleAt(t)).toBe(true);
    speaker.stop();
    expect(on.onEnd).toHaveBeenCalledTimes(1);
    expect(speaker.progress().rest).toBe(true);
    expect(net.aborted).toContain('Δύο.');
    await pass(5000);
    for (let ms = 150; ms < 5000; ms += 50) expect(ctx.audibleAt(t + ms / 1000)).toBe(false);
    expect(net.texts()).toEqual(['Ένα.', 'Δύο.']);
    expect(on.onError).not.toHaveBeenCalled();
    expect(on.onEnd).toHaveBeenCalledTimes(1);
  });

  it('ignores what still arrives for the answer it stopped', async () => {
    await setUp();
    speaker.begin();
    speaker.update({ segments: segments('Ένα.'), notices: [], cards: [], final: false });
    await pass(100);
    speaker.stop();
    speaker.update(whole('Ένα.', 'Δύο.'));
    await pass(2000);
    expect(net.texts()).toEqual(['Ένα.']);
  });

  it('a new answer takes over from the one being said', async () => {
    await setUp(() => ({ seconds: 3 }));
    speaker.begin();
    speaker.update(whole('Παλιά.'));
    await pass(500);
    speaker.begin();
    speaker.update(whole('Νέα.'));
    await pass(500);
    expect(on.onEnd).toHaveBeenCalledTimes(1);
    expect(on.onStart).toHaveBeenCalledTimes(2);
    expect(speaker.progress().piece).toMatchObject({ from: 0, to: 100 });
  });
});

describe('progress: which part of the text is being said (§8, sync per sentence)', () => {
  it('moves through the piece at the rate of the sentence once its sound is complete', async () => {
    await setUp(() => ({ seconds: 2 }));
    speaker.begin();
    speaker.update(whole('Ένα.', 'Δύο.'));
    expect(speaker.progress()).toEqual({ said: 0, piece: null, rest: false });
    await pass(1100);
    const { said, piece } = speaker.progress();
    expect(said).toBe(0);
    expect(piece).toMatchObject({ from: 0, to: 100 });
    expect(piece!.part).toBeGreaterThan(0.4);
    expect(piece!.part).toBeLessThan(0.6);
    await pass(1200);
    expect(speaker.progress()).toMatchObject({ said: 100, piece: { from: 100, to: 200 }, rest: false });
  });

  it('estimates 65 ms a character while the sound is still arriving', async () => {
    // 2 s of sound for 100 characters, of which 0.3 s arrive at once and the rest never.
    await setUp();
    const slow = net.api.speech.bind(net.api);
    net.api.speech = async (request, signal) => {
      const speech = await slow(request, signal);
      async function* chunks() {
        let n = 0;
        for await (const chunk of speech.chunks) {
          yield chunk;
          if (++n === 3) await new Promise(() => undefined);
        }
      }
      return { requestId: null, chunks: chunks() };
    };
    speaker.begin();
    speaker.update(whole('α'.repeat(100)));
    await pass(320);
    const { piece } = speaker.progress();
    expect(piece!.part).toBeCloseTo(0.23 / 6.5, 1);
    expect(piece!.part).toBeLessThan(0.06);
  });

  it('shows the rest when the last sentence ends, before the notices are said', async () => {
    await setUp(() => ({ seconds: 1 }));
    speaker.begin();
    speaker.update({ segments: segments('Ένα.'), notices: ['Ο πίνακας φαίνεται στην οθόνη.'], cards: [], final: true });
    await pass(900);
    expect(speaker.progress().rest).toBe(false);
    await pass(300);
    expect(speaker.progress()).toEqual({ said: 100, piece: null, rest: true });
    expect(on.onEnd).not.toHaveBeenCalled();
  });

  it('does not call an unfinished answer done', async () => {
    await setUp(() => ({ seconds: 0.2 }));
    speaker.begin();
    speaker.update({ segments: segments('Ένα.'), notices: [], cards: [], final: false });
    await pass(1000);
    expect(speaker.progress()).toEqual({ said: 100, piece: null, rest: false });
    expect(on.onEnd).not.toHaveBeenCalled();
    speaker.update(whole('Ένα.'));
    expect(speaker.progress().rest).toBe(true);
    expect(on.onEnd).toHaveBeenCalledTimes(1);
  });
});
