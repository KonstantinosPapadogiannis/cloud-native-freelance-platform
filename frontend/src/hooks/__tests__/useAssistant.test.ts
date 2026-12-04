import { act, renderHook, waitFor } from '@testing-library/react';
import { DATA_CHANGED } from '../../lib/dataChanged';
import * as memory from '../../api/assistantMemory';
import { useAssistant } from '../useAssistant';

vi.mock('../../api/client', () => ({ api: {} }));
vi.mock('../../api/assistantMemory', async (orig) => ({
  ...(await orig<typeof import('../../api/assistantMemory')>()),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});
beforeEach(() => {
  localStorage.setItem('token', 'tok');
  vi.mocked(memory.listConversations).mockReset().mockResolvedValue([]);
  vi.mocked(memory.getConversation).mockReset();
  vi.mocked(memory.deleteConversation).mockReset().mockResolvedValue(undefined);
});

const stored = (over: Partial<memory.StoredConversation> = {}): memory.StoredConversation => ({
  id: 'c-1',
  title: 'Συζήτηση',
  updatedAt: '2030-01-01T00:00:00Z',
  messages: [
    { seq: 1, kind: 'USER', content: 'ανάρτηση', tools: [], actionId: null, createdAt: '' },
    { seq: 2, kind: 'ASSISTANT', content: 'Έτοιμο', tools: [], actionId: null, createdAt: '' },
  ],
  actions: [],
  ...over,
});
const action = (over: Partial<memory.StoredAction> = {}): memory.StoredAction => ({
  id: 'a-1',
  conversationId: 'c-1',
  messageSeq: 2,
  tool: 'post_project',
  title: 'Νέο έργο',
  params: {},
  display: [{ label: 'Τίτλος', value: 'Site' }],
  status: 'PENDING',
  createdAt: '',
  expiresAt: '2030-01-01T00:00:00Z',
  decidedAt: null,
  resultSummary: null,
  resultEntities: [],
  ...over,
});
const conv = (id = 'c-1') => ({ id, title: 'Συζήτηση', updatedAt: '2030-01-01T00:00:00Z' });
/** Renders the hook and opens a stored conversation from the history list. */
async function openedHook(id = 'c-1') {
  const view = renderHook(() => useAssistant());
  await waitFor(() => expect(view.result.current.loadingHistory).toBe(false));
  await act(() => view.result.current.openConversation(id));
  return view;
}
const tokenChanged = (oldValue: string | null, newValue: string | null) =>
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'token', oldValue, newValue }));
  });
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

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

test('send posts only conversation id, message and the current page', async () => {
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => streamOf(['event: conversation\ndata: {"id":"c-9"}\n\n', text('ok'), DONE]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('ένα'));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  act(() => result.current.send('δύο'));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(bodyOf(fetchMock.mock.calls[0])).not.toHaveProperty('conversation_id');
  const body = bodyOf(fetchMock.mock.calls[1]);
  expect(body).toEqual({ conversation_id: 'c-9', message: 'δύο', route_hint: '/', locale: 'el' });
  expect(body).not.toHaveProperty('messages');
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
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ status: 'ok', summary: 'Δημοσιεύτηκε', entities: [] }), { status: 200 }),
  );
  await act(() => result.current.confirm('c1', true));
  expect(result.current.pending).toHaveLength(0);
  expect(result.current.messages[1].tools.at(-1)).toMatchObject({ status: 'ok', summary: 'Δημοσιεύτηκε' });
});

test('a second click while the decision is on its way sends nothing', async () => {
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
  fetchMock.mockClear();
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ status: 'cancelled', summary: '', entities: [] }), { status: 200 }),
  );
  await act(async () => {
    await Promise.all([result.current.confirm('c1', false), result.current.confirm('c1', false)]);
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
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

test('newConversation() clears messages, pending actions and errors', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(streamOf([text('a'), DONE]));
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.status).toBe('idle'));
  act(() => result.current.newConversation());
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

test('a new sign-in lists the history but starts a fresh chat', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  const { result } = renderHook(() => useAssistant());
  await waitFor(() => expect(result.current.loadingHistory).toBe(false));
  expect(result.current.conversations).toHaveLength(1);
  expect(result.current.messages).toEqual([]);
  expect(result.current.conversationId).toBeNull();
  expect(memory.getConversation).not.toHaveBeenCalled();
});

test('a conversation left open under an earlier sign-in is not reopened', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored());
  (await openedHook()).unmount();
  localStorage.setItem('token', 'tok2');
  const { result } = renderHook(() => useAssistant());
  await waitFor(() => expect(result.current.loadingHistory).toBe(false));
  expect(result.current.messages).toEqual([]);
  expect(result.current.conversationId).toBeNull();
});

test('after starting a new chat a reload stays fresh', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored());
  const first = await openedHook();
  act(() => first.result.current.newConversation());
  first.unmount();
  const { result } = renderHook(() => useAssistant());
  await waitFor(() => expect(result.current.loadingHistory).toBe(false));
  expect(result.current.messages).toEqual([]);
});

test('a reload in the same sign-in keeps the open conversation', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored({ actions: [action()] }));
  (await openedHook()).unmount();
  const { result } = renderHook(() => useAssistant());
  await waitFor(() => expect(result.current.messages).toHaveLength(2));
  expect(result.current.conversationId).toBe('c-1');
  expect(result.current.conversations).toHaveLength(1);
  expect(result.current.messages.map((m) => [m.role, m.content])).toEqual([
    ['user', 'ανάρτηση'],
    ['assistant', 'Έτοιμο'],
  ]);
  expect(result.current.pending).toHaveLength(1);
  expect(result.current.pending[0]).toMatchObject({ id: 'a-1', status: 'PENDING', messageId: 's2' });
  expect(result.current.loadingHistory).toBe(false);
});

test('restores executing card without buttons', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored({ actions: [action({ status: 'EXECUTING' })] }));
  const { result } = await openedHook();
  await waitFor(() => expect(result.current.pending).toHaveLength(1));
  expect(result.current.pending[0].status).toBe('EXECUTING');
});

test('a decided card becomes a result chip and its ACTION_RESULT is not a bubble', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockResolvedValue(
    stored({
      messages: [
        ...stored().messages,
        { seq: 3, kind: 'ACTION_RESULT', content: 'ok', tools: [], actionId: 'a-1', createdAt: '' },
      ],
      actions: [action({ status: 'CONFIRMED', resultSummary: 'Δημοσιεύτηκε' })],
    }),
  );
  const { result } = await openedHook();
  await waitFor(() => expect(result.current.messages).toHaveLength(2));
  expect(result.current.pending).toHaveLength(0);
  expect(result.current.messages[1].tools.at(-1)).toMatchObject({ status: 'ok', summary: 'Δημοσιεύτηκε' });
});

test('confirm triggers follow-up stream', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(
    streamOf([
      'event: conversation\ndata: {"id":"c-9"}\n\n',
      'event: confirm\ndata: {"id":"c1","tool":"post_project","title":"Νέο έργο","params":[],"expires_at":"2030-01-01T00:00:00Z"}\n\n',
      DONE,
    ]),
  );
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.pending).toHaveLength(1));
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ status: 'ok', summary: 'Έγινε', entities: [] }), { status: 200 }),
  );
  fetchMock.mockResolvedValueOnce(streamOf([text('Δημοσιεύτηκε'), DONE]));
  await act(() => result.current.confirm('c1', true));
  await waitFor(() => expect(result.current.messages.at(-1)?.content).toBe('Δημοσιεύτηκε'));
  expect(bodyOf(fetchMock.mock.calls[2])).toEqual({ conversation_id: 'c-9', after_action: 'c1', locale: 'el' });
  expect(result.current.messages).toHaveLength(3);
});

test('cancel does not stream', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  fetchMock.mockResolvedValueOnce(
    streamOf([
      'event: conversation\ndata: {"id":"c-9"}\n\n',
      'event: confirm\ndata: {"id":"c1","tool":"t","title":"T","params":[],"expires_at":"2030-01-01T00:00:00Z"}\n\n',
      DONE,
    ]),
  );
  const { result } = renderHook(() => useAssistant());
  act(() => result.current.send('x'));
  await waitFor(() => expect(result.current.pending).toHaveLength(1));
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ status: 'cancelled', summary: '', entities: [] }), { status: 200 }),
  );
  await act(() => result.current.confirm('c1', false));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('deleted conversation starts fresh', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockRejectedValue(Object.assign(new Error('gone'), { status: 404 }));
  const { result } = await openedHook();
  await waitFor(() => expect(result.current.loadingHistory).toBe(false));
  expect(result.current.messages).toEqual([]);
  expect(result.current.conversationId).toBeNull();
  expect(result.current.error).toBeNull();
});

test('logout clears and the next login starts fresh with its history', async () => {
  vi.mocked(memory.listConversations).mockResolvedValue([conv()]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored());
  const { result } = await openedHook();
  localStorage.removeItem('token');
  tokenChanged('tok', null);
  expect(result.current.messages).toEqual([]);
  expect(result.current.conversations).toEqual([]);
  expect(result.current.conversationId).toBeNull();
  localStorage.setItem('token', 'tok2');
  tokenChanged(null, 'tok2');
  await waitFor(() => expect(result.current.conversations).toHaveLength(1));
  expect(result.current.messages).toEqual([]);
});

test('another account signing in from another tab drops the open chat and the list', async () => {
  vi.mocked(memory.listConversations).mockResolvedValueOnce([conv()]).mockResolvedValue([]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored());
  const { result } = await openedHook();
  localStorage.setItem('token', 'other');
  tokenChanged('tok', 'other');
  expect(result.current.messages).toEqual([]);
  expect(result.current.conversations).toEqual([]);
  expect(result.current.conversationId).toBeNull();
});

test('removeConversation of the open one starts fresh', async () => {
  vi.mocked(memory.listConversations).mockResolvedValueOnce([conv()]).mockResolvedValue([]);
  vi.mocked(memory.getConversation).mockResolvedValue(stored());
  const { result } = await openedHook();
  await waitFor(() => expect(result.current.messages).toHaveLength(2));
  await act(() => result.current.removeConversation('c-1'));
  expect(memory.deleteConversation).toHaveBeenCalledWith('c-1');
  expect(result.current.messages).toEqual([]);
  expect(result.current.conversationId).toBeNull();
});
