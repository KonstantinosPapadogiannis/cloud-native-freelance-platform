import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { getPublicProjects } from '@/api/public';
import { useAsync } from '@/hooks/useAsync';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { CoverImage } from '@/components/app/CoverImage';
import { PageHead } from '@/components/public/PageHead';
import { Pagination } from '@/components/public/Pagination';
import { StateBlock } from '@/components/public/StateBlock';

const date = (iso: string) => new Date(iso).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });

export default function Jobs() {
  const [page, setPage] = useState(0);
  const { data, error, loading, retry } = useAsync(() => getPublicProjects(page, 12), [page]);
  useEffect(() => {
    document.title = `${el.jobs.title} · ErgoHub`;
  }, []);
  const items = data?.items ?? [];
  const results = useRef<HTMLElement>(null);
  // The pagination sits under the list, so a new page would otherwise open at its end.
  const changePage = (next: number) => {
    setPage(next);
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
                <li key={p.id} className="flex min-w-0 flex-col gap-3 break-words rounded-[20px] bg-surface p-6 shadow-hairline">
                  <CoverImage src={p.imageUrl} alt={el.app.image.alt(p.title)} />
                  <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{p.title}</h2>
                  {p.description && <p className="line-clamp-3 text-ink-2">{p.description}</p>}
                  <div className="flex flex-wrap gap-2 text-sm">
                    <span className="rounded-full bg-lime px-3 py-1 font-medium text-on-lime">
                      {p.budget != null ? el.jobs.budget(p.budget) : el.jobs.budgetOpen}
                    </span>
                    {p.deadline && <span className="rounded-full bg-bg px-3 py-1">{el.jobs.deadline(date(p.deadline))}</span>}
                  </div>
                  <Button asChild className="mt-auto self-start">
                    <Link to="/login">{el.jobs.cta}</Link>
                  </Button>
                </li>
              ))}
            </ul>
            <Pagination page={page} totalPages={data?.totalPages ?? 0} onChange={changePage} />
          </>
        )}
      </section>
    </PublicLayout>
  );
}
