import { useEffect, useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { register, type AuthFailure, type SignUp } from '../services/auth';
import el from '../i18n/el';
import { errorMessage } from '../i18n/errors';
import { setPendingLogin } from '../lib/pendingLogin';
import { dropSignUpTicket } from '../api/sessionEnd';
import { Button } from '../components/ui/button';
import { AuthShell, authField } from '../components/public/AuthShell';
import { FieldError } from '../components/app/FieldError';
import { USERNAME_PATTERN } from '../lib/usernames';
import { ProviderButtons } from '../components/public/ProviderButtons';
import { RoleSelect } from '../components/public/RoleSelect';
import { PasswordInput } from '../components/public/PasswordInput';
import { useProviders } from '../lib/useProviders';

type Form = SignUp & { confirmPassword: string };

const errorId = (name: keyof Form) => `register-${name}-error`;

function Field({
  name,
  label,
  error,
  htmlFor,
  children,
}: {
  name: keyof Form;
  label: string;
  error?: string;
  /** For a control that holds a button, which a wrapping label must not contain. */
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      {htmlFor ? (
        <>
          <label htmlFor={htmlFor} className="text-sm font-medium text-ink-2">
            {label}
          </label>
          {children}
        </>
      ) : (
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
          {label}
          {children}
        </label>
      )}
      <FieldError id={errorId(name)}>{error}</FieldError>
    </div>
  );
}

export const Register = () => {
  const {
    register: field,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
    watch,
  } = useForm<Form>({
    defaultValues: { role: 'CLIENT' },
  });
  const [failed, setFailed] = useState<string | null>(null);
  const navigate = useNavigate();
  const password = watch('password', '');
  const providers = useProviders();

  const invalid = (name: keyof Form) => ({
    'aria-invalid': !!errors[name],
    'aria-describedby': errors[name] ? errorId(name) : undefined,
  });

  useEffect(() => {
    document.title = `${el.auth.registerHere} · ErgoHub`;
  }, []);

  const onSubmit = async (data: Form) => {
    setFailed(null);
    try {
      const { pendingTicket } = (await register(data)) ?? {};
      dropSignUpTicket();
      if (pendingTicket) setPendingLogin(data.username, pendingTicket);
      navigate('/pending', { state: { username: data.username } });
    } catch (caught) {
      const error = caught as AuthFailure | undefined;
      const known = !!error?.code && Object.hasOwn(el.errors.byCode, error.code);
      // Only a rejected form is about the username or email; an outage is not.
      const outage = error?.network || error?.status === 429 || (error?.status ?? 0) >= 500;
      setFailed(known || outage ? errorMessage(error ?? {}) : el.auth.registerFailed);
    }
  };

  return (
    <AuthShell title={el.auth.registerTitle} lead={el.auth.registerLead}>
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        {failed && (
          <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
            {failed}
          </p>
        )}
        <Field name="username" label={el.auth.username} error={errors.username?.message}>
          <input
            className={authField}
            type="text"
            autoComplete="username"
            {...invalid('username')}
            {...field('username', {
              required: el.auth.usernameRequired,
              minLength: { value: 3, message: el.auth.usernameLength },
              maxLength: { value: 50, message: el.auth.usernameLength },
              pattern: { value: USERNAME_PATTERN, message: el.auth.usernameChars },
            })}
          />
        </Field>
        <Field name="email" label={el.auth.email} error={errors.email?.message}>
          <input
            className={authField}
            type="email"
            autoComplete="email"
            {...invalid('email')}
            {...field('email', {
              required: el.auth.emailRequired,
              maxLength: { value: 254, message: el.auth.emailLong },
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: el.auth.emailInvalid },
            })}
          />
        </Field>
        <Controller
          name="role"
          control={control}
          render={({ field: role }) => <RoleSelect value={role.value} onChange={role.onChange} />}
        />
        <Field name="password" label={el.auth.password} error={errors.password?.message} htmlFor="register-password">
          <PasswordInput
            id="register-password"
            toggleLabel={el.auth.showPassword}
            autoComplete="new-password"
            {...invalid('password')}
            {...field('password', {
              required: el.auth.passwordRequired,
              minLength: { value: 8, message: el.auth.passwordShort },
            })}
          />
        </Field>
        <Field
          name="confirmPassword"
          label={el.auth.confirmPassword}
          error={errors.confirmPassword?.message}
          htmlFor="register-confirmPassword"
        >
          <PasswordInput
            id="register-confirmPassword"
            toggleLabel={el.auth.showConfirmPassword}
            autoComplete="new-password"
            {...invalid('confirmPassword')}
            {...field('confirmPassword', {
              required: el.auth.confirmRequired,
              validate: (v) => v === password || el.auth.passwordMismatch,
            })}
          />
        </Field>
        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2">
          {isSubmitting ? el.auth.registerLoading : el.auth.registerSubmit}
        </Button>
        <p className="text-center text-sm text-ink-2">
          {el.auth.haveAccount}{' '}
          <Link to="/login" className="font-semibold text-ink underline underline-offset-2">
            {el.auth.loginHere}
          </Link>
        </p>
        <Link
          to="/help/sign-in"
          className="justify-self-center text-sm font-medium text-ink-2 underline underline-offset-2"
        >
          {el.help.signIn.link}
        </Link>
      </form>
      <ProviderButtons providers={providers} />
    </AuthShell>
  );
};
