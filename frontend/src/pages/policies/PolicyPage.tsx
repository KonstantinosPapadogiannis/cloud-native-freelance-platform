import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { getPolicyVersion, getPolicyVersions, type PolicyVersionSummary } from '@/api/policies';
import el from '@/i18n/el';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHead } from '@/components/public/PageHead';
import { StateBlock } from '@/components/public/StateBlock';
import { PolicyBody } from './PolicyBody';

const t = el.policies;

/** The version in force, or the next one to take effect while none is. `history` is newest first. */
function defaultVersion(history: PolicyVersionSummary[]): number {
  const current = history.find((v) => v.current);
  if (current) return current.version;
  const soonest = [...history].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom) || a.version - b.version);
  return soonest[0].version;
}

async function load(slug: string, version: string | undefined) {
  const history = await getPolicyVersions(slug);
  const doc = await getPolicyVersion(slug, version ?? defaultVersion(history));
  return { history, doc };
}

function statusOf(v: PolicyVersionSummary): string {
  if (v.current) return t.current;
  return v.upcoming ? t.upcoming : t.past;
}

export default function PolicyPage() {
  const { slug = '', version } = useParams();
  const { hash, key } = useLocation();
  const { data, error, loading, retry } = useAsync(() => load(slug, version), [slug, version]);
  const doc = loading ? null : (data?.doc ?? null);
  const title = doc?.title;

  useEffect(() => {
    document.title = `${title ?? t.title} · ErgoHub`;
  }, [title]);

  // The browser cannot follow the address to a clause that was not on the page yet.
  useEffect(() => {
    if (doc && hash) document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start' });
    // `key` changes when the same clause link is followed again.
  }, [doc, hash, key]);

  const back = (
    <Button asChild variant="outline" size="sm">
      <Link to="/policies">{t.back}</Link>
    </Button>
  );

  return (
    <PublicLayout>
      {doc && (
        <PageHead title={doc.title}>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-ink-2">
            <span>{t.versionNumber(doc.version)}</span>
            {data?.history.some((v) => v.current && v.version === doc.version) ? (
              <span>{t.inForceSince(formatDate(doc.effectiveFrom))}</span>
            ) : (
              <span>{t.effectiveFrom(formatDate(doc.effectiveFrom))}</span>
            )}
          </div>
        </PageHead>
      )}
      <div className="mx-auto grid max-w-[1600px] gap-5 px-4 pb-16 md:px-16" aria-busy={loading}>
        {error ? (
          <StateBlock
            kind="error"
            title={error.status === 404 ? t.notFound : undefined}
            error={error}
            onRetry={retry}
            action={back}
            className="mt-10"
          />
        ) : !doc || !data ? (
          <Skeleton className="mt-10 h-96 rounded-[20px]" />
        ) : (
          <>
            {doc.upcoming && (
              <p role="note" className="m-0 w-fit rounded-2xl bg-lime px-5 py-3 font-medium text-on-lime">
                {t.upcomingNotice(formatDate(doc.effectiveFrom))}
              </p>
            )}
            {doc.legalReview === 'pending' && (
              <p role="note" className="m-0 rounded-2xl bg-surface px-5 py-3 font-medium shadow-hairline">
                {t.draftNotice}
              </p>
            )}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
              <article className="min-w-0 rounded-[20px] bg-surface p-6 shadow-hairline md:p-8">
                <PolicyBody body={doc.body} />
              </article>
              <aside className="grid gap-4 rounded-[20px] bg-surface p-6 shadow-hairline">
                <h2 id="policy-history" className="m-0 font-display text-xl font-extrabold">
                  {t.history}
                </h2>
                <ul aria-labelledby="policy-history" className="m-0 grid list-none gap-4 p-0">
                  {data.history.map((v) => (
                    <li key={v.version} className="grid gap-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/policies/${slug}/v/${v.version}`}
                          aria-current={v.version === doc.version ? 'page' : undefined}
                          className="font-semibold underline underline-offset-2"
                        >
                          {t.versionNumber(v.version)}
                        </Link>
                        <Badge variant="outline">{statusOf(v)}</Badge>
                      </div>
                      <span className="text-ink-2">{t.effectiveFrom(formatDate(v.effectiveFrom))}</span>
                      <span className="text-ink-2">{v.changeSummary}</span>
                    </li>
                  ))}
                </ul>
                <div>{back}</div>
              </aside>
            </div>
          </>
        )}
      </div>
    </PublicLayout>
  );
}
