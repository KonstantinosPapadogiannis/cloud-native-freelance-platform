import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '@/api/password';
import { ownEmail } from '@/api/signedIn';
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
  // The address the answer is about; empty while the form is shown.
  const [sentTo, setSentTo] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = `${el.auth.forgotLink} · ErgoHub`;
  }, []);

  // A signed-in user is changing their own password. Anything already typed stays.
  useEffect(() => {
    void ownEmail().then((own) => own && setEmail((typed) => typed || own));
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
      setSentTo(value);
    } catch (error) {
      setFailed(errorMessage(error as Parameters<typeof errorMessage>[0]));
    } finally {
      setBusy(false);
    }
  }

  function onRetry() {
    setSentTo('');
    setRetrying(true);
  }

  const back = (
    <p className="text-center text-sm text-ink-2">
      <Link to="/login" className="font-semibold text-ink underline underline-offset-2">
        {el.auth.backToLogin}
      </Link>
    </p>
  );

  return (
    <AuthShell title={el.auth.forgotTitle} lead={el.auth.forgotLead}>
      <div className="grid gap-4">
        {/* Stays mounted, so screen readers announce the answer when it appears. */}
        <div aria-live="polite">
          {sentTo && (
            <p role="status" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink [overflow-wrap:anywhere]">
              {el.auth.forgotSent(sentTo)}
            </p>
          )}
        </div>
        {sentTo ? (
          <>
            <p className="text-sm text-ink-2">{el.auth.forgotSentHint}</p>
            <Button type="button" variant="outline" size="lg" onClick={onRetry}>
              {el.auth.forgotAgain}
            </Button>
            {back}
          </>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            {failed && (
              <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
                {failed}
              </p>
            )}
            <div className="grid gap-1.5">
              <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                {el.auth.email}
                <input
                  className={authField}
                  autoFocus={retrying}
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
            {back}
          </form>
        )}
      </div>
    </AuthShell>
  );
}
