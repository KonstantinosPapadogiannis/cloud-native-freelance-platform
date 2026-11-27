import { PauseIcon, PlayIcon } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import el from '@/i18n/el';
import { cn } from '@/lib/utils';

interface Props {
  paused: boolean;
  onToggle: () => void;
  className?: string;
}

/** Stops content that moves on its own (WCAG 2.2.2). Under reduced motion nothing moves, so it is not offered. */
export function PauseButton({ paused, onToggle, className }: Props) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  const Icon = paused ? PlayIcon : PauseIcon;
  return (
    <button
      type="button"
      aria-label={paused ? el.landing.playSlides : el.landing.pauseSlides}
      onClick={onToggle}
      className={cn(
        'flex size-10 items-center justify-center rounded-full bg-surface text-ink shadow-hairline transition-colors hover:bg-lime hover:text-on-lime focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );
}
