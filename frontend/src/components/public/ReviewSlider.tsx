import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import el from '@/i18n/el';
import type { FeaturedReview } from '@/api/types';
import { useAutoplay } from '@/hooks/useAutoplay';
import { Avatar } from './Avatar';
import { Dots } from './Dots';
import { PauseButton } from './PauseButton';
import { Stars } from './Stars';

const SLIDE_MS = 5000;

const slide = {
  enter: (d: number) => ({ opacity: 0, x: `${d * 60}%`, rotate: d * 3 }),
  centre: { opacity: 1, x: '0%', rotate: 0 },
  leave: (d: number) => ({ opacity: 0, x: `${d * -60}%`, rotate: d * -3 }),
};

/**
 * One written review at a time, sliding on a timer that runs only while the panel is on screen.
 * Keyboard focus holds it still, the pause button stops it; a resting mouse pointer does neither.
 */
export function ReviewSlider({ reviews }: { reviews: FeaturedReview[] }) {
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [direction, setDirection] = useState(1);
  const panel = useRef<HTMLDivElement>(null);
  const visible = useInView(panel, { amount: 0.6, initial: true });
  const reduced = useReducedMotion();
  const [i, setI] = useAutoplay(reviews.length, SLIDE_MS, held || stopped || !visible);
  const r = reviews[i];
  if (!r) return null;
  const playing = reviews.length > 1 && visible && !held && !stopped && !reduced;
  const show = (next: number, d: number) => {
    setDirection(d);
    setI((next + reviews.length) % reviews.length);
  };
  const step = (d: number) => show(i + d, d);

  return (
    <div
      ref={panel}
      className="relative overflow-hidden rounded-[28px] bg-night p-8 text-night-ink md:p-14"
      onFocusCapture={(e) => setHeld(e.target.matches(':focus-visible'))}
      onBlurCapture={() => setHeld(false)}
    >
      <span aria-hidden="true" className="pointer-events-none absolute right-8 top-0 font-display text-[220px] leading-none text-lime/15">
        “
      </span>
      <div className="relative min-h-[260px] md:min-h-[220px]" aria-live={held || stopped ? 'polite' : 'off'}>
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.figure
            key={r.id}
            custom={direction}
            variants={slide}
            initial="enter"
            animate="centre"
            exit="leave"
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={() => setDirection(1)}
            drag={reviews.length > 1 ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.35}
            onDragEnd={(_, { offset }) => Math.abs(offset.x) > 60 && step(offset.x < 0 ? 1 : -1)}
            className="m-0 w-full"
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
        <div className="relative mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="[&_button>span]:bg-night-ink-2/40 [&_button[aria-current=true]>span]:bg-lime">
            <Dots count={reviews.length} active={i} onSelect={(n) => show(n, n < i ? -1 : 1)} />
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
      {playing && (
        <span
          key={r.id}
          aria-hidden="true"
          className="slide-timer absolute inset-x-0 bottom-0 h-1.5 origin-left bg-lime text-on-lime"
          style={{ animationDuration: `${SLIDE_MS}ms` }}
        />
      )}
    </div>
  );
}
