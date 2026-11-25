import { useEffect } from 'react';
import el from '@/i18n/el';
import { getAdminStats } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { getSession } from '@/lib/session';
import { AppHead, Panel } from '@/components/app/Panel';
import { StatCard } from '@/components/app/StatCard';
import { StatusPill } from '@/components/app/StatusPill';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';

export default function Overview() {
  const { data, error, loading, retry } = useAsync(getAdminStats, []);
  const t = el.app.admin;
  const session = getSession();
  useEffect(() => {
    document.title = `${t.nav.overview} · ErgoHub`;
  }, [t.nav.overview]);

  return (
    <>
      <AppHead title={session ? el.app.greeting(session.username) : t.nav.overview} lead={t.overviewLead} />
      {error ? (
        <StateBlock kind="error" onRetry={retry} />
      ) : loading || !data ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-[22px]" />
          ))}
        </div>
      ) : (
        <div className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              tone="night"
              label={t.stats.users}
              to="/admin/users"
              value={data.totalUsers}
              note={`${t.stats.clients}: ${data.clients} · ${t.stats.freelancers}: ${data.freelancers}`}
            />
            <StatCard tone="lime" label={t.stats.pending} value={data.pendingUsers} to="/admin/users" />
            <StatCard label={t.stats.projects} value={data.totalProjects} to="/admin/projects" />
            <StatCard label={t.stats.openReports} value={data.openReports} to="/admin/reports" />
            <StatCard label={t.stats.reviews} value={data.reviews} />
          </div>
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
        </div>
      )}
    </>
  );
}
