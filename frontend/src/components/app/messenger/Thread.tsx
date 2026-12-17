import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftIcon, CheckCheckIcon, CheckIcon, ClockIcon, PaperclipIcon, SendIcon } from 'lucide-react';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { MESSAGE_PAGE_SIZE, getMessages, markChatRead, sendAttachment, sendMessage } from '@/api/app';
import type { ChatMessage, Conversation } from '@/api/appTypes';
import type { ChatEvent, SocketStatus } from '@/hooks/useChatSocket';
import { cn } from '@/lib/utils';
import { chatAttachmentUrl } from '@/lib/chat';
import { CV_ACCEPT, cvProblem } from '@/lib/media';
import { Attachment, AttachmentChip } from '@/components/app/Attachment';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { ThreadMenu } from '@/components/app/messenger/ThreadMenu';
import { PresenceAvatar } from '@/components/app/messenger/PresenceAvatar';
import { FALLBACK_POLL_MS, day, dayLabel, isNarrow, nameOf, time } from '@/components/app/messenger/format';
import type { Unsent } from '@/lib/outbox';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.app.messenger;
const TYPING_THROTTLE_MS = 2500;
const TYPING_IDLE_MS = 3000;
const TYPING_EXPIRE_MS = 6000;
/** How long a confirmation such as "the report was sent" stays under the header. */
const NOTICE_MS = 8000;

function blockReason(c: Conversation): string {
  if (c.sendBlock === 'APPLICATION_REJECTED') return t.rejected;
  if (c.sendBlock === 'AWAITING_CLIENT') return t.awaitingClient;
  if (c.projectStatus === 'COMPLETED') return t.closed;
  if (c.projectStatus === 'EXPIRED') return t.expired;
  return t.unavailable;
}

function Ticks({ read, pending }: { read: boolean; pending?: boolean }) {
  if (pending) return <ClockIcon aria-label={t.sending} className="size-3.5 text-on-solid/60" />;
  const Icon = read ? CheckCheckIcon : CheckIcon;
  return (
    <Icon
      aria-label={read ? t.read : t.sent}
      className={cn('size-3.5', read ? 'text-on-solid-accent' : 'text-on-solid/60')}
    />
  );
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

/** What ties a bubble still being sent to its saved copy. The server may clean a file name, never its size. */
const echoKey = (m: ChatMessage) => `${m.content}\n${m.attachment?.size ?? ''}`;

/**
 * Folds a fetched page into the thread, keeping older pages and bubbles still being sent. A newest page that no
 * longer overlaps what is shown means more arrived than fits in it: the older messages are dropped, so the thread
 * never has a hole and "load older" brings them back in order.
 */
function mergePage(list: ChatMessage[], page: ChatMessage[], total: number, newest: boolean, me?: string) {
  const sent = list.filter((m) => !m.pending);
  const known = new Map(sent.map((m) => [m.id, m]));
  const hole = newest && total > page.length && page.length > 0 && !page.some((m) => known.has(m.id));
  const merged = new Map((hole ? sent.filter((m) => byAge(m, page[0]) > 0) : sent).map((m) => [m.id, m] as const));
  for (const m of page) merged.set(m.id, { ...m, readAt: m.readAt ?? known.get(m.id)?.readAt ?? null });
  // A fetched copy of an own message replaces its optimistic bubble, like the socket echo does.
  const echoed = new Set(page.filter((m) => m.sender === me && !known.has(m.id)).map(echoKey));
  return [...[...merged.values()].sort(byAge), ...list.filter((m) => m.pending && !echoed.has(echoKey(m)))];
}

export function Thread({
  conversation,
  me,
  online,
  status,
  reloadKey,
  subscribe,
  sendFrame,
  onChanged,
  onBack,
  unsent,
  onUnsent,
  onRestored,
  uploading,
  onSending,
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
  /** A message of this conversation that did not go out and is not back in the composer yet. */
  unsent?: Unsent;
  onUnsent: (message: Unsent) => void;
  onRestored: () => void;
  /** Whether a file is on its way; it outlives the thread, which is left and opened again. */
  uploading: boolean;
  /** Says that a message is on its way; the result is called when the server has answered. */
  onSending: (withFile: boolean) => () => void;
}) {
  const { projectId, freelancerUsername: freelancer } = conversation;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const latest = useRef(messages);
  latest.current = messages;
  const [counterpartTyping, setCounterpartTyping] = useState(false);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [notice]);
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
        setFailure(err instanceof Error ? err : undefined);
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
          return e.message.sender === me ? real.filter((m) => !(m.pending && echoKey(m) === echoKey(e.message))) : real;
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
  const atBottom = useRef(true);
  const toBottom = useCallback(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
    atBottom.current = true;
  }, []);
  useEffect(toBottom, [newestId, counterpartTyping, toBottom]);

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

  // A message that did not go out comes back here, whether or not the reader was still in this conversation when it
  // failed. Whatever was typed or picked meanwhile stays; the failed text goes back above it.
  const restored = useRef<Unsent | null>(null);
  useEffect(() => {
    if (!unsent || restored.current === unsent) return;
    restored.current = unsent;
    setText((typed) => [unsent.content, typed].filter(Boolean).join('\n'));
    setFile((picked) => picked ?? unsent.file);
    setError(unsent.error);
    onRestored();
  }, [unsent, onRestored]);

  const pick = (picked: File | undefined) => {
    if (!picked) return;
    const problem = cvProblem(picked);
    setError(problem === 'type' ? t.fileType : problem === 'size' ? t.fileSize : null);
    if (!problem) setFile(picked);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = text.trim();
    const attached = file;
    if (!content && !attached) return;
    const id = tempId.current--;
    setMessages((list) => [
      ...list,
      {
        id,
        content,
        sender: me ?? '',
        timestamp: new Date().toISOString(),
        readAt: null,
        attachment: attached && { name: attached.name, type: attached.type, size: attached.size },
        pending: true,
      },
    ]);
    setText('');
    setFile(null);
    setError(null);
    stopTyping();
    // one file at a time: a second one picked meanwhile would take the caption of the first if that one failed
    const answered = onSending(!!attached);
    try {
      const saved = attached
        ? await sendAttachment(projectId, freelancer, attached, content)
        : await sendMessage(projectId, freelancer, content);
      setMessages((list) =>
        mergeMessage(
          list.filter((m) => m.id !== id),
          saved,
        ),
      );
    } catch (err) {
      setMessages((list) => list.filter((m) => m.id !== id));
      onUnsent({
        owner: me ?? '',
        content,
        file: attached,
        error: thrownMessage(err),
        projectId,
        freelancer,
        name: conversation.counterpartName ?? conversation.counterpartUsername,
        projectTitle: conversation.projectTitle,
      });
      // The conversation may have closed while it was open: reload it to say why.
      onChanged();
    } finally {
      answered();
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
        <ThreadMenu conversation={conversation} onReported={setNotice} />
      </header>
      {notice && (
        <p role="status" className="border-b border-ink/10 px-4 py-2 text-sm font-semibold">
          {notice}
        </p>
      )}

      {/* Focusable, so the history can be scrolled with the arrow keys. The ring sits inside the clipped pane. */}
      <div
        ref={scroller}
        role="group"
        aria-label={t.title}
        tabIndex={0}
        onScroll={(e) => {
          const box = e.currentTarget;
          atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
        }}
        // An image grows the thread when it arrives; whoever was at the newest message stays there.
        onLoadCapture={() => atBottom.current && toBottom()}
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
            const newDay = i === 0 || day(new Date(m.timestamp)) !== day(new Date(messages[i - 1].timestamp));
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
                    'max-w-[85%] whitespace-pre-wrap break-words rounded-3xl sm:max-w-[70%]',
                    m.attachment ? 'w-[21.25rem] p-1.5' : 'px-4 py-2',
                    mine ? 'rounded-br-lg bg-solid text-on-solid' : 'rounded-bl-lg bg-surface text-ink',
                  )}
                >
                  {m.attachment && (
                    <Attachment
                      file={m.attachment}
                      url={m.pending ? undefined : chatAttachmentUrl(projectId, freelancer, m.id)}
                      mine={mine}
                    />
                  )}
                  {m.attachment && m.content ? <p className="px-2.5 pt-0.5">{m.content}</p> : m.content}
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 text-[11px]',
                      m.attachment ? 'flex justify-end px-2.5' : 'ml-3 translate-y-0.5',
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
            {m.sender === conversation.counterpartUsername ? nameOf(conversation) : m.sender}:{' '}
            {m.content || m.attachment?.name}
          </p>
        ))}
      </div>

      {closed && (
        <p role="status" className="border-t border-ink/10 px-4 pt-3 text-sm text-ink-2">
          {blockReason(conversation)}
        </p>
      )}
      <div className={cn('flex flex-col', !closed && 'border-t border-ink/10')}>
        {error && !closed && (
          <p role="alert" className="px-5 pt-2 text-sm font-medium text-danger">
            {error}
          </p>
        )}
        {file && (
          <div className="flex flex-col px-3 pt-3">
            <AttachmentChip file={file} onRemove={() => setFile(null)} />
          </div>
        )}
        <form onSubmit={send} className="flex items-end gap-2 p-3">
          <input
            ref={filePicker}
            type="file"
            data-testid="chat-file"
            accept={CV_ACCEPT}
            className="hidden"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => filePicker.current?.click()}
            disabled={closed || uploading}
            aria-label={t.attach}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface transition-opacity hover:bg-ink/10 disabled:opacity-40"
          >
            <PaperclipIcon className="size-5" />
          </button>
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
            disabled={closed || (!text.trim() && !file)}
            aria-label={t.send}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-opacity disabled:opacity-40"
          >
            <SendIcon className="size-5" />
          </button>
        </form>
      </div>
    </section>
  );
}
