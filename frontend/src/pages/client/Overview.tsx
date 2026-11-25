import { useEffect } from 'react';
import el from '@/i18n/el';
import { getClientStats } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { getSession } from '@/lib/session';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { AppHead } from '@/components/app/Panel';
import { StatCard } from '@/components/app/StatCard';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';

export default function Overview() {
  const { data, error, loading, retry, updatedAt } = useAsync(getClientStats, [], { refreshMs: 30_000 });
  const t = el.app.client;
  const session = getSession();
  useEffect(() => {
    document.title = `${t.nav.overview} · ErgoHub`;
  }, [t.nav.overview]);

  return (
    <>
      <AppHead title={session ? el.app.greeting(session.username) : t.nav.overview} lead={t.overviewLead}>
        <UpdatedAgo at={updatedAt} />
      </AppHead>
      {error ? (
        <StateBlock kind="error" onRetry={retry} />
      ) : loading || !data ? (
        <div className="grid gap-5 sm:grid-cols-3" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-[22px]" />
          ))}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-3">
          <StatCard tone="lime" label={t.stats.active} value={data.activeProjects} to="/client/projects" />
          <StatCard tone="night" label={t.stats.completed} value={data.completedProjects} to="/client/projects" />
          <StatCard label={t.stats.pending} value={data.pendingApplications} to="/client/applications" />
        </div>
      )}
    </>
  );
}
