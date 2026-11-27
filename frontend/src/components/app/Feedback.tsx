import { CircleAlert, CircleCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Message = { tone: 'success' | 'error'; text: string };

/** The outcome of an action: failures interrupt screen readers and never look like a success. */
export function Feedback({ message, className }: { message: Message | null; className?: string }) {
  if (!message) return null;
  const failed = message.tone === 'error';
  const Icon = failed ? CircleAlert : CircleCheck;
  return (
    <p
      role={failed ? 'alert' : 'status'}
      className={cn(
        'flex items-center gap-2 rounded-[18px] px-5 py-3 text-sm font-semibold',
        failed ? 'bg-danger-bg text-danger' : 'bg-lime text-on-lime',
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="min-w-0 break-words">{message.text}</span>
    </p>
  );
}
