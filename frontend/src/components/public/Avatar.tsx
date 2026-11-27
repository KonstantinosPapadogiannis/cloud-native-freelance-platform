import { cn } from '@/lib/utils';
import { mediaUrl } from '@/lib/media';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

interface AvatarProps {
  name: string;
  src?: string | null;
  className?: string;
}

/** Round avatar. Without an image it shows the initials of the name, never a stock photo. */
export function Avatar({ name, src, className }: AvatarProps) {
  const url = mediaUrl(src);
  return (
    <span
      className={cn(
        'inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-lime font-display text-sm font-extrabold text-on-lime ring-1 ring-black/5',
        className,
      )}
    >
      {url ? (
        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{initials(name)}</span>
      )}
    </span>
  );
}
