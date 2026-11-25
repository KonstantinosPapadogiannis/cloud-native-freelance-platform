import { ImageIcon } from 'lucide-react';
import { mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';

/** Listing cover, always 16:9 so cards keep their height. Without an image it is a plain neutral block. */
export function CoverImage({ src, alt, className }: { src?: string | null; alt: string; className?: string }) {
  const url = mediaUrl(src);
  return (
    <div className={cn('aspect-video w-full overflow-hidden rounded-[14px] bg-surface', className)}>
      {url ? (
        <img src={url} alt={alt} loading="lazy" className="size-full object-cover" />
      ) : (
        <div aria-hidden="true" className="flex size-full items-center justify-center text-ink-3">
          <ImageIcon className="size-8" />
        </div>
      )}
    </div>
  );
}
