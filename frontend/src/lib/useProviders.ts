import { useEffect, useState } from 'react';
import { getProviders, type Provider } from '@/api/oauth';

/** The providers this deployment has keys for. Empty while loading or on failure: password sign-in needs none. */
export function useProviders(): Provider[] {
  const [providers, setProviders] = useState<Provider[]>([]);

  useEffect(() => {
    let live = true;
    Promise.resolve(getProviders())
      .then((list) => {
        if (live && Array.isArray(list)) setProviders(list);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return providers;
}
