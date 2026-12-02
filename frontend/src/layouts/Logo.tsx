import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { cn } from '@/lib/utils';

export function Logo({ to = '/', className }: { to?: string; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        'shrink-0 whitespace-nowrap font-display text-[28px] font-extrabold tracking-[-1px] text-ink',
        className,
      )}
    >
      {el.layout.brandFirst}
      <span className="rounded-[6px] bg-lime px-1.5 text-on-lime">{el.layout.brandSecond}</span>
    </Link>
  );
}
