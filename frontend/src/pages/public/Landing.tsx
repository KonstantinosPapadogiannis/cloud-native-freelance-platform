import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, useTransform, type MotionValue } from 'framer-motion';
import { SearchIcon } from 'lucide-react';
import el from '@/i18n/el';
import { getCategories, getFreelancers, getPublicStats, getRecentPortfolio, getRecentReviews } from '@/api/public';
import { useAutoplay } from '@/hooks/useAutoplay';
import { useAsync } from '@/hooks/useAsync';
import { formatRating } from '@/lib/format';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { AssistantLauncher } from '@/components/assistant/AssistantLauncher';
import { FreelancerCard, FreelancerCardSkeleton } from '@/components/public/FreelancerCard';
import { StateBlock } from '@/components/public/StateBlock';
import { Sticker } from '@/components/public/Sticker';
import { WorkCardSkeleton } from '@/components/public/WorkCard';
import { WorkCarousel } from '@/components/public/WorkCarousel';
import { ReviewSlider } from '@/components/public/ReviewSlider';
import { PauseButton } from '@/components/public/PauseButton';
import { MarkedText, Unfold } from '@/components/public/ScrollMotion';
import { useFittingText } from '@/hooks/useFittingText';
import { useScrollProgress } from '@/hooks/useScrollProgress';
import type { Category } from '@/api/types';

const enter = (delay: number, rotate: number) => ({
  initial: { opacity: 0, y: 28, rotate },
  animate: { opacity: 1, y: 0, rotate },
  transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
});

function SearchForm() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const placeholder = useFittingText(field, [el.landing.searchPlaceholder, el.landing.searchPlaceholderShort]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    navigate(text ? `/talent?${new URLSearchParams({ q: text })}` : '/talent');
  };
  return (
    <form
      role="search"
      onSubmit={submit}
      className="flex max-w-[640px] rounded-full bg-surface p-2 shadow-hairline transition-shadow focus-within:ring-[3px] focus-within:ring-ring"
    >
      <input
        ref={field}
        type="search"
        aria-label={el.landing.searchLabel}
        placeholder={placeholder}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="min-w-0 flex-1 bg-transparent px-5 text-base outline-none placeholder:text-ink-3"
      />
      <Button type="submit" className="h-11 text-base">
        <SearchIcon aria-hidden="true" className="md:hidden" />
        <span className="max-md:sr-only">{el.landing.searchButton}</span>
      </Button>
    </form>
  );
}

function HeroCards({ scroll }: { scroll: MotionValue<number> }) {
  const reduced = useReducedMotion();
  // As the hero scrolls away the two cards fan out and the sticker peels off ahead of them.
  const backY = useTransform(scroll, [0, 1], [0, -110]);
  const backX = useTransform(scroll, [0, 1], [0, -36]);
  const backRotate = useTransform(scroll, [0, 1], [0, -9]);
  const frontY = useTransform(scroll, [0, 1], [0, 60]);
  const frontX = useTransform(scroll, [0, 1], [0, 28]);
  const frontRotate = useTransform(scroll, [0, 1], [0, 8]);
  const stickerX = useTransform(scroll, [0, 1], [0, -60]);
  const stickerY = useTransform(scroll, [0, 1], [0, 100]);
  const stickerRotate = useTransform(scroll, [0, 1], [0, -14]);
  const drift = [
    { x: backX, y: backY, rotate: backRotate },
    { x: frontX, y: frontY, rotate: frontRotate },
  ];
  const { data, error, loading, retry } = useAsync(() => getFreelancers({ size: 8 }), []);
  const stats = useAsync(getPublicStats, []);
  const items = data?.items ?? [];
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [cursor] = useAutoplay(items.length, 5000, held || stopped);
  const rating = stats.data?.averageRating;
  const reviews = stats.data?.reviews ?? 0;
  const showSticker = rating != null && reviews > 0;

  if (error) return <StateBlock kind="error" error={error} onRetry={retry} />;
  if (!loading && items.length === 0) {
    return (
      <StateBlock
        kind="empty"
        title={el.landing.heroEmptyTitle}
        text={el.landing.heroEmptyText}
        action={
          <Button asChild>
            <Link to="/register">{el.landing.heroEmptyCta}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="relative mx-auto h-[440px] w-full max-w-[420px] md:h-[520px] md:max-w-none">
      {loading ? (
        <>
          <FreelancerCardSkeleton className="absolute left-2.5 top-5 w-[min(330px,80%)] -rotate-[4deg]" />
          <FreelancerCardSkeleton className="absolute right-0 top-[120px] w-[min(330px,80%)] rotate-3" />
        </>
      ) : (
        [0, 1].filter((slot) => slot < items.length).map((slot) => {
          const f = items[(cursor + slot) % items.length];
          return (
            <motion.div
              key={slot}
              data-v2={`hero-card-${slot}`}
              style={reduced ? undefined : drift[slot]}
              className={
                slot === 0
                  ? 'absolute left-2.5 top-5 z-10 w-[min(330px,80%)] focus-within:z-20 hover:z-20'
                  : 'absolute right-0 top-[120px] w-[min(330px,80%)] focus-within:z-20 hover:z-20'
              }
            >
              <motion.div
                {...enter(0.15 + slot * 0.15, slot === 0 ? -4 : 3)}
                whileHover={{ y: -6 }}
                onHoverStart={() => setHeld(true)}
                onHoverEnd={() => setHeld(false)}
                onFocusCapture={() => setHeld(true)}
                onBlurCapture={() => setHeld(false)}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={f.username}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.35, delay: slot * 0.12 }}
                  >
                    <FreelancerCard freelancer={f} />
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            </motion.div>
          );
        })
      )}
      {items.length > 1 && (
        <PauseButton paused={stopped} onToggle={() => setStopped((s) => !s)} className="absolute bottom-0 right-0 z-30" />
      )}
      {showSticker && (
        <motion.div
          data-v2="sticker"
          style={reduced ? undefined : { x: stickerX, y: stickerY, rotate: stickerRotate }}
          className="absolute bottom-5 left-[150px] z-30 max-md:left-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 1.6, rotate: 10 }}
            animate={{ opacity: 1, scale: 1, rotate: -3 }}
            transition={{ type: 'spring', stiffness: 260, damping: 17, delay: 0.75 }}
          >
            <Sticker className="rotate-0">
              {el.landing.stickerLabel(formatRating(rating), reviews)}
            </Sticker>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}

function Categories({ items }: { items: Category[] }) {
  const visible = items.slice(0, 4);
  if (visible.length === 0) return null;
  return (
    <ul aria-label={el.landing.categoriesLabel} className="mt-[18px] flex list-none p-0 flex-wrap gap-2.5">
      {visible.map((c) => (
        <li key={c.slug}>
          <Link
            to={`/talent?${new URLSearchParams({ category: c.slug })}`}
            className="block rounded-full bg-surface px-3.5 py-2 text-sm leading-[17px] transition-colors hover:bg-lime hover:text-on-lime focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {c.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RecentWork() {
  const { data, error, loading, retry } = useAsync(() => getRecentPortfolio(12), []);
  return (
    <section aria-labelledby="recent-work" className="mx-auto max-w-[1600px] px-4 pb-16 md:px-16">
      <h2
        id="recent-work"
        className="mb-6 flex flex-col items-start gap-1 font-display text-[clamp(30px,4vw,44px)] font-extrabold tracking-[-1.5px] sm:flex-row sm:items-end sm:justify-between sm:gap-0"
      >
        <MarkedText>{el.landing.recentWork}</MarkedText>
        <Link
          to="/talent"
          className="inline-flex min-h-11 items-center font-sans text-base font-medium underline underline-offset-2 sm:min-h-0 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {el.landing.seeAll}
        </Link>
      </h2>
      {error ? (
        <StateBlock kind="error" error={error} onRetry={retry} />
      ) : loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <WorkCardSkeleton key={n} />
          ))}
        </div>
      ) : data && data.length > 0 ? (
        <WorkCarousel items={data} />
      ) : (
        <StateBlock kind="empty" title={el.landing.recentWork} text={el.landing.recentEmpty} />
      )}
    </section>
  );
}

function Reviews() {
  const { data } = useAsync(() => getRecentReviews(8), []);
  if (!data || data.length === 0) return null;
  return (
    <section aria-label={el.landing.reviewsLabel} className="mx-auto max-w-[1600px] px-4 pb-16 md:px-16">
      <h2 className="mb-6 font-display text-[clamp(30px,4vw,44px)] font-extrabold tracking-[-1.5px]">
        <MarkedText>{el.landing.reviewsTitle}</MarkedText>
      </h2>
      <Unfold>
        <ReviewSlider reviews={data} />
      </Unfold>
    </section>
  );
}

export default function Landing() {
  useEffect(() => {
    document.title = el.landing.documentTitle;
  }, []);
  const hero = useRef<HTMLDivElement>(null);
  const heroScroll = useScrollProgress(hero, ['start start', 'end start']);
  const categories = useAsync(getCategories, []);
  const active = (categories.data ?? []).filter((c) => c.freelancerCount > 0);
  return (
    <PublicLayout>
      <div ref={hero} className="mx-auto grid overflow-x-clip max-w-[1600px] grid-cols-1 gap-10 px-4 pb-14 pt-10 md:px-16 lg:grid-cols-[1.15fr_.85fr]">
        <div>
          <h1 className="font-display text-[clamp(48px,8.5vw,104px)] font-extrabold leading-[0.92] tracking-[-0.04em]">
            {el.landing.titleBefore}{' '}
            <em className="hero-mark inline-block font-[family-name:inherit] tracking-[inherit] -rotate-2 rounded-3xl px-[18px] not-italic">
              {el.landing.titleHighlight}
            </em>{' '}
            {el.landing.titleAfter}
          </h1>
          <p className="my-7 max-w-[560px] text-xl leading-normal text-ink-2">{el.landing.lead}</p>
          <SearchForm />
          <Categories items={active} />
        </div>
        <HeroCards scroll={heroScroll} />
      </div>
      <RecentWork />
      <Reviews />
      <AssistantLauncher />
    </PublicLayout>
  );
}
