import { useEffect } from 'react';
import el from '@/i18n/el';
import { getAdminStats } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { AppHead, Panel } from '@/components/app/Panel';
import { StatCard } from '@/components/app/StatCard';
import { StatusPill } from '@/components/app/StatusPill';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';
import { useGreeting } from '@/hooks/useGreeting';

export default function Overview() {
  const greeting = useGreeting();
  const { data, error, loading, retry, updatedAt } = useAsync(getAdminStats, [], { refreshMs: 30_000 });
  const t = el.app.admin;
  useEffect(() => {
    document.title = `${t.nav.overview} · ErgoHub`;
  }, [t.nav.overview]);

  return (
    <>
      <AppHead title={greeting} lead={t.overviewLead}>
        <UpdatedAgo at={updatedAt} />
      </AppHead>
      {error ? (
        <StateBlock kind="error" error={error} onRetry={retry} />
      ) : loading || !data ? (
        <LoadingStatus className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-[22px]" />
          ))}
        </LoadingStatus>
      ) : (
        <div className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-6">
            <StatCard
              className="xl:col-span-2"
              tone="night"
              label={t.stats.users}
              to="/admin/users"
              value={data.totalUsers}
              note={`${t.stats.clients}: ${data.clients} · ${t.stats.freelancers}: ${data.freelancers}`}
            />
            <StatCard
              className="xl:col-span-2"
              tone="lime"
              label={t.stats.pending}
              value={data.pendingUsers}
              to="/admin/users?verified=no"
            />
            <StatCard
              className="xl:col-span-2"
              label={t.stats.projects}
              value={data.totalProjects}
              to="/admin/projects"
            />
            <StatCard
              className="xl:col-span-3"
              label={t.stats.openReports}
              value={data.openReports}
              to="/admin/reports"
            />
            <StatCard className="xl:col-span-3" label={t.stats.reviews} value={data.reviews} />
          </div>
          {data.totalProjects === 0 ? (
            <StateBlock kind="empty" title={t.projectsEmpty} text={t.statusEmptyText} />
          ) : (
            <Panel>
              <ul className="list-none p-0 flex flex-wrap gap-3">
                {Object.entries(data.projectsByStatus).map(([status, n]) => (
                  <li key={status} className="flex items-center gap-2">
                    <StatusPill status={status} />
                    <span className="font-display text-xl font-extrabold">{n}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
