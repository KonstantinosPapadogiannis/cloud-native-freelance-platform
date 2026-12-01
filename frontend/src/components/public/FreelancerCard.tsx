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
        'block h-full rounded-[22px] bg-surface p-3.5 shadow-float outline-none transition-[transform,box-shadow] duration-300 focus-visible:ring-[3px] focus-visible:ring-ring',
        className,
      )}
    >
      <div className="relative">
        <Cover
          src={f.coverImageUrl}
          alt=""
          fallbackText={f.displayName.slice(0, 1)}
          className="h-[200px] rounded-[14px]"
        />
        {/* The rate sits on the work, so the name keeps the full width of the card. */}
        {f.hourlyRate != null && (
          <span className="absolute bottom-2.5 right-2.5 rounded-full bg-surface px-3 py-1 font-display text-base font-semibold shadow-float">
            {el.cards.perHour(f.hourlyRate)}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-center gap-2.5">
        <Avatar name={f.displayName} src={f.avatarUrl} />
        <div className="min-w-0 flex-1">
          <b className="block break-words font-semibold leading-snug">{f.displayName}</b>
          {subtitle && <small className="line-clamp-2 text-ink-3">{subtitle}</small>}
        </div>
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
