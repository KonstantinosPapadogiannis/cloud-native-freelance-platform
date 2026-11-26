import el from '@/i18n/el';
import { cn } from '@/lib/utils';

const tone: Record<string, string> = {
  PENDING: 'bg-ink/10 text-ink-2',
  WAITING: 'bg-ink/10 text-ink-2',
  APPROVED: 'bg-lime text-ink',
  IN_PROGRESS: 'bg-brand text-white',
  COMPLETED: 'bg-ink text-white',
  DENIED: 'bg-red-100 text-red-800',
  REJECTED: 'bg-red-100 text-red-800',
  EXPIRED: 'bg-surface text-ink-3',
};

export function StatusPill({ status }: { status: string }) {
  const label = (el.app.status as Record<string, string>)[status] ?? status;
  return (
    <span className={cn('inline-flex rounded-full px-3 py-1 text-xs font-semibold', tone[status] ?? tone.PENDING)}>
      {label}
    </span>
  );
}
