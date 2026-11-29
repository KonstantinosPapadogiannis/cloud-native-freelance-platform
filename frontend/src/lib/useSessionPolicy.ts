import { useEffect, useState } from 'react';
import { getSessionPolicy } from '@/api/session';

/** Minutes without activity after which the server ends a session. Null while loading or when unreadable. */
export function useIdleLimit(): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    getSessionPolicy()
      .then((policy) => {
        const value = policy?.idleTimeoutMinutes;
        if (live && typeof value === 'number' && value > 0) setMinutes(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return minutes;
}
