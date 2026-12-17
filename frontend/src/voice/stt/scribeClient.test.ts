import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceError, type VoiceApi } from '../api/voiceApi';
import { FakeWebSocket, firstSample, frame } from '../testing/fakeSocket';
import { openSttSession, type SttSession } from './scribeClient';

const QUERY = {
  model_id: 'scribe_v2_realtime',
  language_code: 'el',
  audio_format: 'pcm_16000',
  commit_strategy: 'vad',
  vad_silence_threshold_secs: 0.7,
  include_timestamps: false,
  keyterms: ['ErgoHub', 'project', 'passkey'],
};

let tokens: number;
const sttToken = vi.fn<VoiceApi['sttToken']>();
const api = { sttToken } as unknown as VoiceApi;
const partials = vi.fn<(text: string) => void>();

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const socket = () => FakeWebSocket.all.at(-1)!;
const outcome = (s: SttSession) =>
  s.done.then(
    (t) => t,
    (e: unknown) => (e instanceof VoiceError ? e.code : `other: ${String(e)}`),
  );

async function started() {
  const s = openSttSession({ api, onPartial: partials });
  await pass(0);
  socket().start();
  return s;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.reset();
  vi.stubGlobal('WebSocket', FakeWebSocket);
  tokens = 0;
  sttToken.mockReset().mockImplementation(() =>
    Promise.resolve({ token: `t${++tokens}`, url: 'wss://stt.example/v1/realtime', query: QUERY }),
  );
  partials.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('opening a session', () => {
  it('connects with the token and the query the server gave, each keyterm on its own', async () => {
    await started();
    const q = socket().query();
    expect(socket().url.startsWith('wss://stt.example/v1/realtime?')).toBe(true);
    expect(q.get('token')).toBe('t1');
    expect(q.get('audio_format')).toBe('pcm_16000');
    expect(q.get('vad_silence_threshold_secs')).toBe('0.7');
    expect(q.get('include_timestamps')).toBe('false');
    expect(q.getAll('keyterms')).toEqual(['ErgoHub', 'project', 'passkey']);
  });

  it('keeps the frames that come before the session starts and sends them in order', async () => {
    const s = openSttSession({ api, onPartial: partials });
    s.push(frame(1));
    s.push(frame(2));
    await pass(0);
    expect(socket().sent).toEqual([]);
    socket().start();
    s.push(frame(3));
    expect(socket().chunks().map((c) => firstSample(c.audio_base_64!))).toEqual([1, 2, 3]);
    expect(socket().chunks()[0]).toMatchObject({ commit: false, sample_rate: 16_000 });
  });

  it('fails with the code of a refused token, and opens no socket', async () => {
    sttToken.mockRejectedValue(new VoiceError('VOICE_BUDGET'));
    const s = openSttSession({ api, onPartial: partials });
    expect(await outcome(s)).toBe('VOICE_BUDGET');
    expect(FakeWebSocket.all).toEqual([]);
  });

  it('gives up after 5 s without a session', async () => {
    const s = openSttSession({ api, onPartial: partials });
    const result = outcome(s);
    await pass(5000);
    expect(await result).toBe('VOICE_TIMEOUT');
    expect(socket().closedByClient).toBe(true);
  });
});

describe('a turn', () => {
  it('shows the partial text and ends with the first committed text', async () => {
    const s = await started();
    socket().partial('Ποια έργα');
    socket().committed('Ποια έργα είναι ανοιχτά;');
    expect(partials).toHaveBeenCalledWith('Ποια έργα');
    expect(await outcome(s)).toEqual({ text: 'Ποια έργα είναι ανοιχτά;', reconnected: false, truncated: false });
    expect(socket().closedByClient).toBe(true);
  });

  it('commits when the user ends the turn and waits for the committed text', async () => {
    const s = await started();
    s.push(frame(5));
    socket().partial('Γεια');
    s.finish();
    expect(socket().commits()).toHaveLength(1);
    socket().committed('Γεια σου.');
    expect((await outcome(s)) as { text: string }).toMatchObject({ text: 'Γεια σου.' });
  });

  it('keeps listening after an empty commit of the server', async () => {
    const s = await started();
    socket().committed('');
    socket().committed('Τα έργα μου.');
    expect((await outcome(s)) as { text: string }).toMatchObject({ text: 'Τα έργα μου.' });
  });

  it('settles with the last partial and an error when the committed text is 3 s late', async () => {
    const s = await started();
    socket().partial('Τα έργα');
    s.finish();
    const result = outcome(s);
    await pass(3000);
    expect(await result).toMatchObject({ text: 'Τα έργα', error: 'VOICE_TIMEOUT' });
  });

  it('settles with nothing when no word comes within 8 s', async () => {
    const s = await started();
    const result = outcome(s);
    await pass(7999);
    expect(socket().closedByClient).toBe(false);
    await pass(1);
    expect(await result).toEqual({ text: '', reconnected: false, truncated: false });
  });

  it('ends a turn of 60 s by itself, as cut short', async () => {
    const s = await started();
    const result = outcome(s);
    for (let t = 0; t < 59_000; t += 1000) {
      socket().partial(`λέξη ${t}`);
      await pass(1000);
    }
    expect(socket().commits()).toEqual([]);
    await pass(1000);
    expect(socket().commits()).toHaveLength(1);
    socket().committed('πολλές λέξεις');
    expect(await result).toMatchObject({ text: 'πολλές λέξεις', truncated: true });
  });

  it('closes without a result when cancelled', async () => {
    const s = await started();
    s.cancel();
    expect(await outcome(s)).toBeNull();
    expect(socket().closedByClient).toBe(true);
    s.push(frame(1));
    expect(socket().chunks()).toEqual([]);
  });
});

describe('server errors', () => {
  it.each([
    ['quota_exceeded', 'VOICE_QUOTA'],
    ['rate_limited', 'VOICE_RATE_LIMITED'],
    ['commit_throttled', 'VOICE_RATE_LIMITED'],
    ['auth_error', 'VOICE_UNAVAILABLE'],
    ['unaccepted_terms', 'VOICE_UNAVAILABLE'],
    ['invalid_request', 'VOICE_UNAVAILABLE'],
  ])('fails on %s with %s, without a second try', async (type, code) => {
    const s = await started();
    socket().fail(type);
    expect(await outcome(s)).toBe(code);
    expect(sttToken).toHaveBeenCalledOnce();
  });

  it('counts a session at its time limit as cut short', async () => {
    const s = await started();
    socket().partial('Μέχρι εδώ');
    socket().fail('session_time_limit_exceeded');
    expect(await outcome(s)).toMatchObject({ text: 'Μέχρι εδώ', truncated: true });
  });

  it('counts too little sound as nothing heard', async () => {
    const s = await started();
    socket().fail('insufficient_audio_activity');
    expect(await outcome(s)).toMatchObject({ text: '' });
  });

  it('keeps the partial text when the error comes after words were heard', async () => {
    const s = await started();
    socket().partial('Θέλω');
    socket().fail('quota_exceeded');
    expect(await outcome(s)).toMatchObject({ text: 'Θέλω', error: 'VOICE_QUOTA' });
  });
});

describe('reconnecting', () => {
  it('reconnects once with a new token and sends all the sound again', async () => {
    const s = await started();
    s.push(frame(1));
    s.push(frame(2));
    const first = socket();
    first.drop();
    await pass(0);
    expect(FakeWebSocket.all).toHaveLength(2);
    expect(socket().query().get('token')).toBe('t2');
    socket().start();
    s.push(frame(3));
    expect(socket().chunks().map((c) => firstSample(c.audio_base_64!))).toEqual([1, 2, 3]);
    socket().committed('Τα έργα μου.');
    expect(await outcome(s)).toMatchObject({ text: 'Τα έργα μου.', reconnected: true });
  });

  it('gives the new connection its own 5 s when the first breaks before the session starts', async () => {
    const s = openSttSession({ api, onPartial: partials });
    const result = outcome(s);
    await pass(3000);
    socket().drop();
    await pass(3000);
    socket().start();
    socket().committed('Τα έργα μου.');
    expect(await result).toMatchObject({ text: 'Τα έργα μου.', reconnected: true });
  });

  it('commits again on the new connection when the turn had ended', async () => {
    const s = await started();
    s.push(frame(1));
    s.finish();
    socket().fail('transcriber_error');
    await pass(0);
    socket().start();
    expect(socket().chunks()).toHaveLength(1);
    expect(socket().commits()).toHaveLength(1);
  });

  it('fails when the second connection breaks too', async () => {
    const s = await started();
    socket().drop();
    await pass(0);
    socket().start();
    socket().drop();
    expect(await outcome(s)).toBe('VOICE_UNAVAILABLE');
    expect(FakeWebSocket.all).toHaveLength(2);
  });
});
