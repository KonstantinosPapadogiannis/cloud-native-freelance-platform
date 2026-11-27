import { useCallback, useEffect, useState } from 'react';

/** This close to the top of the page nothing counts as scrolled away. */
const TOP_ZONE = 80;
/** Travel in one direction before reacting, so a jittery trackpad does not make the widget flicker. */
const TRAVEL = 10;

/** Clamped: the rubber-band bounce past either end of the page is not a change of direction. */
function position() {
  const room = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  return Math.min(Math.max(window.scrollY, 0), room);
}

/**
 * True once the visitor scrolls down the page, false again as soon as they scroll up, reach the top or move to
 * another `page`. The returned function sets it back to false.
 */
export function useScrolledAway(page: string) {
  const [away, setAway] = useState(false);
  const reveal = useCallback(() => setAway(false), []);

  useEffect(() => {
    let last = position();
    let travel = 0;
    const onScroll = () => {
      const y = position();
      const step = y - last;
      if (step === 0) return;
      last = y;
      travel = step > 0 === travel > 0 ? travel + step : step;
      if (y <= TOP_ZONE) setAway(false);
      else if (Math.abs(travel) >= TRAVEL) setAway(travel > 0);
    };
    // Content that arrives or collapses moves the scroll position by itself: that is not the visitor scrolling.
    const resync = () => {
      last = position();
      travel = 0;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resync);
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resync);
    sizes?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', resync);
      sizes?.disconnect();
    };
  }, []);

  useEffect(reveal, [page, reveal]);

  return [away, reveal] as const;
}
