import { useId, useLayoutEffect, useRef, useState } from 'react';
import el from '@/i18n/el';
import { cn } from '@/lib/utils';

/** Three lines of a long text and a toggle for the rest. The toggle shows only when something is cut off. */
export function ClampedText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || open) return;
    const measure = () => setCut(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, open]);

  return (
    <div className="flex flex-col items-start gap-1.5">
      <p ref={ref} id={id} className={cn('w-full text-ink-2', open ? 'whitespace-pre-line' : 'line-clamp-3')}>
        {text}
      </p>
      {(cut || open) && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="text-sm font-semibold underline underline-offset-4"
        >
          {open ? el.listing.collapse : el.listing.expand}
        </button>
      )}
    </div>
  );
}
