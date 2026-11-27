import { useRef, type ReactNode } from 'react';
import { motion, useReducedMotion, useTransform } from 'framer-motion';
import { useScrollProgress } from '@/hooks/useScrollProgress';

/** A lime marker stroke that is drawn under a heading as the reader scrolls to it. */
export function MarkedText({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const progress = useScrollProgress(ref, ['start end', 'start 0.6']);
  const backgroundSize = useTransform(progress, (p) => `${p * 100}% 0.16em`);
  return (
    <motion.span
      ref={ref}
      className="box-decoration-clone bg-[linear-gradient(var(--lime),var(--lime))] bg-[position:0_100%] bg-no-repeat pb-[0.1em]"
      style={{ backgroundSize: reduced ? '100% 0.16em' : backgroundSize }}
    >
      {children}
    </motion.span>
  );
}

/** A surface that starts small and slightly crooked, then lies flat once it is fully in view. */
export function Unfold({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const progress = useScrollProgress(ref, ['start end', 'end end']);
  const scale = useTransform(progress, [0, 1], [0.84, 1]);
  const rotate = useTransform(progress, [0, 1], [-3, 0]);
  return (
    <div ref={ref}>
      <motion.div style={reduced ? undefined : { scale, rotate }}>{children}</motion.div>
    </div>
  );
}
