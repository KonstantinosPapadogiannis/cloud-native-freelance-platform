import el from '@/i18n/el';
import { formatRating } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Five stars filled up to the rounded rating, with the value spoken as one label. */
export function Stars({ rating, className }: { rating: number; className?: string }) {
  const filled = Math.round(rating);
  return (
    <span role="img" aria-label={el.cards.ratingLabel(formatRating(rating))} className={cn('inline-flex gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} aria-hidden="true" className={n <= filled ? 'text-brand' : 'text-ink-3/30'}>
          ★
        </span>
      ))}
    </span>
  );
}
