import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** White rounded surface used for every block inside a dashboard. */
export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={cn('rounded-[22px] bg-surface p-6 shadow-hairline md:p-8', className)}>{children}</section>
  );
}

/** Page title for dashboard screens, same display type as the public pages. */
export function AppHead({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-[clamp(32px,4vw,52px)] font-extrabold leading-none tracking-[-0.04em]">
          {title}
        </h1>
        {lead && <p className="mt-3 max-w-[560px] text-lg text-ink-2">{lead}</p>}
      </div>
      {children}
    </header>
  );
}
