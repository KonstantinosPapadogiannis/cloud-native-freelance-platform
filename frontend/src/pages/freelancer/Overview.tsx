import { useEffect } from 'react';
import el from '@/i18n/el';
import { getFreelancerStats } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { formatEuro, formatRating } from '@/lib/format';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { AppHead } from '@/components/app/Panel';
import { StatCard } from '@/components/app/StatCard';
import { StateBlock } from '@/components/public/StateBlock';
import { Skeleton } from '@/components/ui/skeleton';
import { useGreeting } from '@/hooks/useGreeting';

export default function Overview() {
  const greeting = useGreeting();
  const { data, error, loading, retry, updatedAt } = useAsync(getFreelancerStats, [], { refreshMs: 30_000 });
  const t = el.app.freelancer;
  useEffect(() => {
    document.title = `${t.nav.overview} · ErgoHub`;
  }, [t.nav.overview]);

  return (
    <>
      <AppHead title={greeting} lead={t.overviewTitle}>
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
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            tone="night"
            label={t.stats.earnings}
            value={formatEuro(data.totalEarnings) || '0 €'}
            to="/freelancer/work"
          />
          <StatCard tone="lime" label={t.stats.active} value={data.activeProjects} to="/freelancer/work" />
          <StatCard label={t.stats.completed} value={data.completedProjects} to="/freelancer/work" />
          <StatCard label={t.stats.pending} value={data.pendingApplications} to="/freelancer/applications" />
          <StatCard
            label={t.stats.success}
            value={data.successRate == null ? '–' : `${Math.round(data.successRate * 100)}%`}
            to="/freelancer/applications"
          />
          <StatCard
            to="/freelancer/profile"
            label={t.stats.rating}
            value={data.averageRating == null ? '–' : formatRating(data.averageRating)}
            note={data.reviewCount > 0 ? t.stats.reviews(data.reviewCount) : t.stats.noRating}
          />
        </div>
      )}
    </>
  );
}
