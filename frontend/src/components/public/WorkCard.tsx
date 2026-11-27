import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import type { PortfolioItem } from '@/api/types';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar } from './Avatar';
import { Cover } from './Cover';

/** A piece of portfolio work: full-bleed image, the maker, then the tags. */
export function WorkCard({ item }: { item: PortfolioItem }) {
  return (
    <Link
      to={`/freelancers/${encodeURIComponent(item.freelancerUsername)}`}
      aria-label={el.cards.workBy(item.title, item.freelancerName)}
      className="group block overflow-hidden rounded-[20px] bg-surface outline-none transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-float focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <Cover
        src={item.imageUrl}
        alt={item.title}
        fallbackText={item.title.slice(0, 1)}
        className="h-[180px] [&_img]:transition-transform [&_img]:duration-500 group-hover:[&_img]:scale-105"
      />
      <div className="p-4">
        <div className="flex items-center gap-2.5">
          <Avatar name={item.freelancerName} src={item.freelancerAvatarUrl} />
          <div className="min-w-0">
            <b className="block truncate font-semibold">{item.freelancerName}</b>
            {item.freelancerTitle && <small className="block truncate text-ink-3">{item.freelancerTitle}</small>}
          </div>
        </div>
        {item.tags.length > 0 && (
          <ul className="mt-3 flex list-none flex-wrap gap-1.5 p-0">
            {item.tags.slice(0, 3).map((t) => (
              <li key={t} className="max-w-full truncate rounded-full bg-bg px-2.5 py-1 text-xs">
                {t}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Link>
  );
}

export function WorkCardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-[20px] bg-surface">
      <Skeleton className="h-[180px] rounded-none" />
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <Skeleton className="h-5 w-1/3 rounded-full" />
      </div>
    </div>
  );
}
