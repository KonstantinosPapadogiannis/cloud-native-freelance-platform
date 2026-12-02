import { useRef } from 'react';
import { AlertDialog } from 'radix-ui';
import el from '@/i18n/el';
import { useIdleSession } from '@/hooks/useIdleSession';
import { Button } from '@/components/ui/button';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Warns before an idle sign-out. Only "stay" keeps the session (Escape counts as staying); general activity
 * behind the dialog does not. The countdown is a timer, so screen readers announce the title and the
 * description once instead of every second.
 */
export function IdleSessionGuard() {
  const { warning, secondsLeft, stay, signOut } = useIdleSession();
  const stayButton = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog.Root open={warning} onOpenChange={(open) => !open && void stay()}>
      <AlertDialog.Portal>
        {/* data-slot keeps the page-root rule (min-height: 100dvh) off these portaled nodes. */}
        <AlertDialog.Overlay data-ui="v2" data-slot="idle-session-overlay" className="fixed inset-0 z-50 bg-black/50" />
        <AlertDialog.Content
          data-ui="v2"
          data-slot="idle-session-content"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            stayButton.current?.focus();
          }}
          className="fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border bg-background p-6 shadow-lg"
        >
          <AlertDialog.Title className="text-lg font-semibold">{el.session.warningTitle}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-ink-3">{el.session.warningBody}</AlertDialog.Description>
          <p role="timer" className="text-3xl font-semibold tabular-nums">
            {clock(secondsLeft)}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={signOut}>
              {el.session.signOut}
            </Button>
            <Button ref={stayButton} onClick={() => void stay()}>
              {el.session.stay}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
