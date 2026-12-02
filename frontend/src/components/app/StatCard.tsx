import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: string | number;
  note?: string;
  tone?: 'light' | 'night' | 'lime';
  /** When set, the whole card is a link to the related list. */
  to?: string;
  className?: string;
}

export function StatCard({ label, value, note, tone = 'light', to, className: extra }: StatCardProps) {
  const className = cn(
    'flex flex-col gap-2 rounded-[22px] p-6',
    tone === 'light' && 'bg-surface shadow-hairline',
    tone === 'night' && 'bg-night text-white',
    tone === 'lime' && 'bg-lime text-on-lime',
    extra,
    to && 'transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2',
  );
  const body = (
    <>
      <span
        className={cn(
          'text-sm font-medium',
          tone === 'night' ? 'text-white/70' : tone === 'lime' ? 'text-on-lime-2' : 'text-ink-2',
        )}
      >
        {label}
      </span>
      <span className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em]">{value}</span>
      {note && (
        <span
          className={cn(
            'text-sm',
            tone === 'night' ? 'text-white/60' : tone === 'lime' ? 'text-on-lime-3' : 'text-ink-3',
          )}
        >
          {note}
        </span>
      )}
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
