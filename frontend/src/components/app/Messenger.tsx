import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftIcon } from 'lucide-react';
import el from '@/i18n/el';
import { getConversation, getConversations } from '@/api/app';
import type { Conversation } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { publishUnread } from '@/hooks/useUnreadMessages';
import { useChatSocket, type ChatEvent } from '@/hooks/useChatSocket';
import { getSession } from '@/lib/session';
import { cn } from '@/lib/utils';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { ConversationRow } from '@/components/app/messenger/ConversationRow';
import { Thread } from '@/components/app/messenger/Thread';
import { FALLBACK_POLL_MS, isNarrow, keyOf, matches, type Unsent } from '@/components/app/messenger/format';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.app.messenger;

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
  // Held here by conversation: a thread is left while its message is still on its way.
  const [unsent, setUnsent] = useState<Record<string, Unsent>>({});
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const keepUnsent = (key: string, message: Unsent) =>
    setUnsent((all) => {
      const earlier = all[key];
      if (!earlier) return { ...all, [key]: message };
      const content = [message.content, earlier.content].filter(Boolean).join('\n');
      return { ...all, [key]: { ...message, content, file: earlier.file ?? message.file } };
    });
  const dropUnsent = (key: string) =>
    setUnsent((all) => {
      const rest = { ...all };
      delete rest[key];
      return rest;
    });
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
                  lastAttachmentName: e.message.attachment?.name ?? null,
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
      {Object.entries(unsent)
        .filter(([key]) => !current || key !== keyOf(current))
        .map(([key, message]) => (
          <p
            key={key}
            role="alert"
            className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[22px] bg-surface px-4 py-2 text-sm text-ink-2"
          >
            {t.unsent(message.name, message.projectTitle)}
            <button
              type="button"
              className="min-h-6 font-semibold underline"
              onClick={() => setParams({ project: String(message.projectId), freelancer: message.freelancer })}
            >
              {t.openChat}
            </button>
          </p>
        ))}
      <ListState {...state} data={state.data ? (items.length === 0 && open ? [null] : items) : null} empty={t.empty}>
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
                  unsent={unsent[keyOf(current)]}
                  onUnsent={(message) => keepUnsent(keyOf(current), message)}
                  onRestored={() => dropUnsent(keyOf(current))}
                  uploading={!!uploading[keyOf(current)]}
                  onUploading={(busy) => setUploading((all) => ({ ...all, [keyOf(current)]: busy }))}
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
