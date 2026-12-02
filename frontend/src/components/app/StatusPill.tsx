import el from '@/i18n/el';
import { cn } from '@/lib/utils';

const tone: Record<string, string> = {
  PENDING: 'bg-ink/10 text-ink-2',
  WAITING: 'bg-ink/10 text-ink-2',
  APPROVED: 'bg-lime text-on-lime',
  IN_PROGRESS: 'bg-brand text-white',
  COMPLETED: 'bg-solid text-on-solid',
  DENIED: 'bg-danger-strong-bg text-danger-strong',
  REJECTED: 'bg-danger-strong-bg text-danger-strong',
  EXPIRED: 'bg-surface text-ink-3',
  SENT: 'bg-lime text-on-lime',
  FAILED: 'bg-danger-strong-bg text-danger-strong',
};

export function StatusPill({ status }: { status: string }) {
  const label = (el.app.status as Record<string, string>)[status] ?? status;
  return (
    <span className={cn('inline-flex rounded-full px-3 py-1 text-xs font-semibold', tone[status] ?? tone.PENDING)}>
      {label}
    </span>
  );
}
