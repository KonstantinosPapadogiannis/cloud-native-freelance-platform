import type { Role } from '@/api/appTypes';
import type { AssistantEntity } from '@/api/assistant';

/**
 * Freelancers link to their public profile through the username the service sends; if it is missing
 * they fall back to the talent search. Projects have no detail page, so they go to the role's own list.
 */
export function entityHref(entity: AssistantEntity, role: Role | null): string {
  if (entity.kind === 'freelancer') {
    return entity.username
      ? `/freelancers/${encodeURIComponent(entity.username)}`
      : `/talent?q=${encodeURIComponent(entity.label)}`;
  }
  if (role === 'ADMIN') return '/admin/projects';
  if (role === 'CLIENT') return '/client/projects';
  return '/jobs';
}
