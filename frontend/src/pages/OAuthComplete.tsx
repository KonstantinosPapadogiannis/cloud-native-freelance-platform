import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import type { ApiError } from '@/api/ApiError';
import { exchangeSession, registerWithProvider, type ProviderId, type ProviderSignUp } from '@/api/oauth';
import { el } from '@/i18n/el';
import { oauthMessage } from '@/lib/oauthMessages';
import { startSession } from '@/lib/startSession';
import { FieldError } from '@/components/app/FieldError';
import { USERNAME_PATTERN } from '@/lib/usernames';
import { AuthShell, authField } from '@/components/public/AuthShell';
import { RoleSelect } from '@/components/public/RoleSelect';
import { Button } from '@/components/ui/button';

const t = el.oauth.complete;
/** Codes with their own text here; any other failure keeps the message the API client built. */
const EXPLAINED = ['OAUTH_FLOW_EXPIRED', 'OAUTH_IDENTITY_IN_USE', 'OAUTH_NOT_ALLOWED', 'ACCOUNT_PENDING'];
/** After these the sign-up ticket is useless, so the form goes away. */
const FORM_OVER = ['OAUTH_FLOW_EXPIRED', 'OAUTH_IDENTITY_IN_USE'];

type SignUp = { provider: ProviderId; email: string; emailLocked: boolean };
type State = { step: 'loading' } | ({ step: 'signUp' } & SignUp) | { step: 'failed'; message: string };

const failure = (error: ApiError): State => ({
  step: 'failed',
  message: error.code && EXPLAINED.includes(error.code) ? oauthMessage(error.code) : error.message,
});

/** Where the backend lands the browser after a provider: signs in, or asks for what a new account needs. */
export default function OAuthComplete() {
  const [state, setState] = useState<State>({ step: 'loading' });
  const navigate = useNavigate();
  // The sign-in ticket works once, and StrictMode runs effects twice.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    exchangeSession().then(
      (session) => {
        if (session.status === 'REGISTRATION_REQUIRED') {
          const { provider, email, emailLocked } = session;
          setState({ step: 'signUp', provider, email: email ?? '', emailLocked });
          return;
        }
        const home = startSession(session.token);
        if (home) navigate(home, { replace: true });
        else setState({ step: 'failed', message: el.auth.unknownRole });
      },
      (error: ApiError) => setState(failure(error)),
    );
  }, [navigate]);

  useEffect(() => {
    document.title = `${state.step === 'signUp' ? t.signUpTitle : t.title} · ErgoHub`;
  }, [state.step]);

  if (state.step === 'signUp') {
    return (
      <AuthShell title={t.signUpTitle} lead={t.signUpLead}>
        <SignUpForm {...state} onOver={(error) => setState(failure(error))} />
      </AuthShell>
    );
  }
  if (state.step === 'failed') {
    return (
      <AuthShell title={t.failedTitle} lead={t.failedLead}>
        <p role="alert" className="mb-6 rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
          {state.message}
        </p>
        <Button asChild size="lg" className="w-full">
          <Link to="/login">{el.pending.login}</Link>
        </Button>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t.title} lead={t.lead}>
      <p role="status" className="text-sm text-ink-2">
        {t.working}
      </p>
    </AuthShell>
  );
}

function SignUpForm({ provider, email, emailLocked, onOver }: SignUp & { onOver: (error: ApiError) => void }) {
  const {
    register: field,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProviderSignUp>({
    defaultValues: { username: '', role: 'CLIENT', email },
  });
  const [failed, setFailed] = useState<string | null>(null);
  const navigate = useNavigate();

  const invalid = (name: 'username' | 'email') => ({
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? `oauth-${name}-error` : undefined,
  });

  const onSubmit = async (form: ProviderSignUp) => {
    setFailed(null);
    try {
      await registerWithProvider(form);
      navigate('/pending', { state: { username: form.username } });
    } catch (error) {
      const { code, message } = error as ApiError;
      if (code && FORM_OVER.includes(code)) onOver(error as ApiError);
      // A locked address cannot be changed here, so the way out is the existing account.
      else if (code === 'EMAIL_TAKEN' && emailLocked) setFailed(oauthMessage('OAUTH_EMAIL_IN_USE', provider));
      else setFailed(message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
      {failed && (
        <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
          {failed}
        </p>
      )}
      <div className="grid gap-1.5">
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          {el.auth.username}
          <input
            className={authField}
            type="text"
            autoComplete="username"
            {...invalid('username')}
            {...field('username', {
              required: el.auth.usernameRequired,
              minLength: { value: 3, message: t.usernameLength },
              maxLength: { value: 50, message: t.usernameLength },
              pattern: { value: USERNAME_PATTERN, message: el.auth.usernameChars },
            })}
          />
        </label>
        <FieldError id="oauth-username-error">{errors.username?.message}</FieldError>
      </div>
      <div className="grid gap-1.5">
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          {el.auth.email}
          <input
            className={`${authField} read-only:text-ink-3`}
            type="email"
            autoComplete="email"
            readOnly={emailLocked}
            {...invalid('email')}
            {...field('email', {
              required: el.auth.emailRequired,
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: el.auth.emailInvalid },
            })}
          />
        </label>
        <FieldError id="oauth-email-error">{errors.email?.message}</FieldError>
      </div>
      <Controller
        name="role"
        control={control}
        render={({ field: role }) => <RoleSelect value={role.value} onChange={role.onChange} />}
      />
      <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2">
        {isSubmitting ? el.auth.registerLoading : el.auth.registerSubmit}
      </Button>
    </form>
  );
}
