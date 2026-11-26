import { AssistantHttpError, AssistantStreamError, confirmAction, streamChat } from '../assistant';
import type { AssistantEvent } from '../assistant';

afterEach(() => vi.restoreAllMocks());

const enc = new TextEncoder();

function sseResponse(chunks: string[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(stream, { status, headers: { 'Content-Type': 'text/event-stream' } });
}

async function collect(it: AsyncIterable<AssistantEvent>): Promise<AssistantEvent[]> {
  const out: AssistantEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

const DONE = 'event: done\ndata: {"input_tokens":1,"output_tokens":2,"steps":1}\n\n';
const msgs = { conversationId: 'c-1', message: 'γεια' };

test('sends the bearer token and a snake_case body without history', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(sseResponse([DONE]));
  await collect(streamChat(msgs, 'tok', new AbortController().signal));
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('/assistant/chat');
  expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  expect(JSON.parse(init!.body as string)).toEqual({ conversation_id: 'c-1', message: 'γεια', locale: 'el' });
});

test('parses events split across chunks, including inside a multibyte character', async () => {
  const full = enc.encode('event: text\ndata: {"delta":"Καλημέρα"}\n\n' + DONE);
  const cut = 28; // lands inside a Greek letter
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(full.slice(0, cut));
      c.enqueue(full.slice(cut));
      c.close();
    },
  });
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status: 200 }));
  const events = await collect(streamChat(msgs, 't', new AbortController().signal));
  expect(events.map((e) => e.type)).toEqual(['text', 'done']);
  expect(events[0]).toEqual({ type: 'text', delta: 'Καλημέρα' });
});

test('handles CRLF separators and several events in one chunk', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    sseResponse(['event: text\r\ndata: {"delta":"a"}\r\n\r\nevent: text\r\ndata: {"delta":"b"}\r\n\r\n' + DONE]),
  );
  const events = await collect(streamChat(msgs, 't', new AbortController().signal));
  expect(events.filter((e) => e.type === 'text')).toHaveLength(2);
});

test('maps tool_start, tool_result and confirm events', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    sseResponse([
      'event: tool_start\ndata: {"id":"1","name":"my_projects","title":"Ψάχνω"}\n\n',
      'event: tool_result\ndata: {"id":"1","status":"ok","summary":"3","entities":[{"kind":"project","id":7,"label":"X"}]}\n\n',
      'event: confirm\ndata: {"id":"c","tool":"post_project","title":"T","params":[{"label":"a","value":"b"}],"expires_at":"2026-01-01T00:00:00Z"}\n\n',
      DONE,
    ]),
  );
  const events = await collect(streamChat(msgs, 't', new AbortController().signal));
  expect(events.map((e) => e.type)).toEqual(['tool_start', 'tool_result', 'confirm', 'done']);
  expect(events[2]).toMatchObject({ type: 'confirm', id: 'c', expires_at: '2026-01-01T00:00:00Z' });
});

test('ignores events of unknown type and malformed data', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    sseResponse(['event: ping\ndata: {}\n\n', ': comment\n\n', 'event: text\ndata: not-json\n\n', DONE]),
  );
  const events = await collect(streamChat(msgs, 't', new AbortController().signal));
  expect(events.map((e) => e.type)).toEqual(['done']);
});

test.each([401, 429, 503])('HTTP %i becomes AssistantHttpError with that status', async (status) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status }));
  await expect(collect(streamChat(msgs, 't', new AbortController().signal))).rejects.toMatchObject({
    name: 'AssistantHttpError',
    status,
  });
});

test('a network failure becomes AssistantHttpError with null status', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
  const err = await collect(streamChat(msgs, 't', new AbortController().signal)).catch((e) => e);
  expect(err).toBeInstanceOf(AssistantHttpError);
  expect(err.status).toBeNull();
});

test('a stream that ends without done or error is an interruption', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(sseResponse(['event: text\ndata: {"delta":"a"}\n\n']));
  await expect(collect(streamChat(msgs, 't', new AbortController().signal))).rejects.toBeInstanceOf(
    AssistantStreamError,
  );
});

test('aborting ends the iteration without an error', async () => {
  const ctrl = new AbortController();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode('event: text\ndata: {"delta":"a"}\n\n'));
        init!.signal!.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
      },
    });
    return new Response(body, { status: 200 });
  });
  const seen: AssistantEvent[] = [];
  for await (const e of streamChat(msgs, 't', ctrl.signal)) {
    seen.push(e);
    ctrl.abort();
  }
  expect(seen).toHaveLength(1);
});

test('confirmAction posts id and decision and returns the result', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ status: 'ok', summary: 'Έγινε', entities: [] }), { status: 200 }));
  const res = await confirmAction('abc', true, 'tok');
  expect(res.status).toBe('ok');
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('/assistant/confirm');
  expect(JSON.parse(init!.body as string)).toEqual({ id: 'abc', approve: true });
});

test.each([403, 404, 410, 429])('confirmAction maps HTTP %i to AssistantHttpError', async (status) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status }));
  await expect(confirmAction('abc', false, 'tok')).rejects.toMatchObject({ status });
});
