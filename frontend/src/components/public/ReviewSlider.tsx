import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import el from '@/i18n/el';
import type { FeaturedReview } from '@/api/types';
import { useAutoplay } from '@/hooks/useAutoplay';
import { Avatar } from './Avatar';
import { Dots } from './Dots';
import { PauseButton } from './PauseButton';
import { Stars } from './Stars';

/** One written review at a time, cross-fading on a timer. Hover or focus holds it still. */
export function ReviewSlider({ reviews }: { reviews: FeaturedReview[] }) {
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [i, setI] = useAutoplay(reviews.length, 6000, held || stopped);
  const r = reviews[i];
  if (!r) return null;
  const step = (d: number) => setI((i + d + reviews.length) % reviews.length);

  return (
    <div
      className="relative overflow-hidden rounded-[28px] bg-night p-8 text-night-ink md:p-14"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
    >
      <span aria-hidden="true" className="pointer-events-none absolute right-8 top-0 font-display text-[220px] leading-none text-lime/15">
        “
      </span>
      <div className="relative min-h-[260px] md:min-h-[220px]" aria-live={held || stopped ? 'polite' : 'off'}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.figure
            key={r.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="m-0"
          >
            <Stars rating={r.rating} className="text-xl [&_.text-brand]:text-lime" />
            <blockquote className="mt-4 max-w-[900px] font-display text-[clamp(22px,3vw,38px)] font-bold leading-snug tracking-[-0.5px]">
              {r.comment}
            </blockquote>
            <figcaption className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
              <span className="flex items-center gap-3">
                <Avatar name={r.authorName} src={r.authorAvatarUrl} className="size-11" />
                <b className="font-semibold">{r.authorName}</b>
              </span>
              <Link
                to={`/freelancers/${encodeURIComponent(r.freelancerUsername)}`}
                className="flex items-center gap-3 rounded-full bg-night-2 py-1.5 pl-1.5 pr-4 transition-colors hover:bg-lime hover:text-on-lime focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Avatar name={r.freelancerName} src={r.freelancerAvatarUrl} className="size-9" />
                <span className="text-sm">
                  <b className="block font-semibold">{r.freelancerName}</b>
                  {r.freelancerTitle && <small className="opacity-70">{r.freelancerTitle}</small>}
                </span>
              </Link>
            </figcaption>
          </motion.figure>
        </AnimatePresence>
      </div>
      {reviews.length > 1 && (
        <div className="relative mt-8 flex items-center justify-between">
          <div className="[&_button>span]:bg-night-ink-2/40 [&_button[aria-current=true]>span]:bg-lime">
            <Dots count={reviews.length} active={i} onSelect={setI} />
          </div>
          <div className="flex gap-2">
            <PauseButton paused={stopped} onToggle={() => setStopped((s) => !s)} className="bg-night-2 text-night-ink shadow-none hover:text-on-lime" />
            {[-1, 1].map((d) => (
              <button
                key={d}
                type="button"
                aria-label={d < 0 ? el.landing.previousSlide : el.landing.nextSlide}
                onClick={() => step(d)}
                className="flex size-10 items-center justify-center rounded-full bg-night-2 transition-colors hover:bg-lime hover:text-on-lime focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                {d < 0 ? <ChevronLeft aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
