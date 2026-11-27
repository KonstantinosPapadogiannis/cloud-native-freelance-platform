import el from '@/i18n/el';
import { Button } from '@/components/ui/button';

interface Props {
  page: number; // zero-based
  totalPages: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, totalPages, onChange }: Props) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={el.talent.paginationLabel} className="flex flex-wrap items-center justify-center gap-4">
      <Button variant="outline" size="sm" disabled={page <= 0} onClick={() => onChange(page - 1)}>
        {el.talent.previous}
      </Button>
      <span aria-live="polite" className="whitespace-nowrap text-sm text-ink-2">
        {el.talent.pageOf(page + 1, totalPages)}
      </span>
      <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => onChange(page + 1)}>
        {el.talent.next}
      </Button>
    </nav>
  );
}
