import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChatEmailSetting } from '@/components/app/ChatEmailSetting';
import { Feedback, type Message } from '@/components/app/Feedback';
import { RetryNotice } from '@/components/app/RetryNotice';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import {
  addPortfolioItem,
  deletePortfolioItem,
  getMyProfile,
  saveMyProfile,
  updatePortfolioItem,
  uploadAvatar,
} from '@/api/app';
import { getCategories } from '@/api/public';
import type { FreelancerDetail, PortfolioItem } from '@/api/types';
import { useAsync } from '@/hooks/useAsync';
import { publishHeaderProfile } from '@/hooks/useHeaderProfile';
import { imageProblem, mediaUrl } from '@/lib/media';
import { cn } from '@/lib/utils';
import { AppHead, Panel } from '@/components/app/Panel';
import { Avatar } from '@/components/public/Avatar';
import { authField } from '@/components/public/AuthShell';
import { FieldError } from '@/components/app/FieldError';
import { useFormFocus } from '@/hooks/useFormFocus';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.app.profile;
const csv = (s: string, max: number) =>
  [
    ...new Set(
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ].slice(0, max);

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

function AvatarCard({
  profile,
  exists,
  pending,
  msg,
  onMsg,
  onPending,
  onChange,
}: {
  profile: FreelancerDetail;
  exists: boolean;
  pending: File | null;
  msg: Message | null;
  onMsg: (m: Message | null) => void;
  onPending: (f: File) => void;
  onChange: (p: FreelancerDetail) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!pending) return setPreview(null);
    const url = URL.createObjectURL(pending);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pending]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (input.current) input.current.value = '';
    const problem = imageProblem(file);
    if (problem) {
      onMsg({ tone: 'error', text: problem === 'type' ? el.app.image.badType : el.app.image.tooBig });
      return;
    }
    // No profile row yet: keep the file and upload it right after the first save.
    if (!exists) {
      onPending(file);
      onMsg({ tone: 'success', text: t.avatarPending });
      return;
    }
    setBusy(true);
    onMsg(null);
    try {
      onChange(await uploadAvatar(file));
      onMsg({ tone: 'success', text: t.avatarDone });
    } catch (e) {
      onMsg({ tone: 'error', text: thrownMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel className="flex flex-wrap items-center gap-6">
      <Avatar name={profile.displayName} src={preview ?? profile.avatarUrl} className="size-24 text-3xl" />
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">
          {profile.displayName || t.newProfile}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {profile.avatarUrl || pending ? t.avatarChange : t.avatarAdd}
          </Button>
          {exists && (
            <Button asChild variant="link" size="sm">
              <Link to={`/freelancers/${profile.username}`}>{t.viewPublic}</Link>
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          aria-label={t.avatarChange}
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <p className="text-xs text-ink-3">{t.avatarHint}</p>
        <Feedback message={msg} />
      </div>
    </Panel>
  );
}

function DetailsForm({ profile, onSaved }: { profile: FreelancerDetail; onSaved: (p: FreelancerDetail) => void }) {
  const cats = useAsync(getCategories, []);
  const [form, setForm] = useState({
    displayName: profile.displayName ?? '',
    title: profile.title ?? '',
    city: profile.city ?? '',
    hourlyRate: profile.hourlyRate == null ? '' : String(profile.hourlyRate),
    bio: profile.bio ?? '',
    skills: profile.skills.join(', '),
  });
  const [selected, setSelected] = useState<string[]>(profile.categories);
  const [msg, setMsg] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const toggle = (slug: string) =>
    setSelected((s) => (s.includes(slug) ? s.filter((x) => x !== slug) : s.length < 10 ? [...s, slug] : s));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMissing(!form.displayName.trim());
    if (!form.displayName.trim()) {
      setMsg(null);
      return document.getElementById('p-name')?.focus();
    }
    setBusy(true);
    setMsg(null);
    try {
      const rate = form.hourlyRate.trim() === '' ? null : Number(form.hourlyRate.replace(',', '.'));
      onSaved(
        await saveMyProfile({
          displayName: form.displayName.trim(),
          title: form.title.trim(),
          city: form.city.trim(),
          hourlyRate: rate != null && Number.isFinite(rate) ? rate : null,
          bio: form.bio.trim(),
          skills: csv(form.skills, 20),
          categories: selected,
        }),
      );
      setMsg({ tone: 'success', text: t.saved });
    } catch (err) {
      setMsg({ tone: 'error', text: thrownMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel>
      <form onSubmit={submit} className="grid gap-5 md:grid-cols-2" aria-label={t.details}>
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px] md:col-span-2">{t.details}</h2>
        <Field id="p-name" label={t.displayName}>
          <input
            id="p-name"
            aria-invalid={missing}
            aria-describedby={missing ? 'p-name-error' : undefined}
            className={authField}
            value={form.displayName}
            onChange={set('displayName')}
            maxLength={80}
          />
          <FieldError id="p-name-error">{missing && t.nameRequired}</FieldError>
        </Field>
        <Field id="p-title" label={t.jobTitle}>
          <input id="p-title" className={authField} value={form.title} onChange={set('title')} maxLength={120} />
        </Field>
        <Field id="p-city" label={t.city}>
          <input id="p-city" className={authField} value={form.city} onChange={set('city')} maxLength={80} />
        </Field>
        <Field id="p-rate" label={t.hourlyRate}>
          <input
            id="p-rate"
            className={authField}
            inputMode="decimal"
            value={form.hourlyRate}
            onChange={set('hourlyRate')}
          />
        </Field>
        <div className="md:col-span-2">
          <Field id="p-bio" label={t.bio}>
            <textarea
              id="p-bio"
              className={`${authField} h-auto !rounded-[22px] py-3`}
              rows={5}
              value={form.bio}
              onChange={set('bio')}
              maxLength={4000}
            />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field id="p-skills" label={t.skills} hint={t.skillsHint}>
            <input id="p-skills" className={authField} value={form.skills} onChange={set('skills')} />
          </Field>
        </div>
        <fieldset className="md:col-span-2">
          <legend className="mb-2 text-sm font-semibold">{t.categories}</legend>
          {cats.error && <RetryNotice text={t.categoriesFailed} onRetry={cats.retry} className="mb-2" />}
          <div className="flex flex-wrap gap-2">
            {(cats.data ?? []).map((c) => (
              <label
                key={c.slug}
                className={cn(
                  'cursor-pointer rounded-full px-4 py-2 text-sm font-semibold shadow-hairline has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bg',
                  selected.includes(c.slug) ? 'bg-solid text-on-solid' : 'bg-surface text-ink-2',
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={selected.includes(c.slug)}
                  onChange={() => toggle(c.slug)}
                />
                {c.name}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-3">{t.categoriesHint}</p>
        </fieldset>
        <div className="flex flex-wrap items-center gap-4 md:col-span-2">
          <Button type="submit" variant="brand" disabled={busy}>
            {busy ? el.app.saving : el.app.save}
          </Button>
          <Feedback message={msg} />
        </div>
      </form>
    </Panel>
  );
}

function PortfolioForm({
  item,
  onSaved,
  onCancel,
}: {
  item: PortfolioItem | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [tags, setTags] = useState(item?.tags.join(', ') ?? '');
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const formRef = useFormFocus(item ? `w-edit-${item.id}` : 'w-new');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMissing(!title.trim());
    if (!title.trim()) return document.getElementById('w-title')?.focus();
    setBusy(true);
    setError(null);
    const input = { title: title.trim(), description: description.trim(), tags: csv(tags, 10), image };
    try {
      await (item ? updatePortfolioItem(item.id, input) : addPortfolioItem(input));
      onSaved();
    } catch (err) {
      setError(thrownMessage(err));
      setBusy(false);
    }
  };

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      className="grid gap-4 rounded-[22px] bg-surface p-6"
      aria-label={item ? t.editWork : t.addWork}
    >
      <h3 className="font-display text-xl font-extrabold">{item ? t.editWork : t.addWork}</h3>
      <Field id="w-title" label={t.workTitle}>
        <input
          id="w-title"
          aria-invalid={missing}
          aria-describedby={missing ? 'w-title-error' : undefined}
          className={authField}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
        />
        <FieldError id="w-title-error">{missing && t.workTitleRequired}</FieldError>
      </Field>
      <Field id="w-desc" label={t.workDescription}>
        <textarea
          id="w-desc"
          className={`${authField} h-auto !rounded-[22px] py-3`}
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={4000}
        />
      </Field>
      <Field id="w-tags" label={t.workTags} hint={t.workTagsHint}>
        <input id="w-tags" className={authField} value={tags} onChange={(e) => setTags(e.target.value)} />
      </Field>
      <Field id="w-image" label={t.workImage} hint={item ? t.workImageKeep : undefined}>
        <input
          id="w-image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setImage(e.target.files?.[0] ?? null)}
          className="rounded-full text-sm focus-visible:ring-[3px] focus-visible:ring-ring file:mr-4 file:rounded-full file:border-0 file:bg-solid file:px-4 file:py-2 file:font-semibold file:text-on-solid"
        />
      </Field>
      <Feedback message={error ? { tone: 'error', text: error } : null} />
      <div className="flex gap-3">
        <Button type="submit" variant="brand" disabled={busy}>
          {busy ? el.app.saving : el.app.save}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {el.app.cancel}
        </Button>
      </div>
    </form>
  );
}

function PortfolioManager() {
  const { data, error, loading, retry } = useAsync(async () => (await getMyProfile()).portfolio, []);
  const [editing, setEditing] = useState<PortfolioItem | 'new' | null>(null);
  const [msg, setMsg] = useState<Message | null>(null);
  const [removing, setRemoving] = useState<Set<number>>(new Set());

  const saved = () => {
    setEditing(null);
    setMsg({ tone: 'success', text: t.workSaved });
    retry();
  };

  const remove = async (item: PortfolioItem) => {
    if (!window.confirm(t.confirmDelete(item.title))) return;
    setRemoving((s) => new Set(s).add(item.id));
    try {
      await deletePortfolioItem(item.id);
      setMsg({ tone: 'success', text: t.workDeleted });
      retry();
    } catch (e) {
      setMsg({ tone: 'error', text: thrownMessage(e) });
      setRemoving((s) => new Set([...s].filter((id) => id !== item.id)));
    }
  };

  return (
    <Panel>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px]">{t.portfolio}</h2>
        {editing === null && (
          <Button id="w-new" variant="brand" size="sm" onClick={() => setEditing('new')}>
            {t.addWork}
          </Button>
        )}
      </div>
      <Feedback message={msg} className="mb-4" />
      {editing !== null && (
        <div className="mb-6">
          <PortfolioForm item={editing === 'new' ? null : editing} onSaved={saved} onCancel={() => setEditing(null)} />
        </div>
      )}
      {error ? (
        <StateBlock kind="error" error={error} onRetry={retry} />
      ) : loading && !data ? (
        <Skeleton className="h-48 rounded-[22px]" />
      ) : !data || data.length === 0 ? (
        <StateBlock kind="empty" title={t.portfolioEmpty} />
      ) : (
        <ul className="list-none p-0 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((w) => (
            <li key={w.id} className="flex flex-col overflow-hidden rounded-[20px] bg-surface">
              <div className="aspect-[4/3] bg-lime/40">
                {w.imageUrl && (
                  <img src={mediaUrl(w.imageUrl) ?? ''} alt="" loading="lazy" className="size-full object-cover" />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <h3 className="font-display text-lg font-extrabold">{w.title}</h3>
                {w.tags.length > 0 && <p className="text-xs text-ink-3">{w.tags.join(' · ')}</p>}
                <div className="mt-auto flex gap-2">
                  <Button id={`w-edit-${w.id}`} variant="outline" size="sm" onClick={() => setEditing(w)}>
                    {el.app.edit}
                  </Button>
                  <Button variant="ghost" size="sm" disabled={removing.has(w.id)} onClick={() => remove(w)}>
                    {el.app.delete}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const DRAFT: FreelancerDetail = {
  username: '',
  displayName: '',
  title: null,
  city: null,
  hourlyRate: null,
  avatarUrl: null,
  skills: [],
  categories: [],
  averageRating: null,
  reviewCount: 0,
  bio: null,
  portfolio: [],
  reviews: [],
};

export default function Profile() {
  const { data, error, loading, retry } = useAsync(getMyProfile, []);
  const [profile, setProfile] = useState<FreelancerDetail | null>(null);
  const [exists, setExists] = useState(true);
  const [pending, setPending] = useState<File | null>(null);
  const [avatarMsg, setAvatarMsg] = useState<Message | null>(null);
  const missing = error?.code === 'PROFILE_REQUIRED';
  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);
  useEffect(() => {
    if (data) {
      setProfile(data);
      setExists(true);
    }
  }, [data]);
  useEffect(() => {
    if (missing) {
      setProfile((p) => p ?? DRAFT);
      setExists(false);
    }
  }, [missing]);
  // Keeps the header in step with a saved name or a new photo.
  useEffect(() => {
    if (profile && exists) publishHeaderProfile({ name: profile.displayName || null, avatarUrl: profile.avatarUrl });
  }, [profile, exists]);

  // The first save creates the profile; a photo picked beforehand is uploaded right after it.
  const saved = async (p: FreelancerDetail) => {
    setExists(true);
    // Show the saved profile right away: the public link needs its username.
    setProfile(p);
    if (pending) {
      const file = pending;
      setPending(null);
      setAvatarMsg(null);
      try {
        setProfile(await uploadAvatar(file));
        setAvatarMsg({ tone: 'success', text: t.avatarDone });
      } catch (e) {
        // The profile is saved either way; the photo can be picked again from the card.
        setAvatarMsg({ tone: 'error', text: thrownMessage(e) });
      }
    }
  };

  return (
    <>
      <AppHead title={t.title} lead={t.lead} />
      {error && !missing ? (
        <StateBlock kind="error" error={error} onRetry={retry} />
      ) : loading || !profile ? (
        <Skeleton className="h-64 rounded-[22px]" />
      ) : (
        <div className="grid gap-6">
          <AvatarCard
            profile={profile}
            exists={exists}
            pending={pending}
            msg={avatarMsg}
            onMsg={setAvatarMsg}
            onPending={setPending}
            onChange={setProfile}
          />
          <DetailsForm profile={profile} onSaved={saved} />
          {exists && <PortfolioManager />}
          <ChatEmailSetting />
        </div>
      )}
    </>
  );
}
