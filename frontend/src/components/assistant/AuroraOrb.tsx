import { useEffect, useState } from 'react';

export type OrbState = 'idle' | 'thinking' | 'typing' | 'error';

/** True when the user asked the OS for less motion. Read once and kept in sync. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)')?.matches ?? false;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let mq: MediaQueryList | undefined;
    try {
      mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return;
    }
    if (!mq?.addEventListener) return;
    const mql = mq;
    const onChange = () => setReduced(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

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
