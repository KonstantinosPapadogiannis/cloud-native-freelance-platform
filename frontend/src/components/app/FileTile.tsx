import { fileExtension } from '@/lib/media';
import { cn } from '@/lib/utils';

/** The file's type on a night tile with a folded corner: how a CV looks everywhere in the app. */
export function FileTile({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'cv-tile grid h-12 w-10 shrink-0 -rotate-6 place-items-end justify-center rounded-[11px] bg-night pb-1.5 font-display text-[10px] font-bold tracking-wide text-lime ring-1 ring-white/20 ring-inset',
        className,
      )}
    >
      {fileExtension(name).toUpperCase()}
    </span>
  );
}
