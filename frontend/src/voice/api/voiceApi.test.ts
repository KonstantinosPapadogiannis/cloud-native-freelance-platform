import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVoiceApi, VoiceError } from './voiceApi';

const bytes = (...n: number[]) => new Uint8Array(n);
const problem = (status: number, code: string) =>
  new Response(JSON.stringify({ status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

/** A response body the test feeds by hand. */
function feed(headers: Record<string, string> = {}) {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) });
  return { response: new Response(body, { headers }), ctrl };
}

const net = vi.fn<typeof fetch>();
const api = createVoiceApi();
const ask = (signal = new AbortController().signal) =>
  api.speech({ text: 'Γεια σου.', previousRequestIds: ['r1'], purpose: 'answer' }, signal);
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'no error',
    (e: unknown) => (e instanceof VoiceError ? e.code : `other: ${String(e)}`),
  );

beforeEach(() => {
  vi.stubGlobal('fetch', net);
  localStorage.setItem('token', 'jwt');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('GET /api/voice/config', () => {
  it('returns what the server allows', async () => {
    net.mockResolvedValue(Response.json({ enabled: true, limits: { dailyCharsLeft: 900 } }));
    expect(await api.config()).toMatchObject({ enabled: true });
    expect(net.mock.calls[0][0]).toBe('/api/voice/config');
    expect(net.mock.calls[0][1]!.headers).toMatchObject({ Authorization: 'Bearer jwt' });
  });

  it.each([
    ['an error', () => net.mockResolvedValue(problem(503, 'VOICE_UNAVAILABLE'))],
    ['no network', () => net.mockRejectedValue(new TypeError('failed'))],
    ['an answer that is not JSON', () => net.mockResolvedValue(new Response('<html>'))],
  ])('counts %s as voice off', async (_, given) => {
    given();
    expect(await api.config()).toEqual({ enabled: false });
  });

  it('asks nothing without a session', async () => {
    localStorage.clear();
    expect(await api.config()).toEqual({ enabled: false });
    expect(net).not.toHaveBeenCalled();
  });
});

describe('POST /api/voice/speech', () => {
  it('sends the §10 body and streams the sound as it arrives', async () => {
    const { response, ctrl } = feed({ 'X-Voice-Request-Id': 'r2', 'X-Voice-Dry-Run': 'true' });
    net.mockResolvedValue(response);
    ctrl.enqueue(bytes(1, 2));
    const speech = await ask();
    const [url, init] = net.mock.calls[0];
    expect(url).toBe('/api/voice/speech');
    expect(init!.method).toBe('POST');
    expect(JSON.parse(init!.body as string)).toEqual({
      text: 'Γεια σου.',
      previousRequestIds: ['r1'],
      purpose: 'answer',
    });
    expect(speech.requestId).toBe('r2');
    const it = speech.chunks[Symbol.asyncIterator]();
    expect((await it.next()).value).toEqual(bytes(1, 2));
    ctrl.enqueue(bytes(3));
    ctrl.close();
    expect((await it.next()).value).toEqual(bytes(3));
    expect((await it.next()).done).toBe(true);
  });

  it('has no request id when the server did not send one', async () => {
    const { response, ctrl } = feed();
    net.mockResolvedValue(response);
    ctrl.close();
    expect((await ask()).requestId).toBeNull();
  });

  it.each([
    [400, 'VOICE_BAD_REQUEST'],
    [403, 'VOICE_NOT_ALLOWED'],
    [429, 'VOICE_RATE_LIMITED'],
    [429, 'VOICE_BUDGET'],
    [503, 'VOICE_QUOTA'],
    [503, 'VOICE_UNAVAILABLE'],
    [504, 'VOICE_TIMEOUT'],
  ])('%i keeps the code %s', async (status, code) => {
    net.mockResolvedValue(problem(status, code));
    expect(await codeOf(ask())).toBe(code);
  });

  it.each([
    ['a proxy error', () => net.mockResolvedValue(new Response('Bad gateway', { status: 502 }))],
    ['a code it does not know', () => net.mockResolvedValue(problem(500, 'SOMETHING_ELSE'))],
    ['no network', () => net.mockRejectedValue(new TypeError('failed'))],
  ])('%s becomes VOICE_UNAVAILABLE', async (_, given) => {
    given();
    expect(await codeOf(ask())).toBe('VOICE_UNAVAILABLE');
  });

  it('gives up with VOICE_TIMEOUT when no sound comes for 8 seconds', async () => {
    vi.useFakeTimers();
    let aborted = false;
    net.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const code = codeOf(ask());
    await vi.advanceTimersByTimeAsync(7900);
    expect(aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await code).toBe('VOICE_TIMEOUT');
    expect(aborted).toBe(true);
  });

  // The server gives ElevenLabs 5 seconds for the first sound, after reading the balance if it has to.
  it('is still waiting when a server that used all of its own time answers', async () => {
    vi.useFakeTimers();
    const { response, ctrl } = feed();
    net.mockImplementation(
      (_, init) =>
        new Promise((resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          setTimeout(() => resolve(response), 5500);
        }),
    );
    const speech = ask();
    const code = codeOf(speech);
    await vi.advanceTimersByTimeAsync(5500);
    expect(await code).toBe('no error');
    ctrl.close();
    await (await speech).chunks[Symbol.asyncIterator]().next();
  });

  it('does the same when the sound stops coming in the middle', async () => {
    vi.useFakeTimers();
    const { response, ctrl } = feed();
    net.mockResolvedValue(response);
    const it = (await ask()).chunks[Symbol.asyncIterator]();
    ctrl.enqueue(bytes(1, 2));
    await it.next();
    const code = codeOf(it.next());
    await vi.advanceTimersByTimeAsync(5100);
    expect(await code).toBe('VOICE_TIMEOUT');
  });

  it('reports a stream that breaks as VOICE_UNAVAILABLE', async () => {
    const { response, ctrl } = feed();
    net.mockResolvedValue(response);
    const it = (await ask()).chunks[Symbol.asyncIterator]();
    const code = codeOf(it.next());
    ctrl.error(new TypeError('network error'));
    expect(await code).toBe('VOICE_UNAVAILABLE');
  });

  it('reports an interruption as an abort, never as a failure', async () => {
    const stop = new AbortController();
    net.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const speech = ask(stop.signal);
    stop.abort();
    await expect(speech).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('POST /api/voice/stt-token', () => {
  const issued = {
    token: 'single-use',
    expiresAt: '2026-12-14T12:00:00Z',
    url: 'wss://api.elevenlabs.io/v1/speech-to-text/realtime',
    query: { model_id: 'scribe_v2_realtime', language_code: 'el', keyterms: ['ErgoHub'] },
  };

  it('asks for a token of one use, with the session and nothing in the body', async () => {
    net.mockResolvedValue(Response.json(issued));
    expect(await api.sttToken()).toEqual({ token: 'single-use', url: issued.url, query: issued.query });
    const [path, init] = net.mock.calls[0];
    expect(path).toBe('/api/voice/stt-token');
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer jwt' } });
    expect(init!.body).toBeUndefined();
  });

  it('passes on the code the server gives', async () => {
    net.mockResolvedValue(problem(429, 'VOICE_RATE_LIMITED'));
    expect(await codeOf(api.sttToken())).toBe('VOICE_RATE_LIMITED');
  });

  it.each([
    ['no network', () => net.mockRejectedValue(new TypeError('failed'))],
    ['a body without a token', () => net.mockResolvedValue(Response.json({ ...issued, token: '' }))],
    ['an address that is not a secure socket', () => net.mockResolvedValue(Response.json({ ...issued, url: 'ws://x' }))],
    ['an answer that is not JSON', () => net.mockResolvedValue(new Response('<html>'))],
  ])('counts %s as unavailable', async (_, given) => {
    given();
    expect(await codeOf(api.sttToken())).toBe('VOICE_UNAVAILABLE');
  });

  it('asks nothing without a session', async () => {
    localStorage.clear();
    expect(await codeOf(api.sttToken())).toBe('VOICE_NOT_ALLOWED');
    expect(net).not.toHaveBeenCalled();
  });
});
