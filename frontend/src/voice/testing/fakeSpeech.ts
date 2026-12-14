/** A /api/voice for tests: nothing leaves the process, and the test decides what each sentence gets. */
import { VoiceError, type SpeechRequest, type VoiceApi, type VoiceErrorCode } from '../api/voiceApi';
import { pcm } from './fakeAudio';

export type Reply = {
  /** Seconds of sound; by default 65 ms a character, the rate measured in P2δ. */
  seconds?: number;
  /** Milliseconds until the first sound. */
  delay?: number;
  fail?: VoiceErrorCode;
  /** Breaks after this many chunks of 100 ms. */
  breakAfter?: number;
  requestId?: string | null;
};

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const gone = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) gone();
    signal.addEventListener('abort', gone);
    setTimeout(resolve, ms);
  });

export function fakeSpeech(reply: (request: SpeechRequest, call: number) => Reply = () => ({})) {
  const calls: SpeechRequest[] = [];
  const aborted: string[] = [];
  const api: VoiceApi = {
    config: () => Promise.resolve({ enabled: true }),
    async speech(request, signal) {
      const call = calls.push(request);
      signal.addEventListener('abort', () => aborted.push(request.text));
      const { seconds = request.text.length * 0.065, delay = 20, fail, breakAfter, requestId = `req-${call}` } = reply(
        request,
        call,
      );
      await wait(delay, signal);
      if (fail && breakAfter === undefined) throw new VoiceError(fail);
      async function* chunks() {
        for (let sent = 0, left = seconds; left > 0.0001; sent++, left -= 0.1) {
          if (breakAfter !== undefined && sent >= breakAfter) throw new VoiceError(fail ?? 'VOICE_UNAVAILABLE');
          await wait(1, signal);
          yield pcm(Math.min(0.1, left));
        }
      }
      return { requestId, chunks: chunks() };
    },
    sttToken: () => Promise.reject(new VoiceError('VOICE_UNAVAILABLE')),
  };
  return { api, calls, aborted, texts: () => calls.map((c) => c.text) };
}
