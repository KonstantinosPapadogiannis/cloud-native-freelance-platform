import type { ReactNode } from 'react';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface StateBlockProps {
  kind: 'empty' | 'error';
  title?: string;
  text?: string;
  /** The failed request. Its message is shown when it comes from the API. */
  error?: Error;
  onRetry?: () => void;
  action?: ReactNode;
  className?: string;
}

/** Empty and error states. Errors are announced to screen readers and offer a retry. */
export function StateBlock({ kind, title, text, error, onRetry, action, className }: StateBlockProps) {
  const isError = kind === 'error';
  // Only ApiError messages are translated; anything else could be English from the runtime.
  const apiError = error instanceof ApiError ? error : null;
  // Asking again cannot change a refusal or a missing resource.
  const canRetry = apiError?.status !== 403 && apiError?.status !== 404;
  const body = text ?? (isError ? (apiError?.message ?? el.states.errorText) : null);
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={cn('flex flex-col items-start gap-3 rounded-[20px] bg-surface p-6 md:p-8', className)}
    >
      <h3 className="font-display text-2xl font-extrabold tracking-[-0.5px]">
        {title ?? (isError ? el.states.errorTitle : '')}
      </h3>
      {body && <p className="max-w-prose text-ink-2">{body}</p>}
      {isError && onRetry && canRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {el.states.retry}
        </Button>
      )}
      {action}
    </div>
  );
}
