import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import el from '@/i18n/el';
import { getPublicProjects } from '@/api/public';
import type { PublicProject } from '@/api/types';
import { useAsync } from '@/hooks/useAsync';
import { PublicLayout } from '@/layouts/PublicLayout';
import { ListingDetail } from '@/components/app/ListingDetail';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { JobChips } from '@/components/public/JobChips';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

/** There is no endpoint for a single listing, so walk the pages; 50 is the largest the backend serves. */
async function findOpenProject(id: string | undefined): Promise<PublicProject | null> {
  for (let page = 0; ; page++) {
    const result = await getPublicProjects(page, 50);
    const found = result.items.find((p) => String(p.id) === id);
    if (found) return found;
    if (page + 1 >= result.totalPages) return null;
  }
}

export default function JobListing() {
  const { id } = useParams();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { data: job, error, loading, retry } = useAsync(() => findOpenProject(id), [id]);
  const back = { to: from ?? '/jobs', label: el.listing.backJobs };

  useEffect(() => {
    document.title = `${job?.title ?? el.jobs.title} · ErgoHub`;
  }, [job?.title]);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1200px] px-4 pb-16 pt-8 md:px-16" aria-busy={loading}>
        {error ? (
          <StateBlock kind="error" error={error} onRetry={retry} />
        ) : loading ? (
          <LoadingStatus className="grid gap-5">
            <Skeleton className="h-96 rounded-[22px]" />
          </LoadingStatus>
        ) : !job ? (
          <StateBlock
            kind="empty"
            title={el.listing.missingTitle}
            text={el.listing.missingText}
            action={
              <Button variant="outline" size="sm" asChild>
                <Link to={back.to}>{back.label}</Link>
              </Button>
            }
          />
        ) : (
          <ListingDetail
            title={job.title}
            imageUrl={job.imageUrl}
            description={job.description}
            back={back}
            facts={<JobChips job={job} />}
          >
            <Button asChild size="lg">
              <Link to="/login">{el.jobs.cta}</Link>
            </Button>
          </ListingDetail>
        )}
      </div>
    </PublicLayout>
  );
}
