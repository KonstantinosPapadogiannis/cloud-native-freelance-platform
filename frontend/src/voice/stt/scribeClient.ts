/**
 * One spoken turn over the realtime STT socket (§4, §10). The browser connects straight to the provider with a
 * token of one use from our server; the key never reaches it. The token is part of the address, so neither the
 * address nor the token is ever written to a log.
 *
 * A turn ends with the first committed text: the provider's own silence detection, or a commit when the user
 * ends it. Every frame is kept until then, so a connection that breaks once is opened again with a new token and
 * hears the whole turn from the start; its transcript is then marked `reconnected` and goes to review (§6).
 */
import { VoiceError, type VoiceApi, type VoiceErrorCode } from '../api/voiceApi';
import type { Transcript } from './transcriptGate';

export const STT_RATE = 16_000;

/** §4: connection up to the started session, first words, committed text after a commit, length of a turn. */
const CONNECT_MS = 5000;
const FIRST_WORDS_MS = 8000;
const COMMITTED_MS = 3000;
const TURN_MS = 60_000;

/** 100 ms of silence, sent with the commit: the provider does not document a commit without sound. */
const SILENCE = new Int16Array(STT_RATE / 10);

const FAILS: Record<string, VoiceErrorCode> = {
  quota_exceeded: 'VOICE_QUOTA',
  rate_limited: 'VOICE_RATE_LIMITED',
  commit_throttled: 'VOICE_RATE_LIMITED',
  queue_overflow: 'VOICE_RATE_LIMITED',
  auth_error: 'VOICE_UNAVAILABLE',
  unaccepted_terms: 'VOICE_UNAVAILABLE',
  invalid_request: 'VOICE_UNAVAILABLE',
  input_error: 'VOICE_UNAVAILABLE',
  chunk_size_exceeded: 'VOICE_UNAVAILABLE',
};
/** Errors of the provider's side that a new connection may not have. */
const PASSING = new Set(['error', 'transcriber_error', 'resource_exhausted']);

export type SttSession = {
  /** A 100 ms frame of mono PCM16 at 16 kHz. Kept until the session is up. */
  push(frame: Int16Array): void;
  /** The user ended the turn. */
  finish(): void;
  /** Ends without a result: `done` gives null. */
  cancel(): void;
  /** The transcript of the turn, null when cancelled; rejects with a VoiceError when nothing was heard. */
  done: Promise<Transcript | null>;
};

function base64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function address(url: string, query: Record<string, unknown>, token: string): string {
  const target = new URL(url);
  for (const [key, value] of Object.entries(query)) {
    // The provider reads several keyterms as the same parameter given more than once.
    for (const one of Array.isArray(value) ? value : [value]) target.searchParams.append(key, String(one));
  }
  target.searchParams.set('token', token);
  return target.toString();
}

export function openSttSession({ api, onPartial }: { api: VoiceApi; onPartial(text: string): void }): SttSession {
  const frames: Int16Array[] = [];
  let socket: WebSocket | null = null;
  let live = false;
  let sent = 0;
  let partial = '';
  let committing = false;
  let truncated = false;
  let reconnected = false;
  let settled = false;
  const tokenCall = new AbortController();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let commitTimer: ReturnType<typeof setTimeout> | undefined;
  /** The 5 s the latest connection has to start its session. */
  let attempt: ReturnType<typeof setTimeout> | undefined;

  let resolve!: (t: Transcript | null) => void;
  let reject!: (e: VoiceError) => void;
  const done = new Promise<Transcript | null>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  const later = (ms: number, fn: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, ms);
    timers.add(timer);
    return timer;
  };

  const drop = (timer: ReturnType<typeof setTimeout> | undefined) => {
    clearTimeout(timer);
    if (timer) timers.delete(timer);
  };

  function hangUp() {
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
    socket.close();
    socket = null;
    live = false;
  }

  function end(result: Transcript | VoiceError | null) {
    if (settled) return;
    settled = true;
    timers.forEach(clearTimeout);
    timers.clear();
    tokenCall.abort();
    hangUp();
    if (result instanceof VoiceError) reject(result);
    else resolve(result);
  }

  const transcript = (text: string, error?: VoiceErrorCode): Transcript => ({
    text,
    reconnected,
    truncated,
    ...(error ? { error } : null),
  });

  /** A failure keeps the words heard so far, for review; with none there is nothing to show. */
  const fail = (code: VoiceErrorCode) => end(partial ? transcript(partial, code) : new VoiceError(code));

  function send(samples: Int16Array, commit: boolean) {
    socket!.send(
      JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: base64(samples), commit, sample_rate: STT_RATE }),
    );
  }

  function flush() {
    if (!live) return;
    while (sent < frames.length) send(frames[sent++], false);
    if (committing) send(SILENCE, true);
  }

  function commit() {
    if (committing || settled) return;
    committing = true;
    if (live) send(SILENCE, true);
    commitTimer = later(COMMITTED_MS, () => fail('VOICE_TIMEOUT'));
  }

  function broke() {
    if (settled) return;
    if (reconnected) {
      fail('VOICE_UNAVAILABLE');
      return;
    }
    reconnected = true;
    hangUp();
    sent = 0;
    partial = '';
    drop(attempt); // it belongs to the broken socket, which may never have said a word
    if (commitTimer) {
      drop(commitTimer);
      commitTimer = later(CONNECT_MS + COMMITTED_MS, () => fail('VOICE_TIMEOUT'));
    }
    void connect();
  }

  function heard(raw: unknown) {
    let message: { message_type?: unknown; text?: unknown };
    try {
      message = JSON.parse(String(raw)) as typeof message;
    } catch {
      return;
    }
    const type = typeof message.message_type === 'string' ? message.message_type : '';
    const text = typeof message.text === 'string' ? message.text.trim() : '';
    if (type === 'session_started') {
      live = true;
      flush();
    } else if (type === 'partial_transcript') {
      if (!text) return;
      partial = text;
      onPartial(text);
    } else if (type === 'committed_transcript') {
      if (text) end(transcript(text));
      else if (committing) end(transcript(partial));
    } else if (type === 'session_time_limit_exceeded') {
      truncated = true;
      end(transcript(partial));
    } else if (type === 'insufficient_audio_activity') {
      end(transcript(''));
    } else if (type in FAILS) {
      fail(FAILS[type]);
    } else if (PASSING.has(type)) {
      broke();
    }
  }

  async function connect() {
    attempt = later(CONNECT_MS, () => fail('VOICE_TIMEOUT'));
    let token;
    try {
      token = await api.sttToken(tokenCall.signal);
    } catch (error) {
      if (!settled) fail(error instanceof VoiceError ? error.code : 'VOICE_UNAVAILABLE');
      return;
    }
    if (settled) return;
    const ws = new WebSocket(address(token.url, token.query, token.token));
    socket = ws;
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      if (!live) drop(attempt);
      heard(e.data);
    };
    ws.onclose = () => socket === ws && broke();
    ws.onerror = () => socket === ws && broke();
  }

  later(FIRST_WORDS_MS, () => {
    if (!partial && !committing) end(transcript(''));
  });
  later(TURN_MS, () => {
    truncated = true;
    commit();
  });
  void connect();

  return {
    push(samples) {
      if (settled || committing) return;
      frames.push(samples);
      flush();
    },
    finish: commit,
    cancel: () => end(null),
    done,
  };
}
