import el from '@/i18n/el';
import type { Conversation } from '@/api/appTypes';
import { cn } from '@/lib/utils';
import { PresenceAvatar } from '@/components/app/messenger/PresenceAvatar';
import { keyOf, listTime, nameOf } from '@/components/app/messenger/format';

const t = el.app.messenger;

export function ConversationRow({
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
              {c.lastMessage || c.lastAttachmentName
                ? `${c.lastMessageSender === me ? t.you : ''}${c.lastMessage || c.lastAttachmentName}`
                : t.noMessages}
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
