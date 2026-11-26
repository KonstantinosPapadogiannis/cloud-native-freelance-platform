import el from '@/i18n/el';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A part of the page that failed to load while the rest still works. */
export function RetryNotice({ text, onRetry, className }: { text: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn('flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-4 py-3', className)}>
      <p className="text-sm text-ink-2">{text}</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        {el.states.retry}
      </Button>
    </div>
  );
}
