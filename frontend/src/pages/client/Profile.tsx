import { useEffect, useRef, useState } from 'react';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { getClientProfile, removeClientAvatar, saveClientName, uploadClientAvatar } from '@/api/app';
import type { ClientProfile } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { publishHeaderProfile } from '@/hooks/useHeaderProfile';
import { IMAGE_ACCEPT, imageProblem } from '@/lib/media';
import { cn } from '@/lib/utils';
import { AppHead, Panel } from '@/components/app/Panel';
import { Avatar } from '@/components/public/Avatar';
import { authField } from '@/components/public/AuthShell';
import { ChatEmailSetting } from '@/components/app/ChatEmailSetting';
import { Feedback, type Message } from '@/components/app/Feedback';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.app.client.profile;
const publish = (p: ClientProfile) => publishHeaderProfile({ name: p.displayName ?? null, avatarUrl: p.avatarUrl });

function AvatarCard({ profile, onChange }: { profile: ClientProfile; onChange: (p: ClientProfile) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const done = (p: ClientProfile, text: string) => {
    onChange(p);
    publish(p);
    setMsg({ text });
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const problem = imageProblem(file);
    if (input.current) input.current.value = '';
    if (problem) {
      setMsg({ text: problem === 'type' ? el.app.image.badType : el.app.image.tooBig, error: true });
      return;
    }
    setBusy(true);
    setMsg(null);
    setPreview(URL.createObjectURL(file));
    try {
      done(await uploadClientAvatar(file), t.avatarDone);
    } catch (e) {
      setMsg({ text: thrownMessage(e), error: true });
    } finally {
      setPreview(null);
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setMsg(null);
    try {
      done(await removeClientAvatar(), t.avatarRemoved);
    } catch (e) {
      setMsg({ text: thrownMessage(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel className="flex flex-wrap items-center gap-6">
      <Avatar
        name={profile.displayName || profile.username}
        src={preview ?? profile.avatarUrl}
        className="size-24 text-3xl"
      />
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">
          {profile.displayName || profile.username}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? t.uploading : profile.avatarUrl ? t.avatarChange : t.avatarAdd}
          </Button>
          {profile.avatarUrl && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={remove}>
              {t.avatarRemove}
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept={IMAGE_ACCEPT}
          className="sr-only"
          aria-label={profile.avatarUrl ? t.avatarChange : t.avatarAdd}
          disabled={busy}
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <p className="text-xs text-ink-3">{t.avatarHint}</p>
        {msg && (
          <p
            role={msg.error ? 'alert' : 'status'}
            className={cn('text-sm font-semibold', msg.error ? 'text-danger' : 'text-ink')}
          >
            {msg.text}
          </p>
        )}
      </div>
    </Panel>
  );
}

function NameForm({ profile, onChange }: { profile: ClientProfile; onChange: (p: ClientProfile) => void }) {
  const [name, setName] = useState(profile.displayName ?? '');
  const [msg, setMsg] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const saved = await saveClientName(name.trim());
      onChange(saved);
      publish(saved);
      setName(saved.displayName ?? '');
      setMsg({ tone: 'success', text: t.nameSaved });
    } catch (err) {
      setMsg({ tone: 'error', text: thrownMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label htmlFor="client-name" className="font-display text-2xl font-extrabold tracking-[-0.5px]">
          {t.publicName}
        </label>
        <input
          id="client-name"
          className={cn(authField, 'max-w-md')}
          value={name}
          maxLength={80}
          autoComplete="organization"
          aria-describedby="client-name-hint"
          onChange={(e) => setName(e.target.value)}
        />
        <p id="client-name-hint" className="text-xs text-ink-3">
          {t.publicNameHint}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" variant="brand" disabled={busy}>
            {busy ? el.app.saving : el.app.save}
          </Button>
          <Feedback message={msg} />
        </div>
      </form>
    </Panel>
  );
}

export default function Profile() {
  const { data, error, loading, retry } = useAsync(getClientProfile, []);
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);
  useEffect(() => {
    if (data) setProfile(data);
  }, [data]);

  return (
    <>
      <AppHead title={t.title} lead={t.lead} />
      {error ? (
        <StateBlock kind="error" error={error} onRetry={retry} />
      ) : loading || !profile ? (
        <Skeleton className="h-40 rounded-[22px]" />
      ) : (
        <div className="grid gap-6">
          <AvatarCard profile={profile} onChange={setProfile} />
          <NameForm profile={profile} onChange={setProfile} />
          <Panel>
            <h2 className="mb-4 font-display text-2xl font-extrabold tracking-[-0.5px]">{t.account}</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-3">{t.username}</dt>
                <dd className="font-semibold">{profile.username}</dd>
              </div>
              <div>
                <dt className="text-ink-3">{t.email}</dt>
                <dd className="break-all font-semibold">{profile.email}</dd>
              </div>
            </dl>
          </Panel>
          <ChatEmailSetting />
        </div>
      )}
    </>
  );
}
