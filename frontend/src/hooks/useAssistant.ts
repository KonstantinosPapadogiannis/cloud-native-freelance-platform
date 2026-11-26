import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AssistantHttpError,
  confirmAction,
  streamChat,
  type AssistantEntity,
  type AssistantEvent,
  type ChatMessage,
  type ConfirmParam,
} from '../api/assistant';
import { el } from '../i18n/el';
import { notifyDataChanged } from '../lib/dataChanged';

export type AssistantStatus = 'idle' | 'thinking' | 'streaming' | 'error';
export type AssistantErrorKind = 'session' | 'rateLimit' | 'server' | 'network' | 'interrupted' | 'service';

export interface ToolCall {
  id: string;
  name: string;
  title: string;
  status: 'running' | 'ok' | 'error' | 'cancelled';
  summary?: string;
  entities?: AssistantEntity[];
}

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools: ToolCall[];
}

export interface PendingAction {
  id: string;
  tool: string;
  title: string;
  params: ConfirmParam[];
  expiresAt: string;
  messageId: string;
}

export interface AssistantError {
  kind: AssistantErrorKind;
  message: string;
}

export interface UseAssistant {
  messages: UiMessage[];
  status: AssistantStatus;
  pending: PendingAction[];
  error: AssistantError | null;
  /** True when the failed turn can be re-run with `retry()`. */
  canRetry: boolean;
  send: (text: string) => void;
  stop: () => void;
  retry: () => void;
  confirm: (id: string, approve: boolean) => Promise<void>;
  reset: () => void;
}

let counter = 0;
const nextId = () => `m${++counter}`;

function httpError(status: number | null): AssistantError {
  if (status === 401) return { kind: 'session', message: el.assistant.errors.session };
  if (status === 429) return { kind: 'rateLimit', message: el.assistant.errors.rateLimit };
  if (status === null) return { kind: 'network', message: el.assistant.errors.network };
  return { kind: 'server', message: el.assistant.errors.server };
}

function toHistory(messages: UiMessage[]): ChatMessage[] {
  return messages.filter((m) => m.content.trim() !== '').map((m) => ({ role: m.role, content: m.content }));
}

/** Chat state for the assistant panel. History lives in memory only and is cleared on logout. */
export function useAssistant(): UseAssistant {
  const [messages, setMessagesState] = useState<UiMessage[]>([]);
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [error, setError] = useState<AssistantError | null>(null);
  const messagesRef = useRef<UiMessage[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);

  const setMessages = useCallback((fn: (prev: UiMessage[]) => UiMessage[]) => {
    messagesRef.current = fn(messagesRef.current);
    setMessagesState(messagesRef.current);
  }, []);

  const patch = useCallback(
    (id: string, fn: (m: UiMessage) => UiMessage) => setMessages((prev) => prev.map((m) => (m.id === id ? fn(m) : m))),
    [setMessages],
  );

  const run = useCallback(
    async (assistantId: string, history: ChatMessage[]) => {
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

      setError(null);
      setStatus('thinking');

      const apply = (event: AssistantEvent) => {
        switch (event.type) {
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
                t.id === event.id ? { ...t, status: event.status, summary: event.summary, entities: event.entities } : t,
              ),
            }));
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
        for await (const event of streamChat(history, token, ctrl.signal)) {
          if (!current()) return;
          apply(event);
        }
      } catch (e) {
        if (!current()) return;
        setError(e instanceof AssistantHttpError ? httpError(e.status) : { kind: 'interrupted', message: el.assistant.errors.interrupted });
        setStatus('error');
        return;
      }
      // Aborted by stop(): keep what arrived.
      if (current()) setStatus((s) => (s === 'thinking' || s === 'streaming' ? 'idle' : s));
    },
    [patch],
  );

  const start = useCallback(
    (base: UiMessage[]) => {
      const assistant: UiMessage = { id: nextId(), role: 'assistant', content: '', tools: [] };
      setMessages(() => [...base, assistant]);
      void run(assistant.id, toHistory(base));
    },
    [run, setMessages],
  );

  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || status === 'thinking' || status === 'streaming') return;
      start([...messagesRef.current, { id: nextId(), role: 'user', content: trimmed, tools: [] }]);
    },
    [start, status],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setStatus((s) => (s === 'thinking' || s === 'streaming' ? 'idle' : s));
  }, []);

  const retry = useCallback(() => {
    const list = messagesRef.current;
    const last = list[list.length - 1];
    if (!last || last.role !== 'assistant') return;
    const base = list.slice(0, -1);
    if (base.length === 0 || base[base.length - 1].role !== 'user') return;
    setPending((p) => p.filter((x) => x.messageId !== last.id));
    start(base);
  }, [start]);

  const reset = useCallback(() => {
    runRef.current++;
    abortRef.current?.abort();
    messagesRef.current = [];
    setMessagesState([]);
    setPending([]);
    setError(null);
    setStatus('idle');
  }, []);

  const confirm = useCallback(
    async (id: string, approve: boolean) => {
      const action = pending.find((p) => p.id === id);
      const token = localStorage.getItem('token');
      if (!action) return;
      if (!token) {
        setError({ kind: 'session', message: el.assistant.errors.session });
        return;
      }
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
      }
    },
    [pending, patch],
  );

  // Logout (this tab or another) removes the token: drop the conversation.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'token' && !e.newValue) reset();
      if (e.key === null) reset();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      runRef.current++;
      abortRef.current?.abort();
    };
  }, [reset]);

  const canRetry = status === 'error' && error?.kind !== 'session';
  return { messages, status, pending, error, canRetry, send, stop, retry, confirm, reset };
}
