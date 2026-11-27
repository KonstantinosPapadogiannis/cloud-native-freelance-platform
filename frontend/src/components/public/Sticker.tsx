import { cn } from '@/lib/utils';

/** The lime «stuck-on» label of the hero. Tilted, like a real sticker. */
export function Sticker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        '-rotate-3 rounded-[18px] bg-lime px-5 text-on-lime py-4 font-display text-[17px] font-semibold shadow-hairline',
        className,
      )}
    >
      {children}
    </p>
  );
}
