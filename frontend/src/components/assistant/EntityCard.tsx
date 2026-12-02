import { Briefcase } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Role } from '@/api/appTypes';
import type { AssistantEntity } from '@/api/assistant';
import { Avatar } from '@/components/public/Avatar';
import el from '@/i18n/el';
import { entityHref } from '@/lib/entityHref';

export function EntityCard({ entity, role }: { entity: AssistantEntity; role: Role | null }) {
  return (
    <Link
      to={entityHref(entity, role)}
      aria-label={el.assistant.entity.open(entity.label)}
      className="flex items-center gap-3 rounded-[14px] bg-night-2 p-2.5 outline-none transition-colors hover:bg-white/10 focus-visible:ring-[3px] focus-visible:ring-lime"
    >
      {entity.kind === 'freelancer' ? (
        <Avatar name={entity.label} className="size-9 text-xs" />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-night-ink"
        >
          <Briefcase className="size-4" />
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-white">{entity.label}</span>
        <span className="block text-xs text-night-ink-2">{el.assistant.entity[entity.kind]}</span>
      </span>
    </Link>
  );
}
