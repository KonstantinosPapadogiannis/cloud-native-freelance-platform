import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { register, registrationOptions, remove, rename, type PasskeyView } from '@/api/passkeys';
import { Panel } from '@/components/app/Panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { el } from '@/i18n/el';
import { formatDate } from '@/lib/format';
import { createPasskey, passkeyMessage, passkeysSupported } from '@/lib/webauthn';

const t = el.passkeys;
const dates = el.oauth.security;
const NAME_LIMIT = 60;

/** The failed sign-in text would mislead here: nobody was signing in. */
function addingMessage(error: unknown): string {
  const text = passkeyMessage(error);
  return text === t.failed ? el.errors.byCode.PASSKEY_REGISTRATION_FAILED : text;
}

interface Props {
  passkeys: PasskeyView[];
  busy: boolean;
  /** Runs one change at a time and reports its failure. */
  act: (action: () => Promise<void>, explain?: (error: unknown) => string) => void;
  onDone: (text: string) => void;
}

export function Passkeys({ passkeys, busy, act, onDone }: Props) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const chosen = name.trim();
    if (!chosen) return;
    act(async () => {
      const { ticket, publicKey } = await registrationOptions();
      await register(ticket, chosen, await createPasskey(publicKey));
      setName('');
      onDone(t.added(chosen));
    }, addingMessage);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const chosen = editing?.name.trim();
    if (!editing || !chosen) return;
    act(async () => {
      await rename(editing.id, chosen);
      setEditing(null);
      onDone(t.renamed);
    });
  };

  const drop = (passkey: PasskeyView) => {
    if (busy || !window.confirm(t.confirmRemove(passkey.name))) return;
    act(async () => {
      await remove(passkey.id);
      onDone(t.removed(passkey.name));
    });
  };

  return (
    <Panel>
      <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{t.title}</h2>
      <p className="mt-2 text-ink-2">{t.lead}</p>
      {!passkeys.length && <p className="mt-4">{t.none}</p>}
      {passkeys.length > 0 && (
        <ul className="mt-4 list-none divide-y divide-border pl-0">
          {passkeys.map((passkey) => (
            <li key={passkey.id} className="flex flex-wrap items-center gap-4 py-4">
              <KeyRound aria-hidden="true" className="size-5 shrink-0" />
              {editing?.id === passkey.id ? (
                <form onSubmit={save} className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-3">
                  <Input
                    className="min-w-0 flex-1 basis-40"
                    aria-label={t.newName(passkey.name)}
                    maxLength={NAME_LIMIT}
                    autoFocus
                    value={editing.name}
                    onChange={(e) => setEditing({ id: passkey.id, name: e.target.value })}
                  />
                  <Button type="submit" size="sm" disabled={busy || !editing.name.trim()}>
                    {t.save}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
                    {t.cancel}
                  </Button>
                </form>
              ) : (
                <>
                  {/* The basis makes the buttons wrap below rather than squeeze the text. */}
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="font-semibold [overflow-wrap:anywhere]">{passkey.name}</p>
                    <p className="text-sm text-ink-3">
                      {dates.since(formatDate(passkey.createdAt))}
                      {' · '}
                      {passkey.lastUsedAt ? dates.lastUsed(formatDate(passkey.lastUsedAt)) : t.neverUsed}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      aria-label={t.renameNamed(passkey.name)}
                      onClick={() => setEditing({ id: passkey.id, name: passkey.name })}
                    >
                      {t.rename}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={t.removeNamed(passkey.name)}
                      onClick={() => drop(passkey)}
                    >
                      {dates.remove}
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {passkeysSupported() ? (
        <form onSubmit={add} className="mt-4 grid gap-2">
          <label className="grid gap-1.5 text-sm font-medium text-ink-2">
            {t.name}
            <Input
              maxLength={NAME_LIMIT}
              autoComplete="off"
              aria-describedby="passkey-name-hint"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p id="passkey-name-hint" className="text-sm text-ink-3">
            {t.nameHint}
          </p>
          <Button type="submit" size="sm" className="justify-self-start" disabled={busy || !name.trim()}>
            {busy ? t.adding : t.add}
          </Button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-ink-2">{t.unsupported}</p>
      )}
    </Panel>
  );
}
