import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getPolicies } from '@/api/policies';
import el from '@/i18n/el';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHead } from '@/components/public/PageHead';
import { StateBlock } from '@/components/public/StateBlock';

const t = el.policies;

export default function PoliciesIndex() {
  const { data, error, loading, retry } = useAsync(getPolicies, []);
  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);

  return (
    <PublicLayout>
      <PageHead title={t.title} lead={t.lead} />
      <section className="mx-auto max-w-[1600px] px-4 pb-16 md:px-16" aria-busy={loading}>
        {error ? (
          <StateBlock kind="error" error={error} onRetry={retry} />
        ) : loading || !data ? (
          <div className="grid gap-5 md:grid-cols-2">
            {[0, 1].map((n) => (
              <Skeleton key={n} className="h-36 rounded-[20px]" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <StateBlock kind="empty" text={t.empty} />
        ) : (
          <ul className="grid list-none grid-cols-1 gap-5 p-0 md:grid-cols-2">
            {data.map((p) => (
              <li key={p.slug} className="grid min-w-0">
                <article className="grid content-start gap-3 break-words rounded-[20px] bg-surface p-6 shadow-hairline">
                  <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">
                    <Link to={`/policies/${p.slug}`} className="underline-offset-4 hover:underline">
                      {p.title}
                    </Link>
                  </h2>
                  {p.currentVersion !== null && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-full bg-lime px-3 py-1 font-medium text-on-lime">{t.current}</span>
                      <span className="text-ink-2">{t.versionNumber(p.currentVersion)}</span>
                    </div>
                  )}
                  {p.upcomingVersion !== null && (
                    <p className="text-sm text-ink-2">
                      {t.upcomingVersion(p.upcomingVersion, formatDate(p.upcomingFrom))}
                    </p>
                  )}
                  {p.legalReview === 'pending' && <Badge variant="outline">{t.draftBadge}</Badge>}
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PublicLayout>
  );
}
