import { useEffect, useId, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import el from '@/i18n/el';
import { getPublicProjects } from '@/api/public';
import type { PublicProject } from '@/api/types';
import { useAsync } from '@/hooks/useAsync';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CoverImage } from '@/components/app/CoverImage';
import { JobChips } from '@/components/public/JobChips';
import { PageHead } from '@/components/public/PageHead';
import { Pagination } from '@/components/public/Pagination';
import { StateBlock } from '@/components/public/StateBlock';

function JobCard({ job, from }: { job: PublicProject; from: string }) {
  const titleId = useId();
  const to = `/jobs/${job.id}`;
  const state = { from };
  return (
    <li className="flex min-w-0 flex-col gap-3 break-words rounded-[20px] bg-surface p-6 shadow-hairline">
      {/* The title link below is the same destination, so the image stays out of the tab order. */}
      <Link to={to} state={state} tabIndex={-1} aria-hidden="true" className="block rounded-[14px]">
        <CoverImage src={job.imageUrl} alt={el.app.image.alt(job.title)} />
      </Link>
      <h2 id={titleId} className="font-display text-2xl font-extrabold tracking-[-0.5px]">
        <Link to={to} state={state} className="underline-offset-4 hover:underline">
          {job.title}
        </Link>
      </h2>
      {job.description && <p className="line-clamp-3 text-ink-2">{job.description}</p>}
      <Link to={to} state={state} aria-describedby={titleId} className="self-start text-sm font-semibold underline underline-offset-4">
        {el.listing.more}
      </Link>
      <JobChips job={job} />
      <Button asChild className="mt-auto self-start">
        <Link to="/login">{el.jobs.cta}</Link>
      </Button>
    </li>
  );
}

export default function Jobs() {
  // The page number lives in the address, so coming back from a listing returns to it.
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, (Number.parseInt(params.get('page') ?? '', 10) || 1) - 1);
  const { data, error, loading, retry } = useAsync(() => getPublicProjects(page, 12), [page]);
  useEffect(() => {
    document.title = `${el.jobs.title} · ErgoHub`;
  }, []);
  const items = data?.items ?? [];
  const results = useRef<HTMLElement>(null);
  // The pagination sits under the list, so a new page would otherwise open at its end.
  const changePage = (next: number) => {
    setParams(next > 0 ? { page: String(next + 1) } : {});
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    results.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <PublicLayout>
      <PageHead title={el.jobs.title} lead={el.jobs.lead} />
      <section ref={results} className="mx-auto max-w-[1600px] px-4 pb-16 md:px-16" aria-busy={loading}>
        {error ? (
          <StateBlock kind="error" error={error} onRetry={retry} />
        ) : loading ? (
          <div className="grid gap-5 md:grid-cols-2">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-44 rounded-[20px]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <StateBlock
            kind="empty"
            title={el.jobs.emptyTitle}
            text={el.jobs.emptyText}
            action={
              <Button variant="outline" size="sm" asChild>
                <Link to="/talent">{el.jobs.emptyLink}</Link>
              </Button>
            }
          />
        ) : (
          <>
            <ul className="mb-10 grid list-none grid-cols-1 gap-5 p-0 md:grid-cols-2">
              {items.map((p) => (
                <JobCard key={p.id} job={p} from={page > 0 ? `/jobs?page=${page + 1}` : '/jobs'} />
              ))}
            </ul>
            <Pagination page={page} totalPages={data?.totalPages ?? 0} onChange={changePage} />
          </>
        )}
      </section>
    </PublicLayout>
  );
}
