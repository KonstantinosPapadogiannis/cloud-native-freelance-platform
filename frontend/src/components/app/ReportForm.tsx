import { useRef, useState } from 'react';
import { useFormFocus } from '@/hooks/useFormFocus';
import { FieldError } from './FieldError';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { submitReport } from '@/api/app';
import { Button } from '@/components/ui/button';
import { authField } from '@/components/public/AuthShell';
import { cn } from '@/lib/utils';

const t = el.app.tools;

/**
 * The reason for a report, filed under a project card or from a conversation. `freelancer` names the
 * conversation; `onCancel` is given when the form sits in a dialog.
 */
export function ReportForm({
  projectId,
  freelancer,
  onDone,
  onCancel,
}: {
  projectId: number;
  freelancer?: string;
  onDone: (msg: string) => void;
  onCancel?: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const form = useFormFocus();
  const field = useRef<HTMLTextAreaElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMissing(!reason.trim());
    if (!reason.trim()) return field.current?.focus();
    setBusy(true);
    try {
      await submitReport(projectId, reason.trim(), freelancer);
      onDone(t.reportDone);
    } catch (err) {
      setError(thrownMessage(err));
      setBusy(false);
    }
  };

  return (
    <form
      ref={form}
      onSubmit={submit}
      className={cn('flex flex-col gap-3', !onCancel && 'rounded-[22px] bg-surface p-5')}
      aria-label={t.report}
    >
      <label htmlFor={`reason-${projectId}`} className="text-sm font-semibold">
        {t.reason}
      </label>
      <textarea
        id={`reason-${projectId}`}
        ref={field}
        aria-invalid={missing}
        aria-describedby={missing ? `reason-${projectId}-error` : `reason-${projectId}-privacy`}
        className={`${authField} h-auto !rounded-[22px] py-3`}
        rows={3}
        maxLength={2000}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <FieldError id={`reason-${projectId}-error`}>{missing && t.reasonRequired}</FieldError>
      <p id={`reason-${projectId}-privacy`} className="text-sm text-ink-3">
        {t.reportPrivacy}
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className={cn('flex flex-wrap gap-2', onCancel && 'mt-1 justify-end')}>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            {el.app.messenger.reportCancel}
          </Button>
        )}
        <Button type="submit" variant="brand" disabled={busy}>
          {t.reportSend}
        </Button>
      </div>
    </form>
  );
}
