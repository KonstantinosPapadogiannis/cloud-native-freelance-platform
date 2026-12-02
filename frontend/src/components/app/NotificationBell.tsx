import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellIcon } from 'lucide-react';
import el from '@/i18n/el';
import { getNotifications, getUnreadCount, markAllNotificationsRead, markNotificationRead } from '@/api/app';
import type { Notification } from '@/api/appTypes';
import { formatDate } from '@/lib/format';
import { notificationTarget } from '@/lib/notificationRoute';
import { getSession } from '@/lib/session';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { StateBlock } from '@/components/public/StateBlock';

const POLL_MS = 30_000;

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  // null until the first successful load; a failed refresh keeps the last items.
  const [items, setItems] = useState<Notification[] | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const navigate = useNavigate();

  const refreshCount = useCallback(() => {
    getUnreadCount().then(setUnread, () => undefined);
  }, []);

  useEffect(() => {
    refreshCount();
    const id = window.setInterval(refreshCount, POLL_MS);
    return () => window.clearInterval(id);
  }, [refreshCount]);

  const loadItems = useCallback(() => {
    setFailure(null);
    getNotifications().then(setItems, setFailure);
  }, []);

  useEffect(() => {
    if (!open) return;
    loadItems();
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      bell.current?.focus();
    };
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open, loadItems]);

  const read = (n: Notification) => {
    const session = getSession();
    if (session) {
      setOpen(false);
      navigate(notificationTarget(n.type, session.role, n.params));
    }
    if (n.read) return;
    markNotificationRead(n.id).then(
      () => {
        setItems((list) => list && list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
        refreshCount();
      },
      () => undefined,
    );
  };

  const readAll = () => {
    markAllNotificationsRead().then(
      () => {
        setItems((list) => list && list.map((x) => ({ ...x, read: true })));
        setUnread(0);
      },
      () => undefined,
    );
  };

  const text = (n: Notification) => {
    const label = (el.app.notifications.types as Record<string, string>)[n.type] ?? n.type;
    const detail = n.params.projectTitle ?? n.params.username;
    return detail ? `${label}: ${detail}` : label;
  };

  return (
    // Tabbing out closes the popover, which would otherwise cover the control that now has focus.
    <div
      ref={box}
      className="relative"
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <Button
        ref={bell}
        variant="ghost"
        size="icon"
        aria-label={unread > 0 ? el.app.notifications.unread(unread) : el.app.notifications.open}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative"
      >
        <BellIcon />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 flex min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold leading-5 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </Button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="fixed inset-x-4 top-[4.5rem] z-40 max-h-[calc(100dvh-5.5rem)] overflow-x-hidden overflow-y-auto sm:left-auto sm:w-[400px] lg:absolute lg:inset-x-auto lg:right-0 lg:top-auto lg:mt-2 lg:max-h-none rounded-[22px] border border-ink/10 bg-surface shadow-float"
        >
          <div className="flex items-center justify-between gap-4 border-b border-ink/10 px-5 py-4">
            <h2 id={titleId} className="font-display text-lg font-extrabold leading-none">
              {el.app.notifications.title}
            </h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={readAll}
                className="whitespace-nowrap text-sm font-semibold text-ink-2 underline-offset-4 hover:text-ink hover:underline"
              >
                {el.app.notifications.markAll}
              </button>
            )}
          </div>
          {!items ? (
            failure ? (
              <StateBlock kind="error" error={failure} onRetry={loadItems} className="rounded-none" />
            ) : (
              <LoadingStatus className="grid gap-3 p-5">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </LoadingStatus>
            )
          ) : items.length === 0 ? (
            <p className="px-5 py-8 text-ink-2">{el.app.notifications.empty}</p>
          ) : (
            <ul className="m-0 max-h-[min(420px,60vh)] list-none divide-y divide-ink/10 overflow-y-auto p-0">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => read(n)}
                    className={cn(
                      'flex w-full items-start gap-3 px-5 py-3.5 text-left leading-snug hover:bg-surface',
                      !n.read && 'font-semibold',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="break-words">{text(n)}</span>
                      <span className="text-xs font-normal text-ink-3">{formatDate(n.timestamp)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
