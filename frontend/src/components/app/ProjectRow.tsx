import type { ReactNode } from 'react';
import el from '@/i18n/el';
import type { Project } from '@/api/appTypes';
import { formatDate, formatEuro } from '@/lib/format';
import { CoverImage } from './CoverImage';
import { StatusPill } from './StatusPill';

/** One project as a white card: title, status, key facts, optional actions. */
export function ProjectRow({ project, actions, showStatus = true }: { project: Project; actions?: ReactNode; showStatus?: boolean }) {
  const client = project.clientUsername ?? project.client_username;
  return (
    <article className="flex flex-col gap-4 rounded-[22px] bg-surface p-6 shadow-hairline">
      <CoverImage src={project.imageUrl} alt={el.app.image.alt(project.title)} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{project.title}</h3>
        {showStatus && <StatusPill status={project.projectStatus} />}
      </div>
      {project.description && <p className="line-clamp-3 text-ink-2">{project.description}</p>}
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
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
          <div>
            <dt className="text-ink-3">{el.app.clientLabel}</dt>
            <dd className="font-semibold">{client}</dd>
          </div>
        )}
      </dl>
      {project.projectStatus === 'DENIED' && project.statusReason && (
        <p className="rounded-2xl bg-brand/10 px-4 py-3 text-sm">
          <span className="block font-semibold">{el.app.client.reasonLabel}</span>
          <span className="break-words">{project.statusReason}</span>
        </p>
      )}
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </article>
  );
}
