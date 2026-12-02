import { useId, useRef, useState } from 'react';
import { useFormFocus } from '@/hooks/useFormFocus';
import { FieldError } from './FieldError';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { authField } from '@/components/public/AuthShell';
import { Button } from '@/components/ui/button';

interface ReasonFormProps {
  label: string;
  /** When set, the reason is optional and this text is sent if the field stays empty. */
  defaultReason?: string;
  submitLabel: string;
  onSubmit: (reason: string) => Promise<void>;
  onCancel: () => void;
}

/** Inline form that asks an admin for a reason (mandatory unless a default is given) before a decision is sent. */
export function ReasonForm({ label, defaultReason, submitLabel, onSubmit, onCancel }: ReasonFormProps) {
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useFormFocus();
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = reason.trim() || defaultReason;
    setMissing(!text);
    if (!text) return field.current?.focus();
    setBusy(true);
    try {
      await onSubmit(text);
    } catch (err) {
      setError(thrownMessage(err));
      setBusy(false);
    }
  };

  return (
    <form
      ref={form}
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-[22px] bg-surface p-5"
      aria-label={submitLabel}
    >
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
        {defaultReason && <span className="font-normal text-ink-3"> {el.app.admin.optional}</span>}
      </label>
      <textarea
        id={id}
        ref={field}
        aria-invalid={missing}
        aria-describedby={missing ? `${id}-error` : undefined}
        rows={3}
        maxLength={1000}
        className={`${authField} h-auto !rounded-[22px] py-3`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <FieldError id={`${id}-error`}>{missing && el.app.admin.reasonRequired}</FieldError>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" variant="brand" size="sm" disabled={busy}>
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {el.app.cancel}
        </Button>
      </div>
    </form>
  );
}
