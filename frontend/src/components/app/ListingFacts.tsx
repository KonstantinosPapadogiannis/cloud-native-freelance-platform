import el from '@/i18n/el';
import type { Project } from '@/api/appTypes';
import { formatDate, formatEuro } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/public/Avatar';

/** Budget, deadline and client of a project, as shown on its card and on its own page. */
export function ListingFacts({ project, className }: { project: Project; className?: string }) {
  const client = project.clientName ?? project.clientUsername ?? project.client_username;
  return (
    <dl className={cn('flex flex-wrap gap-x-8 gap-y-2 text-sm', className)}>
      {project.budget != null && (
        <div>
          <dt className="text-ink-3">{el.app.budget}</dt>
          <dd className="font-semibold">{formatEuro(project.budget)}</dd>
        </div>
      )}
      <div>
        <dt className="text-ink-3">{el.app.deadline}</dt>
        <dd className="font-semibold">{formatDate(project.deadline) || el.app.noDeadline}</dd>
      </div>
      {client && (
        <div className="min-w-0 max-w-full">
          <dt className="text-ink-3">{el.app.clientLabel}</dt>
          <dd className="flex items-center gap-2 font-semibold">
            <Avatar name={client} src={project.clientAvatarUrl} className="size-6 text-[10px]" />
            <span className="min-w-0">{client}</span>
          </dd>
        </div>
      )}
    </dl>
  );
}
