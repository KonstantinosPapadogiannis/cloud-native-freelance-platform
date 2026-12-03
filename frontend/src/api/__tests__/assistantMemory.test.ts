import { api } from '../client';
import {
  deleteConversation,
  getConversation,
  listConversations,
  toUiState,
  type StoredConversation,
} from '../assistantMemory';

vi.mock('../client', () => ({ api: { get: vi.fn(), delete: vi.fn() } }));
afterEach(() => vi.clearAllMocks());

test('list, get and delete use the conversation endpoints', async () => {
  const get = vi.mocked(api.get).mockResolvedValue({ data: [] });
  const del = vi.mocked(api.delete).mockResolvedValue({ data: null });
  await listConversations();
  await getConversation('a b');
  await deleteConversation('x');
  expect(get.mock.calls.map((c) => c[0])).toEqual([
    '/api/assistant/conversations',
    '/api/assistant/conversations/a%20b',
  ]);
  expect(del).toHaveBeenCalledWith('/api/assistant/conversations/x');
});

const conv: StoredConversation = {
  id: 'c',
  title: 't',
  updatedAt: '',
  messages: [
    { seq: 1, kind: 'USER', content: 'q', tools: [], actionId: null, createdAt: '' },
    {
      seq: 2,
      kind: 'ASSISTANT',
      content: 'a',
      tools: [
        { id: 't1', name: 'my_projects', title: 'Ψάχνω', status: 'ok', summary: 's', entities: [] },
        { id: 't2', status: 'weird' },
      ],
      actionId: null,
      createdAt: '',
    },
    { seq: 3, kind: 'ACTION_RESULT', content: 'r', tools: [], actionId: 'a1', createdAt: '' },
  ],
  actions: [
    {
      id: 'a1',
      conversationId: 'c',
      messageSeq: 2,
      tool: 'post_project',
      title: 'T',
      params: {},
      display: [{ label: 'L', value: 'V' }],
      status: 'FAILED',
      createdAt: '',
      expiresAt: 'x',
      decidedAt: null,
      resultSummary: 'boom',
      resultEntities: [],
    },
  ],
};

test('toUiState maps messages, tools and cards; ACTION_RESULT is no bubble', () => {
  const { messages, cards } = toUiState(conv);
  expect(messages.map((m) => [m.id, m.role])).toEqual([
    ['s1', 'user'],
    ['s2', 'assistant'],
  ]);
  expect(messages[1].tools.map((t) => [t.id, t.status])).toEqual([
    ['t1', 'ok'],
    ['t2', 'error'],
  ]);
  expect(cards).toEqual([
    {
      id: 'a1',
      tool: 'post_project',
      title: 'T',
      params: [{ label: 'L', value: 'V' }],
      expiresAt: 'x',
      messageId: 's2',
      status: 'FAILED',
      resultSummary: 'boom',
    },
  ]);
});

test('toUiState gives a cancelled or expired card no summary, even when the stored ACTION_RESULT has text', () => {
  for (const status of ['CANCELLED', 'EXPIRED'] as const) {
    const stored = {
      ...conv,
      messages: conv.messages.map((m) => (m.kind === 'ACTION_RESULT' ? { ...m, content: 'cancelled' } : m)),
      actions: [{ ...conv.actions[0], status, resultSummary: null }],
    };
    expect(toUiState(stored).cards[0].resultSummary).toBeUndefined();
  }
});
