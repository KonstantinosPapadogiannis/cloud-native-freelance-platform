import { api } from './client';
import type { AssistantCitation, AssistantEntity, ConfirmParam } from './assistant';

/** Conversation history kept by the backend (`/api/assistant`). The JWT is added by the `api` client. */

export interface ToolCall {
  id: string;
  name: string;
  title: string;
  status: 'running' | 'ok' | 'error' | 'unknown' | 'cancelled';
  summary?: string;
  entities?: AssistantEntity[];
}

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools: ToolCall[];
  citations?: AssistantCitation[];
}

export interface PendingAction {
  id: string;
  tool: string;
  title: string;
  params: ConfirmParam[];
  expiresAt: string;
  messageId: string;
}

/** UNKNOWN: the call was cut off, so the change may or may not have happened. */
export type CardStatus = 'PENDING' | 'EXECUTING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED' | 'FAILED' | 'UNKNOWN';

export type CardState = PendingAction & { status: CardStatus; resultSummary?: string };

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface StoredMessage {
  seq: number;
  kind: 'USER' | 'ASSISTANT' | 'ACTION_RESULT';
  content: string;
  tools: unknown;
  actionId: string | null;
  createdAt: string;
}

export interface StoredAction {
  id: string;
  conversationId: string | null;
  messageSeq: number | null;
  tool: string;
  title: string;
  params: unknown;
  display: unknown;
  status: CardStatus;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  resultSummary: string | null;
  resultEntities: unknown;
}

export interface StoredConversation extends ConversationSummary {
  messages: StoredMessage[];
  actions: StoredAction[];
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const { data } = await api.get<ConversationSummary[]>('/api/assistant/conversations');
  return data;
}

export async function getConversation(id: string): Promise<StoredConversation> {
  const { data } = await api.get<StoredConversation>(`/api/assistant/conversations/${encodeURIComponent(id)}`);
  return data;
}

export async function deleteConversation(id: string): Promise<void> {
  await api.delete(`/api/assistant/conversations/${encodeURIComponent(id)}`);
}

/** The service stores an answer's citations as one extra item of its tools list. */
const CITATIONS_ID = 'citations';

function toCitations(raw: unknown): AssistantCitation[] {
  if (!Array.isArray(raw)) return [];
  const chip = raw.find((t) => typeof t === 'object' && t !== null && (t as { id?: unknown }).id === CITATIONS_ID);
  const items = (chip as { citations?: unknown } | undefined)?.citations;
  if (!Array.isArray(items)) return [];
  return items.filter(
    (c): c is AssistantCitation =>
      typeof c === 'object' &&
      c !== null &&
      typeof c.slug === 'string' &&
      typeof c.clauseId === 'string' &&
      Number.isInteger(c.version),
  );
}

function toTools(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (t): t is Record<string, unknown> =>
        typeof t === 'object' && t !== null && typeof t.id === 'string' && t.id !== CITATIONS_ID,
    )
    .map((t) => ({
      id: String(t.id),
      name: String(t.name ?? ''),
      title: String(t.title ?? ''),
      status: (['running', 'ok', 'error', 'unknown', 'cancelled'] as const).includes(t.status as ToolCall['status'])
        ? (t.status as ToolCall['status'])
        : 'error',
      summary: typeof t.summary === 'string' ? t.summary : undefined,
      entities: Array.isArray(t.entities) ? (t.entities as AssistantEntity[]) : [],
    }));
}

/** Display rows of a stored action: [{label, value}]. Anything else shows no rows. */
function toParams(display: unknown): ConfirmParam[] {
  if (!Array.isArray(display)) return [];
  return display
    .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
    .map((p) => ({ label: String(p.label ?? ''), value: String(p.value ?? '') }));
}

/** An ACTION_RESULT item is not a bubble: it gives its card the final status. */
export function toUiState(conv: StoredConversation): { messages: UiMessage[]; cards: CardState[] } {
  const messages: UiMessage[] = [];
  const idBySeq = new Map<number, string>();
  for (const m of conv.messages) {
    if (m.kind === 'ACTION_RESULT') continue;
    const id = `s${m.seq}`;
    idBySeq.set(m.seq, id);
    messages.push({ id, role: m.kind === 'USER' ? 'user' : 'assistant', content: m.content,
      tools: toTools(m.tools),
      citations: toCitations(m.tools),
    });
  }
  const resultByAction = new Map(
    conv.messages.filter((m) => m.kind === 'ACTION_RESULT' && m.actionId).map((m) => [m.actionId as string, m]),
  );
  const cards: CardState[] = conv.actions.map((a) => {
    const result = resultByAction.get(a.id);
    return {
      id: a.id,
      tool: a.tool,
      title: a.title,
      params: toParams(a.display),
      expiresAt: a.expiresAt,
      messageId: (a.messageSeq !== null && idBySeq.get(a.messageSeq)) || messages[messages.length - 1]?.id || '',
      status: a.status,
      // A cancelled or expired card has no result text: the stored marker is an internal word, not UI copy.
      resultSummary:
        a.status === 'CANCELLED' || a.status === 'EXPIRED' ? undefined : (a.resultSummary ?? result?.content),
    };
  });
  return { messages, cards };
}
