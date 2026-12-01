import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftIcon, CheckCheckIcon, CheckIcon, ClockIcon, SendIcon } from 'lucide-react';
import el from '@/i18n/el';
import {
  MESSAGE_PAGE_SIZE,
  getConversation,
  getConversations,
  getMessages,
  markChatRead,
  sendMessage,
} from '@/api/app';
import type { ChatMessage, Conversation } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { TIME_ZONE } from '@/lib/format';
import { publishUnread } from '@/hooks/useUnreadMessages';
import { useChatSocket, type ChatEvent, type SocketStatus } from '@/hooks/useChatSocket';
import { getSession } from '@/lib/session';
import { cn } from '@/lib/utils';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar } from '@/components/public/Avatar';

const t = el.app.messenger;
const TYPING_THROTTLE_MS = 2500;
const TYPING_IDLE_MS = 3000;
const TYPING_EXPIRE_MS = 6000;
const FALLBACK_POLL_MS = 8000;

/** Below the `lg` breakpoint only one pane is shown, so focus has to follow it. */
const isNarrow = () => window.matchMedia('(max-width: 1023.98px)').matches;

const timeZone = TIME_ZONE;
const day = (date: Date) => date.toLocaleDateString('en-CA', { timeZone });

const time = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('el-GR', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

const nameOf = (c: Conversation) => c.counterpartName ?? c.counterpartUsername;
const keyOf = (c: { projectId: number; freelancerUsername: string }) => `${c.projectId}/${c.freelancerUsername}`;
const matches = (c: Conversation, e: { projectId: number; freelancer: string }) =>
  c.projectId === e.projectId && c.freelancerUsername === e.freelancer;

function blockReason(c: Conversation): string {
  if (c.sendBlock === 'APPLICATION_REJECTED') return t.rejected;
  if (c.sendBlock === 'AWAITING_CLIENT') return t.awaitingClient;
  if (c.projectStatus === 'COMPLETED') return t.closed;
  if (c.projectStatus === 'EXPIRED') return t.expired;
  return t.unavailable;
}

/** Today shows the time, anything older shows the short date. */
function listTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return day(d) === day(new Date())
    ? time(iso)
    : d.toLocaleDateString('el-GR', { timeZone, day: 'numeric', month: 'short' });
}

function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('el-GR', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function PresenceAvatar({ name, src, online }: { name: string; src?: string | null; online?: boolean }) {
  return (
    <span className="relative shrink-0" aria-hidden="true">
      <Avatar name={name} src={src} className="size-11" />
      {online && (
        <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-surface bg-emerald-500" />
      )}
    </span>
  );
}

function ConversationRow({
  c,
  active,
  me,
  online,
  onOpen,
}: {
  c: Conversation;
  active: boolean;
  me?: string;
  online: boolean;
  onOpen: () => void;
}) {
  const unread = c.unreadCount > 0;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        data-thread={keyOf(c)}
        className={cn(
          'flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors',
          active ? 'bg-solid text-on-solid' : 'hover:bg-surface',
        )}
      >
        <PresenceAvatar name={nameOf(c)} src={c.counterpartAvatarUrl} online={online} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn('truncate', unread ? 'font-extrabold' : 'font-semibold')}>{nameOf(c)}</span>
            <span className={cn('shrink-0 text-xs', active ? 'text-on-solid/70' : 'text-ink-3')}>
              {listTime(c.lastMessageAt)}
            </span>
          </span>
          <span className={cn('block truncate text-xs', active ? 'text-on-solid/70' : 'text-ink-3')}>
            {c.projectTitle}
          </span>
          <span className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'truncate text-sm',
                active ? 'text-on-solid/85' : unread ? 'font-semibold text-ink' : 'text-ink-2',
              )}
            >
              {c.lastMessage ? `${c.lastMessageSender === me ? t.you : ''}${c.lastMessage}` : t.noMessages}
            </span>
            {unread && (
              <span
                aria-label={t.unread(c.unreadCount)}
                className="flex min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-bold text-white"
              >
                {c.unreadCount}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

function Ticks({ read, pending }: { read: boolean; pending?: boolean }) {
  if (pending) return <ClockIcon aria-label={t.sending} className="size-3.5 text-on-solid/60" />;
  const Icon = read ? CheckCheckIcon : CheckIcon;
  return <Icon aria-label={read ? t.read : t.sent} className={cn('size-3.5', read ? 'text-on-solid-accent' : 'text-on-solid/60')} />;
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 animate-bounce rounded-full bg-ink-3 motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

function mergeMessage(list: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (list.some((m) => m.id === incoming.id)) return list.map((m) => (m.id === incoming.id ? incoming : m));
  return [...list, incoming];
}

const byAge = (a: ChatMessage, b: ChatMessage) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id - b.id;

/**
 * Folds a fetched page into the thread, keeping older pages and bubbles still being sent. A newest page that no
 * longer overlaps what is shown means more arrived than fits in it: the older messages are dropped, so the thread
 * never has a hole and "load older" brings them back in order.
 */
function mergePage(list: ChatMessage[], page: ChatMessage[], total: number, newest: boolean, me?: string) {
  const sent = list.filter((m) => !m.pending);
  const known = new Map(sent.map((m) => [m.id, m]));
  const hole = newest && total > page.length && page.length > 0 && !page.some((m) => known.has(m.id));
  const merged = new Map(
    (hole ? sent.filter((m) => byAge(m, page[0]) > 0) : sent).map((m) => [m.id, m] as const),
  );
  for (const m of page) merged.set(m.id, { ...m, readAt: m.readAt ?? known.get(m.id)?.readAt ?? null });
  // A fetched copy of an own message replaces its optimistic bubble, like the socket echo does.
  const echoed = new Set(page.filter((m) => m.sender === me && !known.has(m.id)).map((m) => m.content));
  return [...[...merged.values()].sort(byAge), ...list.filter((m) => m.pending && !echoed.has(m.content))];
}

function Thread({
  conversation,
  me,
  online,
  status,
  reloadKey,
  subscribe,
  sendFrame,
  onChanged,
  onBack,
}: {
  conversation: Conversation;
  me?: string;
  online: boolean;
  status: SocketStatus;
  reloadKey: number;
  subscribe: (fn: (e: ChatEvent) => void) => () => void;
  sendFrame: (frame: Record<string, unknown>) => boolean;
  onChanged: () => void;
  onBack: () => void;
}) {
  const { projectId, freelancerUsername: freelancer } = conversation;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const latest = useRef(messages);
  latest.current = messages;
  const [counterpartTyping, setCounterpartTyping] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const typingSentAt = useRef(0);
  const typingIdle = useRef<number | undefined>(undefined);
  const typingExpire = useRef<number | undefined>(undefined);
  const tempId = useRef(-1);
  const [total, setTotal] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  // State of the first page only: later failures keep what is on screen.
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [failure, setFailure] = useState<Error>();

  const fetchPage = useCallback(
    async (page: number) => {
      try {
        const result = await getMessages(projectId, freelancer, page);
        setTotal(result.total);
        setMessages((list) => mergePage(list, result.messages, result.total, page === 0, me));
        setPhase('ready');
        return true;
      } catch (err) {
        // The next event, reconnect or click retries.
        setFailure(err as Error);
        setPhase((p) => (p === 'ready' ? p : 'error'));
        return false;
      }
    },
    [projectId, freelancer, me],
  );
  const load = useCallback(() => fetchPage(0), [fetchPage]);
  const retry = () => {
    setPhase('loading');
    void load();
  };

  const loaded = messages.filter((m) => !m.pending).length;
  const loadOlder = async () => {
    setLoadingOlder(true);
    setOlderFailed(false);
    // The page that starts at or before the oldest message shown; the overlap is merged away.
    setOlderFailed(!(await fetchPage(Math.floor(loaded / MESSAGE_PAGE_SIZE))));
    setLoadingOlder(false);
  };

  // Initial load, and again after a reconnect or when the socket is down (polling fallback).
  useEffect(() => {
    void load();
  }, [load, reloadKey]);
  useEffect(() => {
    if (status === 'open') return;
    const id = window.setInterval(() => void load(), FALLBACK_POLL_MS);
    return () => window.clearInterval(id);
  }, [status, load]);

  useEffect(() => {
    setCounterpartTyping(false);
    return subscribe((e) => {
      if (e.type === 'presence' || e.projectId !== projectId || e.freelancer !== freelancer) return;
      if (e.type === 'message') {
        setMessages((list) => {
          const real = mergeMessage(list, e.message);
          // The sender's own echo replaces its optimistic copy.
          return e.message.sender === me ? real.filter((m) => !(m.pending && m.content === e.message.content)) : real;
        });
        if (e.message.sender !== me) setCounterpartTyping(false);
      } else if (e.type === 'read') {
        setMessages((list) => list.map((m) => (m.sender === me && !m.readAt ? { ...m, readAt: e.readAt } : m)));
      } else if (e.type === 'typing' && e.username !== me) {
        window.clearTimeout(typingExpire.current);
        setCounterpartTyping(e.typing);
        if (e.typing) typingExpire.current = window.setTimeout(() => setCounterpartTyping(false), TYPING_EXPIRE_MS);
      }
    });
  }, [projectId, freelancer, me, subscribe]);

  // Tell the server what has been seen: whenever unread incoming messages are on screen and the tab is visible.
  const isUnreadIncoming = useCallback((m: ChatMessage) => m.sender !== me && !m.readAt && !m.pending, [me]);
  const hasUnreadIncoming = messages.some(isUnreadIncoming);
  useEffect(() => {
    const markRead = () => {
      if (!hasUnreadIncoming || document.visibilityState !== 'visible') return;
      // The server reports the receipt to the author only, so the reader records it here. Otherwise the thread
      // would stay "unread" and later messages would never be reported.
      const seen = new Set(latest.current.filter(isUnreadIncoming).map((m) => m.id));
      const markSeen = () => {
        const readAt = new Date().toISOString();
        setMessages((list) => list.map((m) => (seen.has(m.id) ? { ...m, readAt } : m)));
      };
      if (sendFrame({ type: 'read', projectId, freelancer })) return markSeen();
      markChatRead(projectId, freelancer).then(
        () => {
          markSeen();
          onChanged();
        },
        () => undefined,
      );
    };
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [hasUnreadIncoming, isUnreadIncoming, projectId, freelancer, sendFrame, onChanged, status]);

  // Screen readers hear what the counterpart sends from now on: not the history, older pages or own messages.
  const [arrived, setArrived] = useState<ChatMessage[]>([]);
  const heardUpTo = useRef<ChatMessage | null | undefined>(undefined);
  useEffect(() => {
    if (phase !== 'ready') return;
    const floor = heardUpTo.current;
    if (floor === undefined) {
      heardUpTo.current = messages.filter((m) => !m.pending).pop() ?? null;
      return;
    }
    const fresh = messages.filter((m) => !m.pending && m.sender !== me && (!floor || byAge(m, floor) > 0));
    if (!fresh.length) return;
    heardUpTo.current = fresh[fresh.length - 1];
    setArrived(fresh);
  }, [messages, phase, me]);

  const heading = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!isNarrow()) return;
    heading.current?.focus({ preventScroll: true });
    // On a phone the open thread takes the screen, so its message box is never below the fold.
    root.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  // Follow the newest message; prepending older ones must not move the view.
  const newestId = messages[messages.length - 1]?.id;
  // Only the thread scrolls: scrollIntoView would drag the window along and hide the message box.
  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [newestId, counterpartTyping]);

  const stopTyping = useCallback(() => {
    window.clearTimeout(typingIdle.current);
    if (typingSentAt.current) sendFrame({ type: 'typing', projectId, freelancer, typing: false });
    typingSentAt.current = 0;
  }, [projectId, freelancer, sendFrame]);

  useEffect(() => () => stopTyping(), [stopTyping]);

  const composer = useRef<HTMLTextAreaElement>(null);
  // The composer grows with its lines, up to its maximum height.
  useLayoutEffect(() => {
    const field = composer.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [text]);

  const onType = (value: string) => {
    setText(value);
    if (!value) return stopTyping();
    const now = Date.now();
    if (now - typingSentAt.current > TYPING_THROTTLE_MS) {
      typingSentAt.current = now;
      sendFrame({ type: 'typing', projectId, freelancer, typing: true });
    }
    window.clearTimeout(typingIdle.current);
    typingIdle.current = window.setTimeout(stopTyping, TYPING_IDLE_MS);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = text.trim();
    if (!content) return;
    const id = tempId.current--;
    setMessages((list) => [
      ...list,
      {
        id,
        content,
        sender: me ?? '',
        timestamp: new Date().toISOString(),
        readAt: null,
        pending: true,
      },
    ]);
    setText('');
    setError(null);
    stopTyping();
    try {
      const saved = await sendMessage(projectId, freelancer, content);
      setMessages((list) =>
        mergeMessage(
          list.filter((m) => m.id !== id),
          saved,
        ),
      );
    } catch (err) {
      setMessages((list) => list.filter((m) => m.id !== id));
      setText(content);
      setError((err as Error).message);
      // The conversation may have closed while it was open: reload it to say why.
      onChanged();
    }
  };

  const closed = !conversation.canSend;
  const lastOwnId = [...messages].reverse().find((m) => m.sender === me && !m.pending)?.id;

  return (
    <section ref={root} className="flex h-full min-h-0 scroll-mt-4 flex-col" aria-label={nameOf(conversation)}>
      <header className="flex items-center gap-3 border-b border-ink/10 p-4">
        <button
          type="button"
          onClick={onBack}
          className="rounded-full p-2 hover:bg-surface lg:hidden"
          aria-label={t.back}
        >
          <ArrowLeftIcon className="size-5" />
        </button>
        <PresenceAvatar name={nameOf(conversation)} src={conversation.counterpartAvatarUrl} online={online} />
        <div className="min-w-0">
          <h2
            ref={heading}
            tabIndex={-1}
            className="truncate font-display text-lg font-extrabold leading-tight outline-none"
          >
            {nameOf(conversation)}
          </h2>
          <p className="truncate text-sm text-ink-3">
            {counterpartTyping ? t.typingShort : online ? t.online : conversation.projectTitle}
          </p>
        </div>
      </header>

      {/* Focusable, so the history can be scrolled with the arrow keys. The ring sits inside the clipped pane. */}
      <div
        ref={scroller}
        role="group"
        aria-label={t.title}
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto focus-visible:!-outline-offset-2"
      >
        <ul className="m-0 flex flex-1 shrink-0 list-none flex-col gap-1 p-4">
          {phase === 'loading' && messages.length === 0 && (
            <li className="m-auto w-full">
              <LoadingStatus className="grid gap-3">
                <Skeleton className="h-10 w-1/2 rounded-3xl" />
                <Skeleton className="ml-auto h-10 w-2/3 rounded-3xl" />
              </LoadingStatus>
            </li>
          )}
          {phase === 'error' && (
            <li className="m-auto">
              <StateBlock kind="error" error={failure} onRetry={retry} />
            </li>
          )}
          {phase === 'ready' && messages.length === 0 && <li className="m-auto text-ink-2">{t.noMessages}</li>}
          {olderFailed && (
            <li className="flex justify-center">
              <p role="alert" className="text-sm font-medium text-danger">
                {t.olderFailed}
              </p>
            </li>
          )}
          {total > loaded && (
            <li className="mb-2 flex justify-center">
              <button
                type="button"
                onClick={loadOlder}
                disabled={loadingOlder}
                className="rounded-full bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-ink/10 disabled:opacity-40"
              >
                {t.loadOlder}
              </button>
            </li>
          )}
          {messages.map((m, i) => {
            const mine = m.sender === me;
            const newDay =
              i === 0 || day(new Date(m.timestamp)) !== day(new Date(messages[i - 1].timestamp));
            const groupStart = i === 0 || messages[i - 1].sender !== m.sender || newDay;
            return (
              <li
                key={m.id}
                className={cn('flex flex-col', mine ? 'items-end' : 'items-start', groupStart && i > 0 && 'mt-3')}
              >
                {newDay && (
                  <p className="mx-auto mb-3 mt-1 rounded-full bg-surface px-3 py-1 text-xs text-ink-3">
                    {dayLabel(m.timestamp)}
                  </p>
                )}
                <div
                  className={cn(
                    'max-w-[85%] whitespace-pre-wrap break-words rounded-3xl px-4 py-2 sm:max-w-[70%]',
                    mine ? 'rounded-br-lg bg-solid text-on-solid' : 'rounded-bl-lg bg-surface text-ink',
                  )}
                >
                  {m.content}
                  <span
                    className={cn(
                      'ml-3 inline-flex translate-y-0.5 items-center gap-1 text-[11px]',
                      mine ? 'text-on-solid/60' : 'text-ink-3',
                    )}
                  >
                    {time(m.timestamp)}
                    {mine && <Ticks read={!!m.readAt} pending={m.pending} />}
                  </span>
                </div>
                {mine && m.id === lastOwnId && m.readAt && (
                  <p className="mt-0.5 pr-2 text-xs text-ink-3">
                    {t.read} · {time(m.readAt)}
                  </p>
                )}
              </li>
            );
          })}
          {counterpartTyping && (
            <li className="mt-2 flex items-center gap-2 text-sm text-ink-3" role="status">
              <span className="rounded-3xl rounded-bl-lg bg-surface px-4 py-3">
                <TypingDots />
              </span>
              <span>{t.typing(nameOf(conversation))}</span>
            </li>
          )}
        </ul>
      </div>
      <div aria-live="polite" className="sr-only">
        {arrived.map((m) => (
          <p key={m.id}>
            {m.sender === conversation.counterpartUsername ? nameOf(conversation) : m.sender}: {m.content}
          </p>
        ))}
      </div>

      {closed && (
        <p role="status" className="border-t border-ink/10 px-4 pt-3 text-sm text-ink-2">
          {blockReason(conversation)}
        </p>
      )}
      {error && !closed && (
        <p role="alert" className="px-4 pb-1 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <form onSubmit={send} className={cn('flex items-end gap-2 p-3', !closed && 'border-t border-ink/10')}>
        <textarea
          ref={composer}
          rows={1}
          aria-label={t.inputLabel}
          className="max-h-32 min-h-12 min-w-0 flex-1 resize-none rounded-3xl bg-surface px-5 py-3 leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ink"
          value={text}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends and Shift+Enter breaks the line; an input method uses Enter to finish a word.
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
          enterKeyHint="send"
          placeholder={t.placeholder}
          maxLength={2000}
          autoComplete="off"
          disabled={closed}
        />
        <button
          type="submit"
          disabled={closed || !text.trim()}
          aria-label={t.send}
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-opacity disabled:opacity-40"
        >
          <SendIcon className="size-5" />
        </button>
      </form>
    </section>
  );
}

/** The selected conversation when the list does not carry it: not started yet, or named only by its project. */
function useSingleConversation(projectId: number | null, freelancer: string | null, needed: boolean) {
  const ask = projectId && needed ? `${projectId}/${freelancer ?? ''}` : null;
  const [result, setResult] = useState<{ ask: string; conversation?: Conversation; error?: Error }>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!ask || !projectId) return;
    let stale = false;
    getConversation(projectId, freelancer ?? undefined).then(
      (conversation) => !stale && setResult({ ask, conversation }),
      // A failed reload keeps the conversation already on screen.
      (error: Error) => !stale && setResult((r) => (r?.ask === ask && r.conversation ? r : { ask, error })),
    );
    return () => {
      stale = true;
    };
  }, [ask, projectId, freelancer, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const retry = () => {
    setResult(undefined);
    reload();
  };
  const current = result && result.ask === ask ? result : undefined;
  return { conversation: current?.conversation, error: current?.error, pending: !!ask && !current, reload, retry };
}

/** Two-pane messenger over one WebSocket. `?project=<id>&freelancer=<username>` selects a conversation. */
export function Messenger() {
  const session = getSession();
  const me = session?.username;
  const [params, setParams] = useSearchParams();
  const state = useAsync(getConversations, []);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const listeners = useRef(new Set<(e: ChatEvent) => void>());
  const selected = Number(params.get('project')) || null;
  // A freelancer's conversation is their own; for a client the server picks the assignee.
  const wanted = params.get('freelancer') ?? (session?.role === 'FREELANCER' ? (me ?? null) : null);
  const isWanted = (c: Conversation) => c.projectId === selected && c.freelancerUsername === wanted;
  const listed = convs.find(isWanted);
  // The fetched list is checked too: it arrives one render before it is copied into `convs`.
  const single = useSingleConversation(selected, wanted, !!state.data && !listed && !state.data.some(isWanted));
  const fetched = single.conversation;
  const current = listed ?? (fetched && (convs.find((c) => keyOf(c) === keyOf(fetched)) ?? fetched)) ?? null;
  const items = current && !convs.some((c) => keyOf(c) === keyOf(current)) ? [current, ...convs] : convs;

  const refreshList = state.refresh;
  const reloadSingle = single.reload;
  const refresh = useCallback(() => {
    refreshList();
    reloadSingle();
  }, [refreshList, reloadSingle]);

  const list = useRef<HTMLElement>(null);
  const openKey = useRef<string | undefined>(undefined);
  if (current) openKey.current = keyOf(current);

  // Leaving a thread on a narrow screen returns to the conversation it was opened from.
  useEffect(() => {
    if (selected || !openKey.current || !isNarrow()) return;
    const rows = list.current?.querySelectorAll<HTMLElement>('[data-thread]') ?? [];
    [...rows].find((row) => row.dataset.thread === openKey.current)?.focus();
    openKey.current = undefined;
  }, [selected]);

  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);
  useEffect(() => {
    if (state.data) setConvs(state.data);
  }, [state.data]);
  useEffect(() => {
    if (convs.length) publishUnread(convs);
  }, [convs]);

  const onEvent = useCallback(
    (e: ChatEvent) => {
      if (e.type === 'message') {
        setConvs((list) => {
          if (!list.some((c) => matches(c, e))) {
            refreshList();
            return list;
          }
          const updated = list.map((c) =>
            matches(c, e)
              ? {
                  ...c,
                  lastMessage: e.message.content,
                  lastMessageAt: e.message.timestamp,
                  lastMessageSender: e.message.sender,
                }
              : c,
          );
          // Newest conversation first, like every messenger.
          return [...updated].sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
        });
      } else if (e.type === 'unread') {
        setConvs((list) => list.map((c) => (matches(c, e) ? { ...c, unreadCount: e.count } : c)));
      }
      listeners.current.forEach((fn) => fn(e));
    },
    [refreshList],
  );
  const onReconnect = useCallback(() => {
    refresh();
    setReloadKey((k) => k + 1);
  }, [refresh]);
  const { status, online, send } = useChatSocket(onEvent, onReconnect);
  const subscribe = useCallback((fn: (e: ChatEvent) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  // No socket (proxy without upgrade, offline): keep the list fresh by polling instead.
  useEffect(() => {
    if (status === 'open') return;
    const id = window.setInterval(refresh, FALLBACK_POLL_MS);
    return () => window.clearInterval(id);
  }, [status, refresh]);

  // The selected conversation takes the screen on a phone, also while it loads or when it cannot open.
  const open = !!current || single.pending || !!single.error;

  return (
    <>
      <AppHead title={t.title} lead={t.lead} />
      {status === 'closed' && (
        <p role="status" className="mb-3 rounded-full bg-surface px-4 py-2 text-sm text-ink-2">
          {t.reconnecting}
        </p>
      )}
      <ListState
        {...state}
        data={state.data ? (items.length === 0 && open ? [null] : items) : null}
        empty={t.empty}
      >
        {() => (
          <div
            className={cn(
              'grid h-[calc(100dvh-20rem)] min-h-[28rem] grid-cols-1 overflow-hidden rounded-[22px] bg-surface shadow-hairline lg:h-[calc(100dvh-23rem)] lg:min-h-[20rem] lg:grid-cols-[22rem_minmax(0,1fr)]',
              // Room is left below for the floating assistant button.
              open && 'max-lg:h-[calc(100dvh-6rem)] max-lg:min-h-[16rem]',
            )}
          >
            <nav
              ref={list}
              aria-label={t.listLabel}
              className={cn('min-h-0 overflow-y-auto border-ink/10 p-2 lg:border-r', open && 'hidden lg:block')}
            >
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {items.map((c) => (
                  <ConversationRow
                    key={keyOf(c)}
                    c={c}
                    me={me}
                    online={online.has(c.counterpartUsername)}
                    active={!!current && keyOf(c) === keyOf(current)}
                    onOpen={() => setParams({ project: String(c.projectId), freelancer: c.freelancerUsername })}
                  />
                ))}
              </ul>
            </nav>
            <div className={cn('min-h-0', !current && 'lg:flex lg:items-center lg:justify-center', !open && 'hidden')}>
              {current ? (
                <Thread
                  key={keyOf(current)}
                  conversation={current}
                  me={me}
                  online={online.has(current.counterpartUsername)}
                  status={status}
                  reloadKey={reloadKey}
                  subscribe={subscribe}
                  sendFrame={send}
                  onChanged={refresh}
                  onBack={() => setParams({})}
                />
              ) : single.error ? (
                <div className="flex flex-col items-center gap-3 p-4">
                  <button
                    type="button"
                    onClick={() => setParams({})}
                    className="rounded-full p-2 hover:bg-surface lg:hidden"
                    aria-label={t.back}
                  >
                    <ArrowLeftIcon className="size-5" />
                  </button>
                  <StateBlock kind="error" error={single.error} onRetry={single.retry} />
                </div>
              ) : single.pending ? (
                <LoadingStatus className="grid w-full gap-3 p-4">
                  <Skeleton className="h-10 w-1/2 rounded-3xl" />
                  <Skeleton className="ml-auto h-10 w-2/3 rounded-3xl" />
                </LoadingStatus>
              ) : (
                <p className="text-ink-3">{t.pick}</p>
              )}
            </div>
          </div>
        )}
      </ListState>
    </>
  );
}
