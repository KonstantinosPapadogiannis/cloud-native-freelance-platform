import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import el from '@/i18n/el';
import type { PortfolioItem } from '@/api/types';
import { PauseButton } from './PauseButton';
import { WorkCard } from './WorkCard';

/** Scroll-snap slideshow of portfolio work. It drifts forward on its own until hovered, focused or touched. */
export function WorkCarousel({ items }: { items: PortfolioItem[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(false);
  const reduced = useReducedMotion();

  const move = useCallback((dir: 1 | -1) => {
    const node = track.current;
    if (!node) return;
    const card = node.firstElementChild as HTMLElement | null;
    const step = (card?.offsetWidth ?? 300) + 20;
    const atEnd = node.scrollLeft + node.clientWidth >= node.scrollWidth - 8;
    if (dir === 1 && atEnd) node.scrollTo({ left: 0, behavior: 'smooth' });
    else if (dir === -1 && node.scrollLeft <= 8) node.scrollTo({ left: node.scrollWidth, behavior: 'smooth' });
    else node.scrollBy({ left: dir * step, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (held || stopped || reduced || items.length < 2) return;
    const id = window.setInterval(() => move(1), 4000);
    return () => window.clearInterval(id);
  }, [held, stopped, reduced, items.length, move]);

  return (
    <div
      className="relative"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
      onTouchStart={() => setHeld(true)}
    >
      <ul
        ref={track}
        className="-mx-4 flex snap-x snap-mandatory list-none gap-5 overflow-x-auto scroll-smooth px-4 pb-4 [scrollbar-width:none] md:-mx-16 md:px-16 [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => (
          <li key={item.id} className="w-[78%] shrink-0 snap-start sm:w-[calc(50%-10px)] lg:w-[calc(25%-15px)]">
            <WorkCard item={item} />
          </li>
        ))}
      </ul>
      {items.length > 1 ? (
        <div className="mt-2 flex justify-end gap-2">
          <PauseButton paused={stopped} onToggle={() => setStopped((s) => !s)} className="size-11" />
          {([-1, 1] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-label={d < 0 ? el.landing.previousSlide : el.landing.nextSlide}
              onClick={() => move(d)}
              className="flex size-11 items-center justify-center rounded-full bg-surface shadow-hairline transition-colors hover:bg-lime hover:text-on-lime focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              {d < 0 ? <ChevronLeft aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
