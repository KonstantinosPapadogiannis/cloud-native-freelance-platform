import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import type { FreelancerCard as Freelancer } from '@/api/types';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar } from './Avatar';
import { Cover } from './Cover';

interface Props {
  freelancer: Freelancer;
  className?: string;
  style?: React.CSSProperties;
}

/** Portfolio-first card: the work comes first, then the person, then the rate. */
export function FreelancerCard({ freelancer: f, className, style }: Props) {
  const subtitle = [f.title, f.city].filter(Boolean).join(' · ');
  return (
    <Link
      to={`/freelancers/${encodeURIComponent(f.username)}`}
      aria-label={el.cards.openProfile(f.displayName)}
      style={style}
      className={cn(
        'block rounded-[22px] bg-surface p-3.5 shadow-float outline-none transition-[transform,box-shadow] duration-300 focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className,
      )}
    >
      <Cover
        src={f.coverImageUrl}
        alt=""
        fallbackText={f.displayName.slice(0, 1)}
        className="h-[200px] rounded-[14px]"
      />
      <div className="mt-3 flex items-center gap-2.5">
        <Avatar name={f.displayName} src={f.avatarUrl} />
        <div className="min-w-0 flex-1">
          <b className="block truncate font-semibold">{f.displayName}</b>
          {subtitle && <small className="block truncate text-ink-3">{subtitle}</small>}
        </div>
        {f.hourlyRate != null && (
          <span className="shrink-0 font-display text-lg font-semibold">{el.cards.perHour(f.hourlyRate)}</span>
        )}
      </div>
    </Link>
  );
}

export function FreelancerCardSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('rounded-[22px] bg-surface p-3.5 shadow-float', className)}>
      <Skeleton className="h-[200px] rounded-[14px]" />
      <div className="mt-3 flex items-center gap-2.5">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
    </div>
  );
}
