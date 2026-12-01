import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

export type OrbState = 'idle' | 'thinking' | 'typing' | 'error';

/** Decorative status light of the assistant. Static under reduced motion. */
export function AuroraOrb({ state, size = 28 }: { state: OrbState; size?: number }) {
  const reduced = usePrefersReducedMotion();
  return (
    <span
      aria-hidden="true"
      className="orb"
      data-state={state}
      data-motion={reduced ? 'static' : 'live'}
      style={{ ['--orb-size' as string]: `${size}px` }}
    />
  );
}
