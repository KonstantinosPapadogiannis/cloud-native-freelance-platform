import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { motion, useReducedMotion, useTransform, type MotionValue } from 'framer-motion';
import el from '@/i18n/el';
import type { PortfolioItem } from '@/api/types';
import { useScrollProgress } from '@/hooks/useScrollProgress';
import { PauseButton } from './PauseButton';
import { WorkCard } from './WorkCard';

/** A slide that arrives low and crooked, like a card being dealt, and straightens as the page scrolls. */
function DealtSlide({ index, scroll, children }: { index: number; scroll: MotionValue<number>; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const place = Math.min(index, 3);
  const range = [place * 0.12, 0.64 + place * 0.12];
  const y = useTransform(scroll, range, [48, 0]);
  const rotate = useTransform(scroll, range, [place % 2 ? 5 : -5, 0]);
  return (
    <motion.li
      style={reduced ? undefined : { y, rotate }}
      className="w-[78%] shrink-0 snap-start sm:w-[calc(50%-10px)] lg:w-[calc(25%-15px)]"
    >
      {children}
    </motion.li>
  );
}

/** Scroll-snap slideshow of portfolio work. It drifts forward on its own until hovered, focused or touched. */
export function WorkCarousel({ items }: { items: PortfolioItem[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const reduced = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const arrival = useScrollProgress(frame, ['start end', 'start 0.55']);

  const move = useCallback((dir: 1 | -1) => {
    const node = track.current;
    if (!node) return;
    const card = node.firstElementChild as HTMLElement | null;
    const step = (card?.offsetWidth ?? 300) + 20;
    const atEnd = node.scrollLeft + node.clientWidth >= node.scrollWidth - 8;
    if (dir === 1 && atEnd) node.scrollTo({ left: 0, behavior: 'smooth' });
    else if (dir === -1 && node.scrollLeft <= 8) return;
    else node.scrollBy({ left: dir * step, behavior: 'smooth' });
  }, []);

  const syncStart = useCallback(() => {
    setAtStart((track.current?.scrollLeft ?? 0) <= 8);
  }, []);

  useEffect(() => {
    if (held || stopped || reduced || items.length < 2) return;
    const id = window.setInterval(() => move(1), 4000);
    return () => window.clearInterval(id);
  }, [held, stopped, reduced, items.length, move]);

  return (
    <div
      ref={frame}
      className="relative"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
      onTouchStart={() => setHeld(true)}
    >
      <ul
        ref={track}
        onScroll={syncStart}
        className="-mx-4 flex snap-x snap-mandatory list-none gap-5 overflow-x-auto scroll-smooth scroll-px-4 px-4 md:scroll-px-16 pb-16 pt-4 -mb-12 -mt-4 [scrollbar-width:none] md:-mx-16 md:px-16 [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => (
          <DealtSlide key={item.id} index={items.indexOf(item)} scroll={arrival}>
            <WorkCard item={item} />
          </DealtSlide>
        ))}
      </ul>
      {items.length > 1 ? (
        <div className="relative mt-2 flex justify-end gap-2">
          <PauseButton paused={stopped} onToggle={() => setStopped((s) => !s)} className="size-11" />
          {([-1, 1] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-label={d < 0 ? el.landing.previousSlide : el.landing.nextSlide}
              onClick={() => move(d)}
              disabled={d < 0 && atStart}
              className="flex size-11 items-center justify-center rounded-full bg-surface shadow-hairline transition-colors hover:bg-lime hover:text-on-lime focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-40 disabled:hover:bg-surface disabled:hover:text-inherit"
            >
              {d < 0 ? <ChevronLeft aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
