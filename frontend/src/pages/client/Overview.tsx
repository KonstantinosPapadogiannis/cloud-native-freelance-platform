import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { getClientStats, getMyProjects } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { getSession } from '@/lib/session';
import { formatEuro } from '@/lib/format';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { AppHead, Panel } from '@/components/app/Panel';
import { ProjectRow } from '@/components/app/ProjectRow';
import { StatCard } from '@/components/app/StatCard';
import { StatusPill } from '@/components/app/StatusPill';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export default function Overview() {
  const stats = useAsync(getClientStats, [], { refreshMs: 30_000 });
  const projects = useAsync(getMyProjects, [], { refreshMs: 30_000 });
  const t = el.app.client;
  const session = getSession();
  useEffect(() => {
    document.title = `${t.nav.overview} · ErgoHub`;
  }, [t.nav.overview]);

  const list = projects.data;
  const byStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of list ?? []) counts[p.projectStatus] = (counts[p.projectStatus] ?? 0) + 1;
    return counts;
  }, [list]);
  const totalBudget = useMemo(() => (list ?? []).reduce((sum, p) => sum + (p.budget ?? 0), 0), [list]);
  const awaiting = byStatus.PENDING ?? 0;
  const recent = useMemo(() => [...(list ?? [])].sort((a, b) => b.id - a.id).slice(0, 2), [list]);

  const data = stats.data;
  const error = stats.error ?? projects.error;
  const loading = stats.loading || projects.loading || !data || !list;
  const updatedAt = stats.updatedAt && projects.updatedAt ? Math.min(stats.updatedAt, projects.updatedAt) : null;

  return (
    <>
      <AppHead title={session ? el.app.greeting(session.username) : t.nav.overview} lead={t.overviewLead}>
        <UpdatedAgo at={updatedAt} />
      </AppHead>
      {error ? (
        <StateBlock
          kind="error"
          error={error}
          onRetry={() => {
            stats.retry();
            projects.retry();
          }}
        />
      ) : loading ? (
        <LoadingStatus className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-[22px]" />
          ))}
        </LoadingStatus>
      ) : (
        <div className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              tone="night"
              label={t.stats.total}
              to="/client/projects"
              value={list.length}
              note={`${t.stats.active}: ${data.activeProjects} · ${t.stats.completed}: ${data.completedProjects}`}
            />
            <StatCard tone="lime" label={t.stats.pending} value={data.pendingApplications} to="/client/applications" />
            <StatCard label={t.stats.active} value={data.activeProjects} to="/client/projects" />
            <StatCard label={t.stats.completed} value={data.completedProjects} to="/client/projects" />
            <StatCard label={t.stats.awaiting} value={awaiting} to="/client/projects" />
            <StatCard label={t.stats.budget} value={formatEuro(totalBudget)} />
          </div>
          {list.length > 0 && (
            <Panel>
              <ul className="list-none p-0 flex flex-wrap gap-3">
                {Object.entries(byStatus).map(([status, n]) => (
                  <li key={status} className="flex items-center gap-2">
                    <StatusPill status={status} />
                    <span className="font-display text-xl font-extrabold">{n}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {list.length === 0 && (
            <StateBlock
              kind="empty"
              title={t.projectsEmpty}
              text={t.overviewEmptyText}
              action={
                <Button size="sm" asChild>
                  <Link to="/client/projects">{t.overviewEmptyCta}</Link>
                </Button>
              }
            />
          )}
          {recent.length > 0 && (
            <section aria-labelledby="recent-projects" className="grid gap-5">
              <div className="flex items-end justify-between gap-4">
                <h2 id="recent-projects" className="font-display text-2xl font-extrabold tracking-[-0.5px]">
                  {t.recentTitle}
                </h2>
                <Link to="/client/projects" className="font-semibold underline underline-offset-4">
                  {t.viewAll}
                </Link>
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                {recent.map((p) => (
                  <ProjectRow key={p.id} project={p} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
