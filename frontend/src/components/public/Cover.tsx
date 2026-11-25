import { cn } from '@/lib/utils';
import { mediaUrl } from '@/lib/media';

interface CoverProps {
  src?: string | null;
  alt: string;
  fallbackText: string;
  className?: string;
}

/** Work image with a fixed box so the layout never jumps. Missing images show a quiet neutral block. */
export function Cover({ src, alt, fallbackText, className }: CoverProps) {
  const url = mediaUrl(src);
  return (
    <div className={cn('relative overflow-hidden bg-bg', className)}>
      {url ? (
        <img src={url} alt={alt} loading="lazy" className="size-full object-cover" />
      ) : (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center font-display text-5xl font-extrabold text-ink-3/40"
        >
          {fallbackText}
        </span>
      )}
    </div>
  );
}
