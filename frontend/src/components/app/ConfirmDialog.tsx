import { useRef, useState } from 'react';
import { AlertDialog } from 'radix-ui';
import { Feedback } from './Feedback';
import { Button } from '@/components/ui/button';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';

type ConfirmDialogProps = {
  /** The button that opens the dialog; focus returns to it when the dialog closes. */
  trigger: React.ReactElement;
  title: string;
  description: string;
  /** Verb plus object («Διαγραφή χρήστη»), never «OK». */
  confirmLabel: string;
  /** A rejection keeps the dialog open and shows its Greek message. */
  onConfirm: () => Promise<void>;
  /** Red by default; `brand` for a final step that deletes nothing, such as completing a project. */
  tone?: 'destructive' | 'brand';
};

/**
 * Asks before an action that cannot be undone. Focus opens on «Άκυρο», Esc cancels, and while the call
 * runs both buttons lock so it is sent once.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  onConfirm,
  tone = 'destructive',
}: ConfirmDialogProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // State updates are not visible to a second click fired in the same tick; the ref is.
  const running = useRef(false);

  const onOpenChange = (next: boolean) => {
    if (running.current) return;
    setOpen(next);
    if (next) setError(null);
  };

  const confirm = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      running.current = false;
      setOpen(false);
    } catch (err) {
      running.current = false;
      setError(thrownMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        {/* data-slot keeps the page-root rule (min-height: 100dvh) off these portaled nodes. */}
        <AlertDialog.Overlay
          data-ui="v2"
          data-slot="confirm-dialog-overlay"
          className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none"
        />
        <AlertDialog.Content
          data-ui="v2"
          data-slot="confirm-dialog-content"
          lang="el"
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto overscroll-contain rounded-[22px] bg-background p-6 text-ink shadow-panel duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none"
        >
          <AlertDialog.Title className="text-lg leading-snug font-semibold text-balance [overflow-wrap:anywhere]">
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-sm leading-relaxed text-ink-2">
            {description}
          </AlertDialog.Description>
          <Feedback message={error ? { tone: 'error', text: error } : null} />
          <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" size="sm" disabled={busy}>
                {el.app.cancel}
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant={tone} size="sm" disabled={busy} aria-busy={busy} onClick={confirm}>
                {confirmLabel}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
