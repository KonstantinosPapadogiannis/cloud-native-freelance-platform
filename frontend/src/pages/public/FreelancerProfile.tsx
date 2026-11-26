import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import el from '@/i18n/el';
import { getFreelancer } from '@/api/public';
import type { PortfolioItem } from '@/api/types';
import { useAsync } from '@/hooks/useAsync';
import { formatRating } from '@/lib/format';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar } from '@/components/public/Avatar';
import { Cover } from '@/components/public/Cover';
import { StateBlock } from '@/components/public/StateBlock';
import { Stars } from '@/components/public/Stars';
import { mediaUrl } from '@/lib/media';

function Lightbox({ items, index, onIndex, onClose }: { items: PortfolioItem[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const item = items[index];
  const go = useCallback((d: number) => onIndex((index + d + items.length) % items.length), [index, items.length, onIndex]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose]);
  const url = mediaUrl(item.imageUrl);
  return (
    <div role="dialog" aria-modal="true" aria-label={el.profile.lightboxLabel} className="fixed inset-0 z-50 grid place-items-center bg-night/90 p-4">
      <div className="max-h-full w-full max-w-4xl">
        {url && <img src={url} alt={item.title} className="max-h-[75vh] w-full rounded-[20px] object-contain" />}
        <p className="mt-3 text-center font-semibold text-white">{item.title}</p>
        {item.description && <p className="text-center text-sm text-night-ink">{item.description}</p>}
        <div className="mt-4 flex justify-center gap-3">
          <Button variant="outline" size="sm" className="border-white text-white hover:bg-white/10 hover:text-white" onClick={() => go(-1)}>{el.profile.lightboxPrevious}</Button>
          <Button variant="outline" size="sm" className="border-white text-white hover:bg-white/10 hover:text-white" onClick={() => go(1)}>{el.profile.lightboxNext}</Button>
          <Button size="sm" className="bg-lime text-ink hover:bg-lime/90" autoFocus onClick={onClose}>{el.profile.lightboxClose}</Button>
        </div>
      </div>
    </div>
  );
}

export default function FreelancerProfile() {
  const { username = '' } = useParams();
  const { data, error, loading, retry } = useAsync(() => getFreelancer(username), [username]);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    document.title = data ? `${data.displayName} · ErgoHub` : 'ErgoHub';
  }, [data]);

  const notFound = error?.status === 404;
  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1600px] px-4 pb-16 pt-8 md:px-16">
        <Link to="/talent" className="text-sm font-medium text-ink-2 underline underline-offset-2">
          ← {el.profile.back}
        </Link>
        {notFound ? (
          <StateBlock
            kind="empty"
            className="mt-6"
            title={el.profile.notFoundTitle}
            text={el.profile.notFoundText}
            action={<Button variant="outline" size="sm" asChild><Link to="/talent">{el.profile.notFoundLink}</Link></Button>}
          />
        ) : error ? (
          <StateBlock kind="error" className="mt-6" error={error} onRetry={retry} />
        ) : loading || !data ? (
          <Skeleton className="mt-6 h-64 rounded-[22px]" />
        ) : (
          <>
            <header className="mt-6 flex flex-wrap items-center gap-5">
              <Avatar name={data.displayName} src={data.avatarUrl} className="size-20 text-2xl" />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[clamp(36px,5vw,64px)] font-extrabold leading-none tracking-[-0.04em]">{data.displayName}</h1>
                <p className="mt-2 text-lg text-ink-2">{[data.title, data.city].filter(Boolean).join(' · ')}</p>
                <p className="mt-2 flex items-center gap-2 text-sm">
                  {data.reviewCount > 0 && data.averageRating != null ? (
                    <>
                      <Stars rating={data.averageRating} />
                      <span>{formatRating(data.averageRating)} · {el.profile.reviewCount(data.reviewCount)}</span>
                    </>
                  ) : (
                    <span className="text-ink-3">{el.profile.noReviewsYet}</span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-4">
                {data.hourlyRate != null && <b className="font-display text-3xl font-extrabold">{el.cards.perHour(data.hourlyRate)}</b>}
                <Button asChild><Link to="/login">{el.profile.contactGuest}</Link></Button>
              </div>
            </header>

            <section className="mt-12" aria-labelledby="pf-work">
              <h2 id="pf-work" className="mb-5 font-display text-4xl font-extrabold tracking-[-1.5px]">{el.profile.portfolio}</h2>
              {data.portfolio.length === 0 ? (
                <StateBlock kind="empty" title={el.profile.portfolio} text={el.profile.portfolioEmpty} />
              ) : (
                <ul className="grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
                  {data.portfolio.map((w, i) => (
                    <li key={w.id}>
                      <button
                        type="button"
                        onClick={() => setOpen(i)}
                        aria-label={w.title}
                        className="block w-full overflow-hidden rounded-[20px] bg-surface p-0 text-left outline-none transition-shadow hover:shadow-float focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        <Cover src={w.imageUrl} alt="" fallbackText={w.title.slice(0, 1)} className="h-[240px]" />
                        <div className="p-4">
                          <b className="block font-semibold">{w.title}</b>
                          {w.tags.length > 0 && (
                            <span className="mt-2 flex flex-wrap gap-1.5">
                              {w.tags.slice(0, 3).map((t) => (
                                <span key={t} className="rounded-full bg-bg px-2.5 py-1 text-xs">{t}</span>
                              ))}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="mt-12 grid gap-10 lg:grid-cols-[1.2fr_.8fr]">
              <section aria-labelledby="pf-about">
                <h2 id="pf-about" className="mb-4 font-display text-3xl font-extrabold tracking-[-1px]">{el.profile.about}</h2>
                {data.bio && <p className="max-w-prose whitespace-pre-line text-ink-2">{data.bio}</p>}
                {data.skills.length > 0 && (
                  <>
                    <h3 className="mb-3 mt-8 font-semibold">{el.profile.skills}</h3>
                    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                      {data.skills.map((s) => (
                        <li key={s} className="rounded-full bg-surface px-3.5 py-2 text-sm shadow-hairline">{s}</li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
              <section aria-labelledby="pf-reviews">
                <h2 id="pf-reviews" className="mb-4 font-display text-3xl font-extrabold tracking-[-1px]">{el.profile.reviews}</h2>
                {data.reviews.length === 0 ? (
                  <p className="text-ink-2">{el.profile.reviewsEmpty}</p>
                ) : (
                  <ul className="m-0 grid list-none gap-3 p-0">
                    {data.reviews.map((r) => (
                      <li key={r.id} className="rounded-[18px] bg-surface p-4 shadow-hairline">
                        <div className="flex items-center justify-between"><b>{r.authorName}</b><Stars rating={r.rating} /></div>
                        {r.comment && <p className="mt-2 text-ink-2">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            {open != null && <Lightbox items={data.portfolio} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
          </>
        )}
      </div>
    </PublicLayout>
  );
}
