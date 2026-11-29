import { useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { signIn, signInOptions } from '@/api/passkeys';
import { Button } from '@/components/ui/button';
import { el } from '@/i18n/el';
import { startSession } from '@/lib/startSession';
import { getPasskey, passkeyMessage, passkeysSupported } from '@/lib/webauthn';

/** Sign-in with a passkey, no username asked. Renders nothing in a browser without passkeys. */
export function PasskeyButton({ divider = false }: { divider?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  if (!passkeysSupported()) return null;

  const start = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const { ticket, publicKey } = await signInOptions();
      const { token } = await signIn(ticket, await getPasskey(publicKey));
      const home = startSession(token, dispatch);
      if (home) navigate(home);
      else setError(el.auth.unknownRole);
    } catch (e) {
      setError(passkeyMessage(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <div className={`grid gap-3 ${divider ? 'mt-6' : 'mt-3'}`}>
      {divider && (
        <p className="flex items-center gap-3 text-sm text-ink-2 before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
          {el.oauth.or}
        </p>
      )}
      <Button type="button" variant="outline" size="lg" className="w-full" disabled={busy} onClick={start}>
        <KeyRound aria-hidden="true" />
        {busy ? el.passkeys.signingIn : el.passkeys.signIn}
      </Button>
      {error && (
        <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
          {error}
        </p>
      )}
    </div>
  );
}
