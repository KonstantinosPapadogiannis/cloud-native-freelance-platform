import { useEffect, useState } from 'react';
import el from '@/i18n/el';
import type { CardState } from '@/hooks/useAssistant';

/** A write action waiting for the user. Parameters are shown in full; the buttons disable when it expires. */
export function ConfirmCard({
  action,
  onDecide,
}: {
  action: Pick<CardState, 'id' | 'title' | 'params' | 'expiresAt'> & {
    status?: CardState['status'];
    resultSummary?: string;
  };
  onDecide: (id: string, approve: boolean) => Promise<void>;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const left = Math.max(0, Math.ceil((new Date(action.expiresAt).getTime() - now) / 1000));
  const executing = action.status === 'EXECUTING';
  const s = action.status;
  const final =
    s === 'CONFIRMED' || s === 'CANCELLED' || s === 'EXPIRED' || s === 'FAILED' || s === 'UNKNOWN' ? s : null;
  const expired = left === 0 && !executing && !final;

  useEffect(() => {
    if (expired || final || executing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [expired, final, executing]);

  const decide = async (approve: boolean) => {
    setBusy(true);
    try {
      await onDecide(action.id, approve);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={action.title} className="rounded-[14px] border border-lime/40 bg-night-2 p-3">
      <h3 className="text-sm font-semibold text-white">{el.assistant.confirm.heading}</h3>
      <p className="mt-0.5 text-sm text-night-ink">{action.title}</p>
      <dl className="mt-2 space-y-1 text-xs">
        {action.params.map((p) => (
          <div key={p.label} className="flex gap-2">
            <dt className="shrink-0 text-night-ink-2">{p.label}</dt>
            <dd className="min-w-0 break-words text-night-ink">{p.value}</dd>
          </div>
        ))}
      </dl>
      <p role="status" className="mt-2 text-xs text-night-ink-2">
        {final
          ? el.assistant.confirm.status[final]
          : executing
            ? el.assistant.confirm.executing
            : expired
              ? el.assistant.confirm.expired
              : el.assistant.confirm.expiresIn(Math.floor(left / 60), left % 60)}
      </p>
      {(final === 'FAILED' || final === 'UNKNOWN') && action.resultSummary && (
        <p className="mt-1 text-xs text-night-ink">{action.resultSummary}</p>
      )}
      {!executing && !final && (
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            disabled={expired || busy}
            onClick={() => void decide(true)}
            className="rounded-full bg-lime px-4 py-2 text-sm font-semibold text-on-lime outline-none focus-visible:ring-[3px] focus-visible:ring-lime disabled:cursor-not-allowed disabled:opacity-40"
          >
            {el.assistant.confirm.approve}
          </button>
          <button
            type="button"
            disabled={expired || busy}
            onClick={() => void decide(false)}
            className="rounded-full border border-white/60 bg-transparent px-4 py-2 text-sm font-semibold text-white outline-none transition-colors hover:bg-white/15 focus-visible:ring-[3px] focus-visible:ring-lime disabled:cursor-not-allowed disabled:opacity-40"
          >
            {el.assistant.confirm.cancel}
          </button>
        </div>
      )}
    </section>
  );
}
