/**
 * Says an answer (§10): one request a sentence, in order, one sentence ahead of what is heard. It keeps the
 * previous request ids of the same answer so the voice does not change tone between sentences, tries a failed
 * sentence once more, and leaves the server alone for a minute after three failures in a row. What has been
 * said so far is in `progress()`; showing the text is the job of sync/textReveal.ts.
 */
import { VoiceError, type SpeechRequest, type VoiceApi, type VoiceErrorCode } from '../api/voiceApi';
import type { SpokenSegment } from '../speech/render';
import { segment } from '../speech/segment';
import type { AudioQueue, Track } from './audioQueue';

/** VOICE_BLOCKED: the sound arrived but the browser does not play it. */
export type SpeakerErrorCode = VoiceErrorCode | 'VOICE_BLOCKED';

/** The whole answer as it stands; later calls only add to it. */
export type AnswerSpeech = {
  segments: readonly SpokenSegment[];
  /** Fixed phrases and cards, said after the text. Read only once `final`. */
  notices: readonly string[];
  cards: readonly string[];
  final: boolean;
};

export type SpeechProgress = {
  /** Offset in the message text up to which everything has been said. */
  said: number;
  /** The span being heard now and how much of it, 0 to 1. */
  piece: { from: number; to: number; part: number } | null;
  /** Nothing more of the text will be said: all of it may show. */
  rest: boolean;
};

export type AnswerSpeaker = {
  /** False while the circuit breaker is open: answers then stay text only. */
  available(): boolean;
  /** A new answer. Interrupts the previous one. */
  begin(): void;
  update(answer: AnswerSpeech): void;
  stop(): void;
  /** The audio queue found that the browser does not play. */
  blocked(): void;
  progress(): SpeechProgress;
};

/** Measured in P2δ: 85 characters in 5.52 s. Stands in for the duration until the sound is complete. */
const SECONDS_PER_CHAR = 0.065;
const MAX_PREVIOUS = 3;
const RETRY_MS = 400;
const BREAKER_FAILURES = 3;
const BREAKER_MS = 60_000;
/** Worth a second try; the other codes would be refused again. */
const PASSING: readonly VoiceErrorCode[] = ['VOICE_UNAVAILABLE', 'VOICE_TIMEOUT'];

type Item = { text: string; purpose: SpeechRequest['purpose']; span?: { from: number; to: number } };

type Run = {
  items: Item[];
  segments: number;
  final: boolean;
  /** Index of the next item to ask for, of the last one that started, and how many have ended. */
  next: number;
  started: number;
  ended: number;
  asking: boolean;
  heard: boolean;
  over: boolean;
  said: number;
  playing: { item: Item; track: Track } | null;
  ids: string[];
  abort: AbortController;
};

const newRun = (): Run => ({
  items: [],
  segments: 0,
  final: false,
  next: 0,
  started: -1,
  ended: 0,
  asking: false,
  heard: false,
  over: false,
  said: 0,
  playing: null,
  ids: [],
  abort: new AbortController(),
});

export function createAnswerSpeaker({
  api,
  queue,
  onStart,
  onEnd,
  onError,
}: {
  api: VoiceApi;
  queue: AudioQueue;
  /** The first sound of an answer is heard. */
  onStart(): void;
  /** The answer is silent for good: said, failed or interrupted. Only after `onStart`. */
  onEnd(): void;
  onError(code: SpeakerErrorCode): void;
}): AnswerSpeaker {
  let run: Run | null = null;
  let failures = 0;
  let closedUntil = 0;

  const available = () => performance.now() >= closedUntil;

  function finish(r: Run) {
    r.over = true;
    r.playing = null;
    r.abort.abort();
    if (!r.heard) return;
    r.heard = false;
    onEnd();
  }

  function failed() {
    failures += 1;
    if (failures < BREAKER_FAILURES) return;
    failures = 0;
    closedUntil = performance.now() + BREAKER_MS;
  }

  /** Nothing more is asked for; the sound already here plays out. */
  function giveUp(r: Run, code: SpeakerErrorCode) {
    if (r.over) return;
    r.items = r.items.slice(0, r.next);
    r.over = true;
    onError(code);
    advance(r);
  }

  function open(r: Run, index: number): Track {
    const item = r.items[index];
    const track = queue.open({
      onStart() {
        r.started = index;
        r.playing = { item, track };
        if (!r.heard) {
          r.heard = true;
          onStart();
        }
        advance(r);
      },
      onEnd() {
        r.ended = index + 1;
        r.playing = null;
        if (item.span) r.said = item.span.to;
        advance(r);
      },
    });
    return track;
  }

  async function ask(r: Run, index: number) {
    const { text, purpose } = r.items[index];
    for (let attempt = 0; ; attempt++) {
      let track: Track | null = null;
      try {
        const speech = await api.speech(
          { text, previousRequestIds: r.ids.slice(-MAX_PREVIOUS), purpose },
          r.abort.signal,
        );
        for await (const chunk of speech.chunks) {
          if (r.abort.signal.aborted) return;
          if (!chunk.length) continue;
          track ??= open(r, index);
          track.push(chunk);
        }
        if (!track) throw new VoiceError('VOICE_UNAVAILABLE');
        track.end();
        failures = 0;
        if (speech.requestId) r.ids.push(speech.requestId);
        return;
      } catch (error) {
        if (r.abort.signal.aborted) return;
        failed();
        const code = error instanceof VoiceError ? error.code : 'VOICE_UNAVAILABLE';
        if (track || attempt > 0 || !PASSING.includes(code) || !available()) {
          if (track) track.end();
          else r.next = index; // it never became sound
          giveUp(r, code);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        if (r.abort.signal.aborted) return;
      }
    }
  }

  function advance(r: Run) {
    if (r !== run || r.asking) return;
    if (r.ended >= r.next && r.next >= r.items.length && (r.final || r.over)) {
      finish(r);
      return;
    }
    // One sentence ahead: the next is asked for when the one before it is heard.
    if (r.over || r.next >= r.items.length || r.started < r.next - 1) return;
    const index = r.next++;
    r.asking = true;
    void ask(r, index).finally(() => {
      r.asking = false;
      advance(r);
    });
  }

  function stop() {
    const r = run;
    run = null;
    if (!r) return;
    queue.stop();
    finish(r);
  }

  return {
    available,
    begin() {
      stop();
      run = newRun();
      run.over = !available();
    },
    update({ segments, notices, cards, final }) {
      const r = run;
      if (!r || r.over || r.final) return;
      for (const { say, from, to } of segments.slice(r.segments)) {
        r.items.push({ text: say, purpose: 'answer', span: { from, to } });
      }
      r.segments = Math.max(r.segments, segments.length);
      if (final) {
        r.final = true;
        r.items.push(
          ...notices.map((text): Item => ({ text, purpose: 'notice' })),
          ...cards
            .flatMap((card) => segment(card, { first: false }))
            .map((text): Item => ({ text, purpose: 'card' })),
        );
      }
      advance(r);
    },
    stop,
    blocked() {
      const r = run;
      if (!r) return;
      if (!r.over) onError('VOICE_BLOCKED');
      finish(r);
    },
    progress() {
      const r = run;
      if (!r) return { said: 0, piece: null, rest: true };
      const rest = r.over || (r.final && r.ended >= r.segments);
      const now = r.playing;
      if (!now?.item.span) return { said: r.said, piece: null, rest };
      const { item, track } = now;
      const total = track.complete()
        ? track.seconds()
        : Math.max(track.seconds(), item.text.length * SECONDS_PER_CHAR);
      return {
        said: r.said,
        piece: { ...now.item.span, part: total > 0 ? Math.min(1, track.heard() / total) : 1 },
        rest,
      };
    },
  };
}
