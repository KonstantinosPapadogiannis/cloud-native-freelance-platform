/**
 * The two calls the browser makes for speaking answers (§10). Plain fetch: the sound has to be read while it
 * arrives, and a voice failure must never reach the handlers the rest of the app has for its own calls.
 */

const SERVER_CODES = [
  'VOICE_BAD_REQUEST',
  'VOICE_NOT_ALLOWED',
  'VOICE_RATE_LIMITED',
  'VOICE_BUDGET',
  'VOICE_QUOTA',
  'VOICE_UNAVAILABLE',
  'VOICE_TIMEOUT',
] as const;

export type VoiceErrorCode = (typeof SERVER_CODES)[number];

export class VoiceError extends Error {
  constructor(readonly code: VoiceErrorCode) {
    super(code);
    this.name = 'VoiceError';
  }
}

export type VoiceConfig =
  | { enabled: false }
  | { enabled: true; tts?: { maxCharsPerRequest: number }; limits?: { dailyCharsLeft: number } };

export type SpeechRequest = {
  text: string;
  /** Up to 3 ids of the sentences said just before, so the voice keeps its tone across them. */
  previousRequestIds: string[];
  purpose: 'answer' | 'card' | 'notice';
};

export type Speech = { requestId: string | null; chunks: AsyncIterable<Uint8Array> };

/** What opens one STT session (§10). The token is good for one connection and is never written to a log. */
export type SttToken = { token: string; url: string; query: Record<string, unknown> };

export type VoiceApi = {
  config(): Promise<VoiceConfig>;
  speech(request: SpeechRequest, signal: AbortSignal): Promise<Speech>;
  sttToken(signal?: AbortSignal): Promise<SttToken>;
};

/**
 * Longest wait for the first sound. The server gives ElevenLabs 5 seconds for it and may have to read the balance first,
 * so a browser that waited no longer than that would give up on a sentence about to arrive, ask again and pay twice.
 */
const FIRST_SOUND_MS = 8000;

/** Longest wait between two chunks (§4). */
const SILENCE_MS = 5000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const auth = () => {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : null;
};

const url = (path: string) => `${import.meta.env.VITE_API_URL ?? ''}${path}`;

async function codeOf(res: Response): Promise<VoiceErrorCode> {
  const body: unknown = await res.json().catch(() => null);
  const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : null;
  return SERVER_CODES.find((c) => c === code) ?? 'VOICE_UNAVAILABLE';
}

export function createVoiceApi(): VoiceApi {
  return {
    async config() {
      const headers = auth();
      if (!headers) return { enabled: false };
      try {
        const res = await fetch(url('/api/voice/config'), { headers });
        const body: unknown = res.ok ? await res.json() : null;
        return typeof body === 'object' && body !== null && 'enabled' in body && body.enabled === true
          ? (body as VoiceConfig)
          : { enabled: false };
      } catch {
        return { enabled: false };
      }
    },

    async speech(request, signal) {
      const ctrl = new AbortController();
      let late = false;
      const interrupted = () => ctrl.abort();
      if (signal.aborted) ctrl.abort();
      signal.addEventListener('abort', interrupted);

      /** Waits for one step of the response, up to `limit`, and names what went wrong. */
      const step = async <T>(work: Promise<T>, limit: number): Promise<T> => {
        const timer = setTimeout(() => {
          late = true;
          ctrl.abort();
        }, limit);
        // A body already being read does not always reject on abort, so the abort ends the wait itself.
        let onAbort = () => {};
        const gone = new Promise<never>((_, reject) => {
          onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (ctrl.signal.aborted) onAbort();
          else ctrl.signal.addEventListener('abort', onAbort);
        });
        try {
          return await Promise.race([work, gone]);
        } catch (error) {
          signal.removeEventListener('abort', interrupted);
          work.catch(() => undefined);
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if (error instanceof VoiceError) throw error;
          throw new VoiceError(late ? 'VOICE_TIMEOUT' : 'VOICE_UNAVAILABLE');
        } finally {
          clearTimeout(timer);
          ctrl.signal.removeEventListener('abort', onAbort);
        }
      };

      const res = await step(
        fetch(url('/api/voice/speech'), {
          method: 'POST',
          headers: { ...auth(), 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal: ctrl.signal,
        }).then(async (r) => {
          if (!r.ok || !r.body) throw new VoiceError(await codeOf(r));
          return r;
        }),
        FIRST_SOUND_MS,
      );
      const reader = res.body!.getReader();

      async function* chunks() {
        try {
          for (;;) {
            const { done, value } = await step(reader.read(), SILENCE_MS);
            if (done) return;
            yield value;
          }
        } finally {
          signal.removeEventListener('abort', interrupted);
          reader.cancel().catch(() => undefined);
        }
      }
      return { requestId: res.headers.get('X-Voice-Request-Id'), chunks: chunks() };
    },

    async sttToken(signal) {
      const headers = auth();
      if (!headers) throw new VoiceError('VOICE_NOT_ALLOWED');
      let body: unknown;
      try {
        const res = await fetch(url('/api/voice/stt-token'), { method: 'POST', headers, signal });
        if (!res.ok) throw new VoiceError(await codeOf(res));
        body = await res.json();
      } catch (error) {
        if (error instanceof VoiceError || signal?.aborted) throw error;
        throw new VoiceError('VOICE_UNAVAILABLE');
      }
      if (
        !isRecord(body) ||
        typeof body.token !== 'string' ||
        !body.token ||
        typeof body.url !== 'string' ||
        !body.url.startsWith('wss://') ||
        !isRecord(body.query)
      ) {
        throw new VoiceError('VOICE_UNAVAILABLE');
      }
      return { token: body.token, url: body.url, query: body.query };
    },
  };
}
