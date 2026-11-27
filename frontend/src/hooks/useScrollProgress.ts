import type { RefObject } from 'react';
import { useScroll, useSpring } from 'framer-motion';

type Offset = NonNullable<Parameters<typeof useScroll>[0]>['offset'];

/** Smoothed 0 → 1 progress of an element travelling through the viewport. The ref must be mounted. */
export function useScrollProgress(ref: RefObject<HTMLElement | null>, offset: Offset) {
  const { scrollYProgress } = useScroll({ target: ref, offset });
  return useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
}
