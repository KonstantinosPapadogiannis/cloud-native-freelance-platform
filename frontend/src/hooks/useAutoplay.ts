import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * Index that advances every `ms` while `count > 1` and nothing holds it still.
 * Stays put for visitors who prefer reduced motion; they use the controls instead.
 */
export function useAutoplay(count: number, ms: number, paused: boolean) {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (count < 2 || paused || reduced) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), ms);
    return () => window.clearInterval(id);
  }, [count, ms, paused, reduced, index]);

  return [count === 0 ? 0 : index % count, setIndex] as const;
}
