import el from '@/i18n/el';
import { cn } from '@/lib/utils';

export function Dots({ count, active, onSelect }: { count: number; active: number; onSelect: (i: number) => void }) {
  if (count < 2) return null;
  return (
    <div className="flex items-center">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-label={el.landing.goToSlide(i + 1)}
          aria-current={i === active}
          onClick={() => onSelect(i)}
          className="group flex h-6 min-w-6 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span
            className={cn(
              'block h-2 rounded-full transition-all duration-300',
              i === active ? 'w-7 bg-ink' : 'w-2 bg-ink-3/40 group-hover:bg-ink-3',
            )}
          />
        </button>
      ))}
    </div>
  );
}
