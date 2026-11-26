import { act, renderHook, waitFor } from '@testing-library/react';
import { DATA_CHANGED } from '../../lib/dataChanged';
import { useAssistant } from '../useAssistant';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});
beforeEach(() => localStorage.setItem('token', 'tok'));

const enc = new TextEncoder();
const DONE = 'event: done\ndata: {"input_tokens":1,"output_tokens":1,"steps":1}\n\n';
const text = (d: string) => `event: text\ndata: ${JSON.stringify({ delta: d })}\n\n`;

function streamOf(chunks: string[], { hang = false, fail = false } = {}): Response {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      if (fail) c.error(new TypeError('network'));
      else if (!hang) c.close();
    },
  });
  return new Response(body, { status: 200 });
}

test('streams text into an assistant message and ends idle', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamOf([text('Γεια '), text('σου'), DONE]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('  πρόβλημα  '));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  expect(result.current.messages.map((m) => [m.role, m.content])).toEqual([
    ['user', 'πρόβλημα'],
    ['assistant', 'Γεια σου'],
  ]);
});

test('sends earlier turns as history', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => streamOf([text('ok'), DONE]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('ένα'));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  act(() => result.current.send('δύο'));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  const body = JSON.parse(fetchMock.mock.calls[1][1]!.body as string);
  expect(body.messages.map((m: { content: string }) => m.content)).toEqual(['ένα', 'ok', 'δύο']);
});

test('tracks tool calls and pending confirmations', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    streamOf([
      'event: tool_start\ndata: {"id":"t1","name":"my_projects","title":"Ψάχνω"}\n\n',
      'event: tool_result\ndata: {"id":"t1","status":"ok","summary":"2 έργα","entities":[]}\n\n',
      'event: confirm\ndata: {"id":"c1","tool":"post_project","title":"Νέο έργο","params":[],"expires_at":"2030-01-01T00:00:00Z"}\n\n',
      DONE,
    ]),
  );
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  expect(result.current.messages[1].tools[0]).toMatchObject({ id: 't1', status: 'ok', summary: '2 έργα' });
  expect(result.current.pending).toHaveLength(1);
});

test('confirm posts the decision, clears the pending action and records the outcome', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(
    streamOf([
      'event: confirm\ndata: {"id":"c1","tool":"post_project","title":"Νέο έργο","params":[],"expires_at":"2030-01-01T00:00:00Z"}\n\n',
      DONE,
    ]),
  );
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.pending).toHaveLength(1));
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'ok', summary: 'Δημοσιεύτηκε', entities: [] }), { status: 200 }));
  await act(() => result.current.confirm('c1', true));
  expect(result.current.pending).toHaveLength(0);
  expect(result.current.messages[1].tools.at(-1)).toMatchObject({ status: 'ok', summary: 'Δημοσιεύτηκε' });
});

async function confirmWith(status: string) {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(
    streamOf([
      'event: confirm\ndata: {"id":"c1","tool":"post_project","title":"Νέο έργο","params":[],"expires_at":"2030-01-01T00:00:00Z"}\n\n',
      DONE,
    ]),
  );
  const seen = vi.fn();
  window.addEventListener(DATA_CHANGED, seen);
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.pending).toHaveLength(1));
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status, summary: '', entities: [] }), { status: 200 }));
  await act(() => result.current.confirm('c1', status !== 'cancelled'));
  window.removeEventListener(DATA_CHANGED, seen);
  return seen;
}

test('a confirmed change tells the open pages to reload their data', async () => {
  expect(await confirmWith('ok')).toHaveBeenCalledTimes(1);
});

test('a cancelled or failed change does not reload the pages', async () => {
  expect(await confirmWith('cancelled')).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  expect(await confirmWith('error')).not.toHaveBeenCalled();
});

test('an expired confirmation (410) is dropped with a message', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(
    streamOf(['event: confirm\ndata: {"id":"c1","tool":"t","title":"T","params":[],"expires_at":"x"}\n\n', DONE]),
  );
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.pending).toHaveLength(1));
  fetchMock.mockResolvedValueOnce(new Response('', { status: 410 }));
  await act(() => result.current.confirm('c1', true));
  expect(result.current.pending).toHaveLength(0);
  expect(result.current.error?.message).toMatch(/λήξει/);
});

test('stop() aborts, keeps the partial answer and returns to idle', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(text('μισή')));
        init!.signal!.addEventListener('abort', () => c.error(new DOMException('x', 'AbortError')));
      },
    });
    return new Response(body, { status: 200 });
  });
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('streaming'));
  act(() => result.current.stop());
  await waitFor(() => expect(result.current.status).toBe('idle'));
  expect(result.current.messages[1].content).toBe('μισή');
  expect(result.current.error).toBeNull();
});

test('401 sets the session-expired error and offers no retry', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 401 }));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('error'));
  expect(result.current.error?.kind).toBe('session');
  expect(result.current.canRetry).toBe(false);
});

test('429 sets the rate-limit message', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 429 }));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.error?.kind).toBe('rateLimit'));
});

test('5xx ends in error and retry() re-runs the same question', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('ερώτηση'));
  await waitFor(() => expect(result.current.error?.kind).toBe('server'));
  expect(result.current.canRetry).toBe(true);
  fetchMock.mockResolvedValueOnce(streamOf([text('τώρα ΟΚ'), DONE]));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe('idle'));
  expect(result.current.messages.map((m) => m.content)).toEqual(['ερώτηση', 'τώρα ΟΚ']);
  expect(result.current.error).toBeNull();
});

test('a stream cut mid-answer ends in error and keeps the partial text', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamOf([text('μισή')]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('error'));
  expect(result.current.error?.kind).toBe('interrupted');
  expect(result.current.messages[1].content).toBe('μισή');
  expect(result.current.canRetry).toBe(true);
});

test('a service error event ends in error with its Greek message', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    streamOf(['event: error\ndata: {"code":"limit","message":"Όριο ημέρας"}\n\n']),
  );
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('error'));
  expect(result.current.error?.message).toBe('Όριο ημέρας');
});

test('reset() clears messages, pending actions and errors', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamOf([text('a'), DONE]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  act(() => result.current.reset());
  expect(result.current.messages).toEqual([]);
  expect(result.current.pending).toEqual([]);
});

test('removing the token (logout in another tab) clears the conversation', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamOf([text('a'), DONE]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'token', oldValue: 'tok', newValue: null }));
  });
  expect(result.current.messages).toEqual([]);
});

test('without a token the hook reports a session error and does not call the service', async () => {
  localStorage.removeItem('token');
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.error?.kind).toBe('session'));
  expect(fetchMock).not.toHaveBeenCalled();
});

test('ignores a second send while an answer is streaming', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamOf([text('a')], { hang: true }));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('streaming'));
  act(() => result.current.send('y'));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
