import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Dialog } from 'radix-ui';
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

function Lightbox({ items, index, onIndex, onClose }: { items: PortfolioItem[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  // The works are not radix triggers, so remember which one to hand focus back to.
  const opener = useRef<HTMLElement | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const item = index == null ? null : items[index];
  const go = (d: number) => index != null && onIndex((index + d + items.length) % items.length);
  const url = item && mediaUrl(item.imageUrl);
  return (
    <Dialog.Root open={item != null} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay data-ui="v2" className="fixed inset-0 z-50 bg-night/90" />
        <Dialog.Content
          data-ui="v2"
          data-slot="lightbox"
          aria-describedby={undefined}
          className="on-night fixed inset-0 z-50 grid grid-cols-1 place-items-center p-4"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            opener.current = document.activeElement as HTMLElement | null;
            close.current?.focus();
          }}
          onCloseAutoFocus={(e) => { e.preventDefault(); opener.current?.focus(); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') go(1);
            if (e.key === 'ArrowLeft') go(-1);
          }}
        >
          <Dialog.Title className="sr-only">{el.profile.lightboxLabel}</Dialog.Title>
          {item && (
            // A column flexbox capped at the screen minus p-4: on a short landscape screen the image gives up height,
            // not the controls. max-h-full would not do: the grid area has no definite height to take a percentage of.
            <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col">
              {url && <img src={url} alt={item.title} className="max-h-[75vh] min-h-0 w-full rounded-[20px] object-contain" />}
              <p className="mt-3 text-center font-semibold text-white">{item.title}</p>
              {item.description && <p className="text-center text-sm text-night-ink">{item.description}</p>}
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <Button variant="outline" size="sm" className="border-white text-white hover:bg-white/10 hover:text-white" onClick={() => go(-1)}>{el.profile.lightboxPrevious}</Button>
                <Button variant="outline" size="sm" className="border-white text-white hover:bg-white/10 hover:text-white" onClick={() => go(1)}>{el.profile.lightboxNext}</Button>
                <Button ref={close} size="sm" className="bg-lime text-on-lime hover:bg-lime/90 focus-visible:ring-offset-night" onClick={onClose}>{el.profile.lightboxClose}</Button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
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
              <div className="min-w-0 flex-1 sm:basis-80">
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
              <div className="flex flex-wrap items-center gap-4">
                {data.hourlyRate != null && <b className="whitespace-nowrap font-display text-3xl font-extrabold">{el.cards.perHour(data.hourlyRate)}</b>}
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
                        className="block w-full overflow-hidden rounded-[20px] bg-surface p-0 text-left outline-none transition-shadow hover:shadow-float focus-visible:ring-[3px] focus-visible:ring-ring"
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
            <Lightbox items={data.portfolio} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
          </>
        )}
      </div>
    </PublicLayout>
  );
}
