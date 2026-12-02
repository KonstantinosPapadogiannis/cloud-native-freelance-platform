import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { createUser, setUserVerified, updateUser } from '@/api/app';
import type { AdminUser, AdminUserInput, Role } from '@/api/appTypes';
import type { Message } from '@/components/app/Feedback';
import { FieldError } from '@/components/app/FieldError';
import { Panel } from '@/components/app/Panel';
import { authField } from '@/components/public/AuthShell';
import { Button } from '@/components/ui/button';
import { useFormFocus } from '@/hooks/useFormFocus';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { USERNAME_PATTERN } from '@/lib/usernames';
import { fullName } from './fullName';

const t = el.app.admin;
const ROLES: Role[] = ['CLIENT', 'FREELANCER', 'ADMIN'];

type Form = { username: string; email: string; password: string; role: Role; approve: boolean };

const errorId = (name: keyof Form) => `uf-${name}-error`;
const describedBy = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(' ') || undefined;

/**
 * Creates an account or edits one. The checks match the sign-up form; the server has the final word, and its
 * refusal stays in the form. A new account can be approved in the same step, as a second call: if only that
 * call fails, the account exists and the page says so instead of offering to create it again.
 */
export function UserForm({
  user,
  onSaved,
  onCancel,
}: {
  user: AdminUser | null;
  onSaved: (message: Message) => void;
  onCancel: () => void;
}) {
  const {
    register: field,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    defaultValues: {
      username: user?.username ?? '',
      email: user?.email ?? '',
      password: '',
      role: user?.role ?? 'CLIENT',
      approve: true,
    },
  });
  const [failed, setFailed] = useState<string | null>(null);
  const formRef = useFormFocus(user ? `us-edit-${user.id}` : 'us-new');
  const title = user ? t.editUserTitle(fullName(user)) : t.newUser;

  // The form opens above the list; bring it into view, or a click on a row far down seems to do nothing.
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    formRef.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }, [formRef]);

  const invalid = (name: keyof Form, hint?: string) => ({
    id: `uf-${name}`,
    'aria-invalid': !!errors[name],
    'aria-describedby': describedBy(!!errors[name] && errorId(name), hint),
  });

  const onSubmit = async (data: Form) => {
    setFailed(null);
    const input: AdminUserInput = {
      username: data.username,
      email: data.email,
      password: data.password === '' ? null : data.password,
      role: data.role,
    };
    try {
      if (user) await updateUser(user.id, input);
      else await createUser(input);
    } catch (e) {
      setFailed(thrownMessage(e));
      return;
    }
    if (user) return onSaved({ tone: 'success', text: t.saved });
    if (!data.approve) return onSaved({ tone: 'success', text: t.userCreated });
    try {
      await setUserVerified(data.username, true, t.defaultVerifyReason);
      onSaved({ tone: 'success', text: t.userCreatedApproved });
    } catch {
      onSaved({ tone: 'error', text: t.createdNotApproved });
    }
  };

  return (
    <Panel className="mb-8">
      <form
        ref={formRef}
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="grid gap-4 md:grid-cols-2"
        aria-label={title}
      >
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px] [overflow-wrap:anywhere] md:col-span-2">
          {title}
        </h2>
        <div className="flex flex-col gap-2">
          <label htmlFor="uf-username" className="text-sm font-semibold">
            {t.userFields.username}
          </label>
          <input
            className={authField}
            type="text"
            autoComplete="off"
            spellCheck={false}
            {...invalid('username')}
            {...field('username', {
              required: el.auth.usernameRequired,
              minLength: { value: 3, message: el.auth.usernameLength },
              maxLength: { value: 50, message: el.auth.usernameLength },
              pattern: { value: USERNAME_PATTERN, message: el.auth.usernameChars },
            })}
          />
          <FieldError id={errorId('username')}>{errors.username?.message}</FieldError>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="uf-email" className="text-sm font-semibold">
            {t.userFields.email}
          </label>
          <input
            className={authField}
            type="email"
            autoComplete="off"
            spellCheck={false}
            {...invalid('email')}
            {...field('email', {
              required: el.auth.emailRequired,
              maxLength: { value: 254, message: el.auth.emailLong },
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: el.auth.emailInvalid },
            })}
          />
          <FieldError id={errorId('email')}>{errors.email?.message}</FieldError>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="uf-password" className="text-sm font-semibold">
            {user ? t.userFields.newPassword : t.userFields.password}
          </label>
          <input
            className={authField}
            type="password"
            autoComplete="new-password"
            {...invalid('password', user ? 'uf-password-hint' : undefined)}
            {...field('password', {
              required: user ? false : el.auth.passwordRequired,
              minLength: { value: 8, message: el.auth.passwordShort },
            })}
          />
          <FieldError id={errorId('password')}>{errors.password?.message}</FieldError>
          {user && (
            <span id="uf-password-hint" className="text-sm text-ink-2">
              {t.passwordKeepHint}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="uf-role" className="text-sm font-semibold">
            {t.userFields.role}
          </label>
          <select className={authField} {...invalid('role')} {...field('role')}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {el.app.roles[r]}
              </option>
            ))}
          </select>
        </div>
        {user ? (
          <p className="text-sm text-ink-2 md:col-span-2">{t.sessionsHint}</p>
        ) : (
          <div className="flex items-start gap-3 md:col-span-2">
            <input
              id="uf-approve"
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-ink"
              aria-describedby="uf-approve-hint"
              {...field('approve')}
            />
            <div className="grid gap-1">
              <label htmlFor="uf-approve" className="text-sm font-semibold">
                {t.approveNow}
              </label>
              <span id="uf-approve-hint" className="text-sm text-ink-2">
                {t.approveNowHint}
              </span>
            </div>
          </div>
        )}
        {failed && (
          <p role="alert" className="text-sm font-semibold text-danger md:col-span-2">
            {failed}
          </p>
        )}
        <div className="flex flex-wrap gap-3 md:col-span-2">
          <Button type="submit" variant="brand" disabled={isSubmitting} aria-busy={isSubmitting}>
            {isSubmitting ? el.app.saving : el.app.save}
          </Button>
          <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onCancel}>
            {el.app.cancel}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
