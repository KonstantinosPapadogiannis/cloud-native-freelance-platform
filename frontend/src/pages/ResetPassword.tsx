import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { resetPassword } from '@/api/password';
import { forgetDeadSession } from '@/api/signedIn';
import { AuthShell } from '@/components/public/AuthShell';
import { FieldError } from '@/components/app/FieldError';
import { PasswordInput } from '@/components/public/PasswordInput';
import { Button } from '@/components/ui/button';
import el from '@/i18n/el';
import { errorMessage } from '@/i18n/errors';

export function ResetPassword() {
  const navigate = useNavigate();
  // Read once during the first render; the URL is cleaned right after, so the token
  // does not stay in the address bar, the history entry or a later Referer header.
  const token = useRef<string>(new URLSearchParams(window.location.search).get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = `${el.auth.resetTitle} · ErgoHub`;
    if (window.location.search) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailed('');
    const next: { password?: string; confirm?: string } = {};
    if (!password) next.password = el.auth.passwordRequired;
    else if (password.length < 8) next.password = el.auth.passwordShort;
    if (!confirm) next.confirm = el.auth.confirmRequired;
    else if (confirm !== password) next.confirm = el.auth.passwordMismatch;
    setErrors(next);
    if (next.password || next.confirm) return;
    setBusy(true);
    try {
      await resetPassword(token.current, password);
      await forgetDeadSession();
      navigate('/login', { replace: true });
    } catch (error) {
      setFailed(errorMessage(error as Parameters<typeof errorMessage>[0]));
      setBusy(false);
    }
  }

  if (!token.current) {
    return (
      <AuthShell title={el.auth.resetTitle} lead={el.auth.resetLead}>
        <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
          {el.errors.byCode.RESET_TOKEN_INVALID}
        </p>
        <p className="mt-4 text-center text-sm">
          <Link to="/forgot-password" className="font-semibold text-ink underline underline-offset-2">
            {el.auth.resetRequestNew}
          </Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={el.auth.resetTitle} lead={el.auth.resetLead}>
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        {failed && (
          <div role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
            <p>{failed}</p>
            <Link to="/forgot-password" className="font-semibold underline underline-offset-2">
              {el.auth.resetRequestNew}
            </Link>
          </div>
        )}
        <div className="grid gap-1.5">
          <label htmlFor="reset-password" className="text-sm font-medium text-ink-2">
            {el.auth.newPassword}
          </label>
          <PasswordInput
            id="reset-password"
            toggleLabel={el.auth.showPassword}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'reset-password-error' : undefined}
          />
          <FieldError id="reset-password-error">{errors.password}</FieldError>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="reset-confirm" className="text-sm font-medium text-ink-2">
            {el.auth.confirmPassword}
          </label>
          <PasswordInput
            id="reset-confirm"
            toggleLabel={el.auth.showConfirmPassword}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-invalid={!!errors.confirm}
            aria-describedby={errors.confirm ? 'reset-confirm-error' : undefined}
          />
          <FieldError id="reset-confirm-error">{errors.confirm}</FieldError>
        </div>
        <Button type="submit" size="lg" disabled={busy} className="mt-2">
          {busy ? el.auth.resetLoading : el.auth.resetSubmit}
        </Button>
      </form>
    </AuthShell>
  );
}
