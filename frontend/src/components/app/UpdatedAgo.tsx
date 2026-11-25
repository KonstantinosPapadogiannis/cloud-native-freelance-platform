import { useEffect, useState } from 'react';
import el from '@/i18n/el';

/** Quiet «updated N seconds ago» label for live dashboards. Renders nothing before the first load. */
export function UpdatedAgo({ at }: { at: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);
  if (at === null) return null;
  const seconds = Math.max(0, Math.round((Math.max(now, at) - at) / 1000));
  return <p className="text-sm text-ink-3">{el.app.updatedAgo(seconds)}</p>;
}
