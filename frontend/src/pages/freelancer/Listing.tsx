import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import el from '@/i18n/el';
import { getAvailableProjects, getMyApplications } from '@/api/app';
import type { Project } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { ListingDetail } from '@/components/app/ListingDetail';
import { ListingFacts } from '@/components/app/ListingFacts';
import { RetryNotice } from '@/components/app/RetryNotice';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApplyForm } from './ApplyForm';

function Apply({ project }: { project: Project }) {
  const t = el.app.freelancer;
  const mine = useAsync(getMyApplications, []);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const applied = sent || (mine.data ?? []).some((a) => a.project_id === project.id);

  if (applied) {
    return (
      <p id={`apply-${project.id}`} tabIndex={-1} role="status" className="font-semibold">
        {t.applyDone}
      </p>
    );
  }
  return (
    <>
      {mine.error && <RetryNotice text={t.applicationsFailed} onRetry={mine.retry} />}
      {open ? (
        <ApplyForm
          project={project}
          onCancel={() => setOpen(false)}
          onDone={() => {
            setSent(true);
            setOpen(false);
          }}
        />
      ) : (
        <Button
          id={`apply-${project.id}`}
          variant="brand"
          size="lg"
          onClick={() => setOpen(true)}
          aria-expanded={false}
        >
          {t.apply}
        </Button>
      )}
    </>
  );
}

export default function Listing() {
  const { id } = useParams();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { data, error, loading, retry } = useAsync(getAvailableProjects, []);
  const project = data?.find((p) => String(p.id) === id);
  const back = { to: from ?? '/freelancer/projects', label: el.listing.backProjects };

  useEffect(() => {
    document.title = `${project?.title ?? el.app.freelancer.findTitle} · ErgoHub`;
  }, [project?.title]);

  if (error) return <StateBlock kind="error" error={error} onRetry={retry} />;
  if (loading) {
    return (
      <LoadingStatus className="grid gap-5">
        <Skeleton className="h-96 rounded-[22px]" />
      </LoadingStatus>
    );
  }
  if (!project) {
    return (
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
    );
  }
  return (
    <ListingDetail
      key={project.id}
      title={project.title}
      imageUrl={project.imageUrl}
      description={project.description}
      back={back}
      facts={<ListingFacts project={project} className="flex-col gap-y-4 text-base" />}
    >
      <Apply project={project} />
    </ListingDetail>
  );
}
