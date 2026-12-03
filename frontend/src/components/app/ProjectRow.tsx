import { useId, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import el from '@/i18n/el';
import type { Project } from '@/api/appTypes';
import { ClampedText } from './ClampedText';
import { CoverImage } from './CoverImage';
import { ListingFacts } from './ListingFacts';
import { StatusPill } from './StatusPill';

interface Props {
  project: Project;
  actions?: ReactNode;
  showStatus?: boolean;
  /** The listing's own page. Without it the card expands a long description in place. */
  to?: string;
}

/** One project as a white card: title, status, key facts, optional actions. */
export function ProjectRow({ project, actions, showStatus = true, to }: Props) {
  const location = useLocation();
  const titleId = useId();
  // The listing page leads back to this list as it was, filters included.
  const state = { from: location.pathname + location.search };
  const cover = <CoverImage src={project.imageUrl} alt={el.app.image.alt(project.title)} />;
  return (
    <article className="flex flex-col gap-4 rounded-[22px] bg-surface p-6 shadow-hairline">
      {to ? (
        // The title link below is the same destination, so the image stays out of the tab order.
        <Link to={to} state={state} tabIndex={-1} aria-hidden="true" className="block rounded-[14px]">
          {cover}
        </Link>
      ) : (
        cover
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3
          id={titleId}
          className="min-w-0 font-display text-xl font-extrabold tracking-[-0.5px] text-balance min-[360px]:text-2xl"
        >
          {to ? (
            <Link to={to} state={state} className="underline-offset-4 hover:underline">
              {project.title}
            </Link>
          ) : (
            project.title
          )}
        </h3>
        {showStatus && <StatusPill status={project.projectStatus} />}
      </div>
      {project.description &&
        (to ? (
          <p className="line-clamp-3 text-ink-2">{project.description}</p>
        ) : (
          <ClampedText text={project.description} />
        ))}
      {to && (
        <Link
          to={to}
          state={state}
          aria-describedby={titleId}
          className="self-start text-sm font-semibold underline underline-offset-4"
        >
          {el.listing.more}
        </Link>
      )}
      <ListingFacts project={project} />
      {project.projectStatus === 'DENIED' && project.statusReason && (
        <p className="rounded-2xl bg-brand/10 px-4 py-3 text-sm">
          <span className="block font-semibold">{el.app.client.reasonLabel}</span>
          <span>{project.statusReason}</span>
        </p>
      )}
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </article>
  );
}
