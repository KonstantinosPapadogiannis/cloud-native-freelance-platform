import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { ApiError } from '@/api/ApiError';
import { getSecurity, startLink, unlink, type Identity, type ProviderId, type SecurityOverview } from '@/api/oauth';
import { useAsync } from '@/hooks/useAsync';
import { useProviders } from '@/lib/useProviders';
import { el } from '@/i18n/el';
import { formatDate } from '@/lib/format';
import { oauthMessage, providerName } from '@/lib/oauthMessages';
import { logout } from '@/lib/session';
import { Feedback, type Message } from '@/components/app/Feedback';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { AppHead, Panel } from '@/components/app/Panel';
import { ProviderLogo } from '@/components/public/ProviderLogo';
import { StateBlock } from '@/components/public/StateBlock';
import { Passkeys } from './Passkeys';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.oauth.security;
const EXPLAINED = [
  'OAUTH_NOT_ALLOWED',
  'OAUTH_IDENTITY_IN_USE',
  'OAUTH_PROVIDER_ALREADY_LINKED',
  'LAST_SIGN_IN_METHOD',
  'REAUTH_REQUIRED',
];

/** What the round trip to a provider reported in the address, if anything recognisable. */
function arrival(params: URLSearchParams): Message | null {
  const code = params.get('oauth_error');
  if (code) return { tone: 'error', text: oauthMessage(code, params.get('provider')) };
  const name = providerName(params.get('linked'));
  return name ? { tone: 'success', text: t.linked(name) } : null;
}

/** Every way into the account, for all roles. */
export default function AccountSecurity() {
  const [params] = useSearchParams();
  const [message, setMessage] = useState(() => arrival(params));
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  // State updates too late to stop the second click of a double click.
  const running = useRef(false);
  const { data, error, retry, refresh } = useAsync(getSecurity, []);

  // The panels that start an action can be far below the message about its outcome.
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) outcome.current?.scrollIntoView?.({ block: 'nearest' });
  }, [message]);

  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);

  const act = async (action: () => Promise<void>, explain?: (error: unknown) => string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      const { code, message: text } = e as ApiError;
      if (code === 'REAUTH_REQUIRED') setExpired(true);
      const known = code && EXPLAINED.includes(code) ? oauthMessage(code) : text;
      setMessage({ tone: 'error', text: explain ? explain(e) : known });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const link = (id: ProviderId) => act(async () => window.location.assign(await startLink(id)));

  const remove = (id: ProviderId, name: string) => {
    if (running.current || !window.confirm(t.confirmRemove(name))) return;
    act(async () => {
      await unlink(id);
      setMessage({ tone: 'success', text: t.removed(name) });
      refresh();
    });
  };

  return (
    <div className="mx-auto grid max-w-[880px] gap-6">
      <AppHead title={t.title} lead={t.lead} />
      <Link
        to="/help/sign-in"
        className="-mt-3 justify-self-start text-sm font-medium text-ink-2 underline underline-offset-2"
      >
        {el.help.signIn.link}
      </Link>
      {/* The margin clears the sticky top bar. */}
      <div ref={outcome} className="scroll-mt-24 empty:hidden">
        <Feedback message={message} />
      </div>
      {error ? (
        <StateBlock kind="error" error={error} onRetry={retry} />
      ) : !data ? (
        <LoadingStatus className="grid gap-6">
          <Skeleton className="h-32 rounded-[22px]" />
          <Skeleton className="h-48 rounded-[22px]" />
        </LoadingStatus>
      ) : (
        <>
          {(expired || !data.recentSignIn) && (
            <Panel className="flex flex-wrap items-center justify-between gap-3">
              {/* The failed attempt already said why, in the message above. */}
              <p className="text-ink-2">{message?.text === el.oauth.reauth ? null : el.oauth.reauth}</p>
              <Button type="button" size="sm" onClick={logout}>
                {t.signInAgain}
              </Button>
            </Panel>
          )}
          <Panel className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{t.password}</h2>
              <p className="mt-2">{data.hasPassword ? t.passwordSet : t.passwordMissing}</p>
              <p className="text-sm text-ink-3">{t.passwordHint}</p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/forgot-password">{data.hasPassword ? t.passwordChange : t.passwordCreate}</Link>
            </Button>
          </Panel>
          <Providers overview={data} busy={busy} onLink={link} onRemove={remove} />
          <Passkeys
            passkeys={data.passkeys}
            busy={busy}
            act={act}
            onDone={(text) => {
              setMessage({ tone: 'success', text });
              refresh();
            }}
          />
        </>
      )}
    </div>
  );
}

function Providers({
  overview,
  busy,
  onLink,
  onRemove,
}: {
  overview: SecurityOverview;
  busy: boolean;
  onLink: (id: ProviderId) => void;
  onRemove: (id: ProviderId, name: string) => void;
}) {
  const configured = useProviders();
  const linked = new Map<ProviderId, Identity>(overview.identities.map((identity) => [identity.provider, identity]));
  // A linked provider stays removable even after the deployment drops its keys.
  const offered = overview.canLinkProviders ? configured.map((p) => p.id) : [];
  const ids = [...new Set([...linked.keys(), ...offered])];

  return (
    <Panel>
      <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{t.providers}</h2>
      {!overview.canLinkProviders && <p className="mt-2 text-ink-2">{el.oauth.notAllowed}</p>}
      {overview.canLinkProviders && !ids.length && <p className="mt-2 text-ink-2">{t.noProviders}</p>}
      {ids.length > 0 && (
        <ul className="mt-4 list-none divide-y divide-border pl-0">
          {ids.map((id) => {
            const name = providerName(id) ?? id;
            const identity = linked.get(id);
            return (
              <li key={id} className="flex flex-wrap items-center gap-4 py-4">
                <ProviderLogo id={id} />
                {/* The basis makes the button wrap below rather than squeeze the text. */}
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-semibold">{name}</p>
                  {identity ? (
                    <>
                      {identity.email && <p className="break-all text-sm text-ink-2">{identity.email}</p>}
                      <p className="text-sm text-ink-3">
                        {t.since(formatDate(identity.createdAt))}
                        {identity.lastUsedAt && ` · ${t.lastUsed(formatDate(identity.lastUsedAt))}`}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-ink-3">{t.notLinked}</p>
                  )}
                </div>
                <Button
                  // A separate element per action, so a late second click cannot land on the opposite one.
                  key={identity ? 'remove' : 'link'}
                  type="button"
                  variant={identity ? 'ghost' : 'outline'}
                  size="sm"
                  disabled={busy}
                  aria-label={identity ? t.removeNamed(name) : t.linkNamed(name)}
                  onClick={() => (identity ? onRemove(id, name) : onLink(id))}
                >
                  {identity ? t.remove : t.link}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
