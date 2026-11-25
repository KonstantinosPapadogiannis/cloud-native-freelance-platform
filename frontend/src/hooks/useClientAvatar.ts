import { useEffect, useState } from 'react';
import { getClientProfile } from '@/api/app';

const EVENT = 'ergohub:client-avatar';

/** Tells every mounted header that the client's avatar changed, so it updates without a reload. */
export function publishClientAvatar(url: string | null): void {
  window.dispatchEvent(new CustomEvent<string | null>(EVENT, { detail: url }));
}

/** The signed-in client's avatar path. Stays null for other roles, while loading and when none is set. */
export function useClientAvatar(enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    getClientProfile().then(
      (p) => alive && setUrl(p.avatarUrl),
      () => undefined,
    );
    const onChange = (e: Event) => setUrl((e as CustomEvent<string | null>).detail);
    window.addEventListener(EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, onChange);
    };
  }, [enabled]);
  return url;
}
