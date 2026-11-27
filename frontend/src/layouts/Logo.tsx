import { Link } from 'react-router-dom';
import el from '@/i18n/el';

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="font-display text-[28px] font-extrabold tracking-[-1px] text-ink">
      {el.layout.brandFirst}
      <span className="rounded-[6px] bg-lime px-1.5 text-on-lime">{el.layout.brandSecond}</span>
    </Link>
  );
}
