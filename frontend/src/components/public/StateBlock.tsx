import type { ReactNode } from 'react';
import el from '@/i18n/el';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface StateBlockProps {
  kind: 'empty' | 'error';
  title?: string;
  text?: string;
  onRetry?: () => void;
  action?: ReactNode;
  className?: string;
}

/** Empty and error states. Errors are announced to screen readers and offer a retry. */
export function StateBlock({ kind, title, text, onRetry, action, className }: StateBlockProps) {
  const isError = kind === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={cn('flex flex-col items-start gap-3 rounded-[20px] bg-surface p-6 md:p-8', className)}
    >
      <h3 className="font-display text-2xl font-extrabold tracking-[-0.5px]">
        {title ?? (isError ? el.states.errorTitle : '')}
      </h3>
      <p className="max-w-prose text-ink-2">{text ?? (isError ? el.states.errorText : '')}</p>
      {isError && onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {el.states.retry}
        </Button>
      )}
      {action}
    </div>
  );
}
