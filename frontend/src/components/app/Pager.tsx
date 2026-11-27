import el from '@/i18n/el';
import { Button } from '@/components/ui/button';

export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  const t = el.app.pager;
  return (
    <nav aria-label={t.nav} className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t.prev}
      </Button>
      <span className="whitespace-nowrap text-sm font-medium text-ink-2" aria-live="polite">
        {t.page(page, pages)}
      </span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        {t.next}
      </Button>
    </nav>
  );
}
