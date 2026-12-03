import { useState } from 'react';
import { getNotificationSettings, saveNotificationSettings } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import el from '@/i18n/el';
import { cn } from '@/lib/utils';
import { Feedback } from '@/components/app/Feedback';
import { Panel } from '@/components/app/Panel';
import { RetryNotice } from '@/components/app/RetryNotice';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.app.emailSettings;

/** Emails about unread messages. The switch saves by itself and goes back if saving fails. */
export function ChatEmailSetting() {
  const { data, error, loading, retry } = useAsync(getNotificationSettings, []);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const on = chosen ?? data?.chatEmail ?? false;

  const toggle = async () => {
    if (busy) return;
    const next = !on;
    setChosen(next);
    setFailed(false);
    setBusy(true);
    try {
      await saveNotificationSettings({ chatEmail: next });
    } catch {
      setChosen(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel>
      <h2 className="mb-4 font-display text-2xl font-extrabold tracking-[-0.5px]">{t.title}</h2>
      {error ? (
        <RetryNotice text={t.loadError} onRetry={retry} />
      ) : loading || !data ? (
        <div role="status" aria-label={t.loading}>
          <Skeleton className="h-14 rounded-2xl" />
        </div>
      ) : (
        <>
          <div className="flex items-start gap-6">
            <div>
              <p className="font-semibold">{t.chat}</p>
              <p id="chat-email-hint" className="max-w-md text-sm text-ink-2">
                {t.chatHint}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={t.chatSwitch}
              aria-describedby="chat-email-hint"
              aria-busy={busy}
              onClick={toggle}
              className={cn(
                'relative ml-auto h-[30px] w-[52px] shrink-0 cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
                on ? 'bg-solid' : 'shadow-[inset_0_0_0_2px_var(--ink-3)]',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-1 top-1 size-[22px] rounded-full transition-transform motion-reduce:transition-none',
                  on ? 'translate-x-[22px] bg-on-solid-accent' : 'bg-ink-3',
                )}
              />
            </button>
          </div>
          <Feedback message={failed ? { tone: 'error', text: t.saveError } : null} className="mt-4" />
        </>
      )}
    </Panel>
  );
}
