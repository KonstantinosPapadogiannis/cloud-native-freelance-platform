import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '@/api/password';
import { AuthShell, authField } from '@/components/public/AuthShell';
import { FieldError } from '@/components/app/FieldError';
import { Button } from '@/components/ui/button';
import el from '@/i18n/el';
import { errorMessage } from '@/i18n/errors';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [failed, setFailed] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = `${el.auth.forgotLink} · ErgoHub`;
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailed('');
    const value = email.trim();
    if (!value) return setFieldError(el.auth.emailRequired);
    if (!EMAIL.test(value)) return setFieldError(el.auth.emailInvalid);
    setFieldError('');
    setBusy(true);
    try {
      await requestPasswordReset(value);
      setSent(true);
    } catch (error) {
      setFailed(errorMessage(error as Parameters<typeof errorMessage>[0]));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={el.auth.forgotTitle} lead={el.auth.forgotLead}>
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <div aria-live="polite">
          {sent && <p role="status" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">{el.auth.forgotSent}</p>}
        </div>
        {failed && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">{failed}</p>}
        <div className="grid gap-1.5">
          <label className="grid gap-1.5 text-sm font-medium text-ink-2">
            {el.auth.email}
            <input
              className={authField}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!fieldError}
              aria-describedby={fieldError ? 'forgot-email-error' : undefined}
            />
          </label>
          <FieldError id="forgot-email-error">{fieldError}</FieldError>
        </div>
        <Button type="submit" size="lg" disabled={busy} className="mt-2">
          {busy ? el.auth.forgotLoading : el.auth.forgotSubmit}
        </Button>
        <p className="text-center text-sm text-ink-2">
          <Link to="/login" className="font-semibold text-ink underline underline-offset-2">{el.auth.backToLogin}</Link>
        </p>
      </form>
    </AuthShell>
  );
}
