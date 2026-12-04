import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { AssistantHttpError, confirmAction, streamChat, type AssistantEvent, type ChatRequest } from '../api/assistant';
import {
  deleteConversation,
  getConversation,
  listConversations,
  toUiState,
  type CardState,
  type ConversationSummary,
  type PendingAction,
  type ToolCall,
  type UiMessage,
} from '../api/assistantMemory';
import { el } from '../i18n/el';
import { notifyDataChanged } from '../lib/dataChanged';

export type { CardState, ConversationSummary, PendingAction, ToolCall, UiMessage };

export type AssistantStatus = 'idle' | 'thinking' | 'streaming' | 'error';
export type AssistantErrorKind = 'session' | 'rateLimit' | 'server' | 'network' | 'interrupted' | 'service';

export interface AssistantError {
  kind: AssistantErrorKind;
  message: string;
}

export interface UseAssistant {
  messages: UiMessage[];
  status: AssistantStatus;
  /** Cards still open: PENDING (buttons) or EXECUTING (no buttons). Decided ones are chips on their message. */
  pending: CardState[];
  conversationId: string | null;
  conversations: ConversationSummary[];
  loadingHistory: boolean;
  error: AssistantError | null;
  /** True when the failed turn can be re-run with `retry()`. */
  canRetry: boolean;
  send: (text: string) => void;
  stop: () => void;
  retry: () => void;
  confirm: (id: string, approve: boolean) => Promise<void>;
  openConversation: (id: string) => Promise<void>;
  newConversation: () => void;
  removeConversation: (id: string) => Promise<void>;
  refreshConversations: () => Promise<void>;
}

let counter = 0;
const nextId = () => `m${++counter}`;

function httpError(status: number | null): AssistantError {
  if (status === 401) return { kind: 'session', message: el.assistant.errors.session };
  if (status === 429) return { kind: 'rateLimit', message: el.assistant.errors.rateLimit };
  if (status === null) return { kind: 'network', message: el.assistant.errors.network };
  return { kind: 'server', message: el.assistant.errors.server };
}

const CHIP_STATUS: Record<string, ToolCall['status']> = {
  CONFIRMED: 'ok',
  FAILED: 'error',
  UNKNOWN: 'unknown',
  CANCELLED: 'cancelled',
  EXPIRED: 'cancelled',
};

const isOpen = (c: CardState) => c.status === 'PENDING' || c.status === 'EXECUTING';

/** A decided card shows as a chip on the message that asked for it. */
function withResultChips(messages: UiMessage[], cards: CardState[]): UiMessage[] {
  return messages.map((m) => {
    const chips: ToolCall[] = cards
      .filter((c) => !isOpen(c) && c.messageId === m.id)
      .map((c) => ({
        id: `confirm-${c.id}`,
        name: c.tool,
        title: c.title,
        status: CHIP_STATUS[c.status],
        summary: c.status === 'EXPIRED' ? el.assistant.confirm.expired : c.resultSummary,
        entities: [],
      }));
    return chips.length ? { ...m, tools: [...m.tools, ...chips] } : m;
  });
}

/**
 * Which conversation this tab has open, tied to the sign-in that opened it: a reload brings it back, while a new
 * sign-in (any account) starts with an empty chat. Only the end of the token's signature is stored.
 */
const OPEN_KEY = 'ergohub.assistant.open';
const sessionMark = () => localStorage.getItem('token')?.slice(-24) ?? '';

function rememberOpen(id: string | null) {
  try {
    if (id) sessionStorage.setItem(OPEN_KEY, JSON.stringify({ session: sessionMark(), id }));
    else sessionStorage.removeItem(OPEN_KEY);
  } catch {
    // Storage can be blocked; a reload then starts a new chat.
  }
}

function rememberedOpen(): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? 'null') as { session?: string; id?: string } | null;
    return saved?.id && saved.session === sessionMark() ? saved.id : null;
  } catch {
    return null;
  }
}

const statusOf = (e: unknown): number | null => {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : null;
};

/** Chat state for the assistant panel. The history lives on the server; this hook shows one conversation of it. */
export function useAssistant(): UseAssistant {
  const [messages, setMessagesState] = useState<UiMessage[]>([]);
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [pending, setPending] = useState<CardState[]>([]);
  const [error, setError] = useState<AssistantError | null>(null);
  const [conversationId, setConversationIdState] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  // With a session the history is fetched on mount, so loading starts true.
  const [loadingHistory, setLoadingHistory] = useState(() => !!localStorage.getItem('token'));
  const messagesRef = useRef<UiMessage[]>([]);
  const conversationRef = useRef<string | null>(null);
  const lastRequestRef = useRef<ChatRequest | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);
  const loadRef = useRef(0);
  const deciding = useRef(new Set<string>()); // cards whose decision is on its way, so a second click is ignored

  const setMessages = useCallback((fn: (prev: UiMessage[]) => UiMessage[]) => {
    messagesRef.current = fn(messagesRef.current);
    setMessagesState(messagesRef.current);
  }, []);

  const setConversationId = useCallback((id: string | null) => {
    conversationRef.current = id;
    setConversationIdState(id);
    rememberOpen(id);
  }, []);

  const patch = useCallback(
    (id: string, fn: (m: UiMessage) => UiMessage) => setMessages((prev) => prev.map((m) => (m.id === id ? fn(m) : m))),
    [setMessages],
  );

  /** Stops any stream and empties the open conversation (not the list). */
  const clearOpen = useCallback(() => {
    runRef.current++;
    loadRef.current++;
    abortRef.current?.abort();
    messagesRef.current = [];
    setMessagesState([]);
    setPending([]);
    setError(null);
    setStatus('idle');
    setConversationId(null);
    lastRequestRef.current = null;
    setLoadingHistory(false);
  }, [setConversationId]);

  const refreshConversations = useCallback(async () => {
    if (!localStorage.getItem('token')) return;
    try {
      setConversations(await listConversations());
    } catch {
      // the list is a convenience: the open conversation keeps working without it
    }
  }, []);

  const openConversation = useCallback(
    async (id: string) => {
      clearOpen();
      const myLoad = loadRef.current;
      setLoadingHistory(true);
      rememberOpen(id);
      try {
        const { messages: msgs, cards } = toUiState(await getConversation(id));
        if (loadRef.current !== myLoad) return;
        messagesRef.current = withResultChips(msgs, cards);
        conversationRef.current = id;
        // A long history is a lot of markdown. As a transition React renders it in slices, so the page keeps
        // answering input while the panel opens.
        startTransition(() => {
          setMessagesState(messagesRef.current);
          setPending(cards.filter(isOpen));
          setConversationIdState(id);
          setLoadingHistory(false);
        });
      } catch (e) {
        if (loadRef.current !== myLoad) return;
        // a deleted conversation (404) simply starts fresh
        rememberOpen(null);
        if (statusOf(e) !== 404) setError(httpError(statusOf(e)));
        setLoadingHistory(false);
      }
    },
    [clearOpen],
  );

  /** Loads the history list. The chat starts empty, unless this sign-in already had a conversation open. */
  const restore = useCallback(async () => {
    if (!localStorage.getItem('token')) return;
    const open = rememberedOpen();
    const myLoad = ++loadRef.current;
    setLoadingHistory(true);
    let list: ConversationSummary[] = [];
    try {
      list = await listConversations();
    } catch {
      // history is unavailable: start with an empty conversation
    }
    if (loadRef.current !== myLoad) return;
    setConversations(list);
    if (open && list.some((c) => c.id === open)) await openConversation(open);
    else setLoadingHistory(false);
  }, [openConversation]);

  const run = useCallback(
    async (assistantId: string, req: ChatRequest) => {
      const token = localStorage.getItem('token');
      if (!token) {
        setError({ kind: 'session', message: el.assistant.errors.session });
        setStatus('error');
        return;
      }
      const ctrl = new AbortController();
      abortRef.current?.abort();
      abortRef.current = ctrl;
      const myRun = ++runRef.current;
      const current = () => runRef.current === myRun && !ctrl.signal.aborted;

      lastRequestRef.current = req;
      setError(null);
      setStatus('thinking');

      const apply = (event: AssistantEvent) => {
        switch (event.type) {
          case 'conversation':
            setConversationId(event.id);
            break;
          case 'text':
            setStatus('streaming');
            patch(assistantId, (m) => ({ ...m, content: m.content + event.delta }));
            break;
          case 'tool_start':
            patch(assistantId, (m) => ({
              ...m,
              tools: [...m.tools, { id: event.id, name: event.name, title: event.title, status: 'running' }],
            }));
            break;
          case 'tool_result':
            patch(assistantId, (m) => ({
              ...m,
              tools: m.tools.map((t) =>
                t.id === event.id
                  ? { ...t, status: event.status, summary: event.summary, entities: event.entities }
                  : t,
              ),
            }));
            break;
          case 'citations':
            patch(assistantId, (m) => ({ ...m, citations: event.items }));
            break;
          case 'confirm':
            setPending((p) => [
              ...p,
              {
                id: event.id,
                tool: event.tool,
                title: event.title,
                params: event.params,
                expiresAt: event.expires_at,
                messageId: assistantId,
                status: 'PENDING',
              },
            ]);
            break;
          case 'done':
            setStatus('idle');
            break;
          case 'error':
            setError({ kind: 'service', message: event.message });
            setStatus('error');
            break;
        }
      };

      try {
        for await (const event of streamChat(req, token, ctrl.signal)) {
          if (!current()) return;
          apply(event);
        }
      } catch (e) {
        if (!current()) return;
        setError(
          e instanceof AssistantHttpError
            ? httpError(e.status)
            : { kind: 'interrupted', message: el.assistant.errors.interrupted },
        );
        setStatus('error');
        return;
      }
      if (!current()) return;
      // Aborted by stop(): keep what arrived.
      setStatus((s) => (s === 'thinking' || s === 'streaming' ? 'idle' : s));
      void refreshConversations();
    },
    [patch, refreshConversations, setConversationId],
  );

  const startAnswer = useCallback(
    (base: UiMessage[], req: ChatRequest) => {
      const assistant: UiMessage = { id: nextId(), role: 'assistant', content: '', tools: [] };
      setMessages(() => [...base, assistant]);
      void run(assistant.id, req);
    },
    [run, setMessages],
  );

  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || status === 'thinking' || status === 'streaming') return;
      const base = [...messagesRef.current, { id: nextId(), role: 'user' as const, content: trimmed, tools: [] }];
      startAnswer(base, {
        conversationId: conversationRef.current ?? undefined,
        message: trimmed,
        routeHint: window.location.pathname,
      });
    },
    [startAnswer, status],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setStatus((s) => (s === 'thinking' || s === 'streaming' ? 'idle' : s));
  }, []);

  /** Runs the failed request again into a fresh bubble. A retried message is stored twice on the server. */
  const retry = useCallback(() => {
    const list = messagesRef.current;
    const last = list[list.length - 1];
    const req = lastRequestRef.current;
    if (!last || last.role !== 'assistant' || !req) return;
    setPending((p) => p.filter((x) => x.messageId !== last.id));
    startAnswer(list.slice(0, -1), { ...req, conversationId: conversationRef.current ?? req.conversationId });
  }, [startAnswer]);

  const newConversation = useCallback(() => clearOpen(), [clearOpen]);

  const removeConversation = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
      } catch (e) {
        if (statusOf(e) !== 404) {
          setError(httpError(statusOf(e)));
          return;
        }
      }
      if (conversationRef.current === id) clearOpen();
      await refreshConversations();
    },
    [clearOpen, refreshConversations],
  );

  const confirm = useCallback(
    async (id: string, approve: boolean) => {
      const action = pending.find((p) => p.id === id);
      const token = localStorage.getItem('token');
      if (!action || action.status === 'EXECUTING' || deciding.current.has(id)) return;
      if (!token) {
        setError({ kind: 'session', message: el.assistant.errors.session });
        return;
      }
      deciding.current.add(id);
      try {
        const res = await confirmAction(id, approve, token);
        if (res.status === 'ok') notifyDataChanged();
        setPending((p) => p.filter((x) => x.id !== id));
        patch(action.messageId, (m) => ({
          ...m,
          tools: [
            ...m.tools,
            {
              id: `confirm-${id}`,
              name: action.tool,
              title: action.title,
              status: res.status === 'ok' ? 'ok' : res.status === 'cancelled' ? 'cancelled' : 'error',
              summary: res.summary,
              entities: res.entities,
            },
          ],
        }));
        // The assistant comments on the outcome; a cancelled card has nothing to comment on.
        const cid = conversationRef.current;
        if (res.status !== 'cancelled' && cid)
          startAnswer(messagesRef.current, { conversationId: cid, afterAction: id });
      } catch (e) {
        const code = e instanceof AssistantHttpError ? e.status : null;
        if (code === 404 || code === 410) {
          setPending((p) => p.filter((x) => x.id !== id));
          setError({ kind: 'service', message: el.assistant.errors.expired });
        } else if (code === 403) {
          setPending((p) => p.filter((x) => x.id !== id));
          setError({ kind: 'service', message: el.assistant.errors.forbidden });
        } else {
          setError(httpError(code));
        }
      } finally {
        deciding.current.delete(id);
      }
    },
    [pending, patch, startAnswer],
  );

  // First mount with a session: load the history.
  useEffect(() => {
    void restore();
  }, [restore]);

  // Logout (this tab or another) drops everything; a login reloads from the server.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || (e.key === 'token' && !e.newValue)) {
        clearOpen();
        setConversations([]);
      } else if (e.key === 'token' && e.newValue) {
        // possibly another account: nothing of the previous one stays on screen
        clearOpen();
        setConversations([]);
        void restore();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      // generation counters, not DOM nodes: the cleanup must bump the live value so late replies are dropped
      // eslint-disable-next-line react-hooks/exhaustive-deps
      runRef.current++;
      // eslint-disable-next-line react-hooks/exhaustive-deps
      loadRef.current++;
      abortRef.current?.abort();
    };
  }, [clearOpen, restore]);

  const canRetry = status === 'error' && error?.kind !== 'session';
  return {
    messages,
    status,
    pending,
    conversationId,
    conversations,
    loadingHistory,
    error,
    canRetry,
    send,
    stop,
    retry,
    confirm,
    openConversation,
    newConversation,
    removeConversation,
    refreshConversations,
  };
}
