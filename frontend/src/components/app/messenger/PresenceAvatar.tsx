import { Avatar } from '@/components/public/Avatar';

export function PresenceAvatar({ name, src, online }: { name: string; src?: string | null; online?: boolean }) {
  return (
    <span className="relative shrink-0" aria-hidden="true">
      <Avatar name={name} src={src} className="size-11" />
      {online && (
        <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-surface bg-emerald-500" />
      )}
    </span>
  );
}
