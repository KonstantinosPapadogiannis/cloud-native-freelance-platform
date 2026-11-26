import type { ReactNode } from 'react';
import el from '@/i18n/el';

/** Wraps loading skeletons so screen readers hear that something is on its way. */
export function LoadingStatus({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{el.states.loading}</span>
      {children}
    </div>
  );
}
