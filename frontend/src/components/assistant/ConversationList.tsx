import { Trash2 } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import type { ConversationSummary } from '@/api/assistantMemory';
import el from '@/i18n/el';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

/** "πριν από 2 ώρες"; anything under a minute reads as "now". */
export function relativeDate(iso: string, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat('el', { numeric: 'auto' });
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, 'second');
}

const iconBtn =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-full text-night-ink-2 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-[3px] focus-visible:ring-lime/60';
const textBtn =
  'rounded-full px-3 py-1 text-xs font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-lime/60';

/** Conversations of the signed-in user, newest first. Deleting takes two steps, inline. */
export function ConversationList({
  conversations,
  loading,
  activeId,
  onOpen,
  onDelete,
}: {
  conversations: ConversationSummary[];
  loading: boolean;
  activeId: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [asking, setAsking] = useState<string | null>(null);

  if (loading) {
    return (
      <div role="status" aria-label={el.assistant.history.loading} className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-[14px] bg-night-2" />
        ))}
      </div>
    );
  }
  if (conversations.length === 0) {
    return <p className="my-auto text-center text-sm text-night-ink-2">{el.assistant.history.empty}</p>;
  }

  const sorted = [...conversations].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-row]'));
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  return (
    <ul className="space-y-2" onKeyDown={onKeyDown}>
      {sorted.map((c) => (
        <li key={c.id} className="flex items-center gap-1 rounded-[14px] bg-night-2 pr-2 ring-1 ring-transparent focus-within:ring-lime/40">
          <button
            type="button"
            data-row
            aria-current={c.id === activeId ? 'true' : undefined}
            onClick={() => onOpen(c.id)}
            className="min-w-0 flex-1 rounded-[14px] px-3.5 py-2.5 text-left outline-none"
          >
            <span className="block truncate text-sm font-semibold text-white">{c.title}</span>
            <span className="block text-xs text-night-ink-2">{relativeDate(c.updatedAt)}</span>
          </button>
          {asking === c.id ? (
            <span className="flex shrink-0 items-center gap-1" role="group" aria-label={el.assistant.history.removeAsk}>
              <span className="text-xs text-night-ink">{el.assistant.history.removeAsk}</span>
              <button
                type="button"
                onClick={() => {
                  setAsking(null);
                  void onDelete(c.id);
                }}
                className={`${textBtn} bg-brand text-white`}
              >
                {el.assistant.history.removeYes}
              </button>
              <button type="button" onClick={() => setAsking(null)} className={`${textBtn} text-night-ink`}>
                {el.assistant.history.removeNo}
              </button>
            </span>
          ) : (
            <button type="button" aria-label={el.assistant.history.remove(c.title)} onClick={() => setAsking(c.id)} className={iconBtn}>
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
