import { useRef, useState } from 'react';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { applyToProject } from '@/api/app';
import type { Project } from '@/api/appTypes';
import { Button } from '@/components/ui/button';
import { authField } from '@/components/public/AuthShell';
import { FieldError } from '@/components/app/FieldError';
import { CvField } from '@/components/app/CvField';
import { useFormFocus } from '@/hooks/useFormFocus';

/** Cover letter and optional CV for one project. */
export function ApplyForm({
  project,
  onDone,
  onCancel,
}: {
  project: Project;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = el.app.freelancer;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [cv, setCv] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const form = useFormFocus(`apply-${project.id}`);
  const field = useRef<HTMLTextAreaElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMissing(!text.trim());
    if (!text.trim()) return field.current?.focus();
    setBusy(true);
    setError(null);
    try {
      if (cv) {
        setProgress(0);
        await applyToProject(project.id, text.trim(), cv, setProgress);
      } else await applyToProject(project.id, text.trim());
      onDone();
    } catch (err) {
      setError(thrownMessage(err));
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <form
      ref={form}
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-[22px] bg-surface p-5"
      aria-label={t.applyTitle}
    >
      <label htmlFor={`cover-${project.id}`} className="text-sm font-semibold">
        {t.coverLetter}
      </label>
      <textarea
        id={`cover-${project.id}`}
        ref={field}
        aria-invalid={missing}
        aria-describedby={missing ? `cover-${project.id}-error` : undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t.coverPlaceholder}
        rows={5}
        maxLength={2000}
        className={`${authField} h-auto !rounded-[22px] py-3`}
      />
      <FieldError id={`cover-${project.id}-error`}>{missing && t.coverRequired}</FieldError>
      <CvField id={`cv-${project.id}`} file={cv} onChange={setCv} progress={progress} />
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" variant="brand" disabled={busy}>
          {t.applySend}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {el.app.cancel}
        </Button>
      </div>
    </form>
  );
}
