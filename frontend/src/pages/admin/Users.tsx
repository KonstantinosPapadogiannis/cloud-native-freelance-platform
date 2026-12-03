import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { deleteUser, getUsers, setUserVerified } from '@/api/app';
import type { AdminUser } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { FilterBar, FilterSelect } from '@/components/app/FilterBar';
import { Pager } from '@/components/app/Pager';
import { usePaged } from '@/hooks/usePaged';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { StateBlock } from '@/components/public/StateBlock';
import { ListState } from '@/components/app/ListState';
import { ReasonForm } from '@/components/app/ReasonForm';
import { Avatar } from '@/components/public/Avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getSession } from '@/lib/session';
import { ConfirmDialog } from '@/components/app/ConfirmDialog';
import { UserForm } from './UserForm';
import { fullName } from './fullName';

const t = el.app.admin;
const f = t.filters;
const PAGE_SIZE = 20;

/** Lower case without accents, so «δεσποινα» finds «Δέσποινα». */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export default function Users() {
  const state = useAsync(getUsers, [], { refreshMs: 30_000 });
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const verified = params.get('verified') ?? '';
  const setVerified = (v: string) => setParams(v ? { verified: v } : {}, { replace: true });
  const all = useMemo(() => state.data ?? [], [state.data]);
  const filtered = useMemo(() => {
    const q = fold(query.trim());
    return all.filter(
      (u) =>
        (!q || [u.displayName, u.username, u.email].some((v) => fold(v).includes(q))) &&
        (!role || u.role === role) &&
        (verified === '' || (verified === 'yes' ? u.verified : !u.verified)),
    );
  }, [all, query, role, verified]);
  const paged = usePaged(filtered, PAGE_SIZE, `${query}|${role}|${verified}`);
  const [deciding, setDeciding] = useState<number | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [editing, setEditing] = useState<AdminUser | 'new' | null>(null);
  // Your own role and account are changed from your account page, never from this list.
  const me = useMemo(() => getSession()?.username ?? null, []);
  useEffect(() => {
    document.title = `${t.usersTitle} · ErgoHub`;
  }, []);

  /** Rejects on refusal, so the dialog keeps the reason next to the button that caused it. */
  const remove = async (u: AdminUser) => {
    await deleteUser(u.id);
    setEditing((open) => (open !== 'new' && open?.id === u.id ? null : open));
    setMessage({ tone: 'success', text: t.userDeleted });
    state.refresh();
  };

  return (
    <>
      <AppHead title={t.usersTitle}>
        <div className="flex flex-wrap items-center gap-4">
          <UpdatedAgo at={state.updatedAt} />
          {editing === null && (
            <Button id="us-new" variant="brand" onClick={() => setEditing('new')}>
              {t.newUser}
            </Button>
          )}
        </div>
      </AppHead>
      <Feedback message={message} className="mb-5" />
      {editing !== null && (
        <UserForm
          key={editing === 'new' ? 'new' : editing.id}
          user={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={(done) => {
            setEditing(null);
            setMessage(done);
            state.refresh();
          }}
        />
      )}
      {all.length > 0 && (
        <FilterBar
          query={query}
          onQuery={setQuery}
          placeholder={f.usersPlaceholder}
          count={f.count(filtered.length, all.length)}
        >
          <FilterSelect
            label={f.role}
            value={role}
            onChange={setRole}
            options={[
              { value: '', label: f.allRoles },
              ...(['ADMIN', 'CLIENT', 'FREELANCER'] as const).map((r) => ({ value: r, label: f.roleOptions[r] })),
            ]}
          />
          <FilterSelect
            label={f.verified}
            value={verified}
            onChange={setVerified}
            options={[
              { value: '', label: f.allVerified },
              { value: 'yes', label: f.onlyVerified },
              { value: 'no', label: f.onlyPending },
            ]}
          />
        </FilterBar>
      )}
      <ListState {...state} empty={t.usersEmpty}>
        {() =>
          filtered.length === 0 ? (
            <StateBlock kind="empty" title={f.noMatches} />
          ) : (
            <>
              <ul className="list-none p-0 grid gap-4">
                {paged.slice.map((u) => {
                  const own = u.username === me;
                  return (
                    <li key={u.id} className="flex flex-col gap-4 rounded-[22px] bg-surface p-5 shadow-hairline">
                      <div className="flex flex-wrap items-center gap-4">
                        <Avatar name={u.displayName} src={u.avatarUrl} />
                        <div className="mr-auto min-w-0">
                          <p className="font-semibold">{u.displayName}</p>
                          <p className="text-sm text-ink-3">
                            {u.displayName !== u.username && `${u.username} · `}
                            {u.email} · {el.app.roles[u.role]}
                          </p>
                        </div>
                        {own && (
                          <span className="rounded-full px-3 py-1 text-xs font-semibold shadow-[inset_0_0_0_1.5px_var(--ink)]">
                            {t.you}
                          </span>
                        )}
                        <span
                          className={cn(
                            'rounded-full px-3 py-1 text-xs font-semibold',
                            u.verified ? 'bg-lime text-on-lime' : 'bg-ink/10 text-ink-2',
                          )}
                        >
                          {u.verified ? t.verified : t.unverified}
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {/* Revoking your own approval signs you out for good, like a self-demotion. */}
                          {!own && (
                            <Button
                              variant={u.verified ? 'outline' : 'brand'}
                              size="sm"
                              aria-label={u.verified ? t.revokeFor(fullName(u)) : t.verifyFor(fullName(u))}
                              onClick={() => setDeciding(deciding === u.id ? null : u.id)}
                            >
                              {u.verified ? t.revoke : t.verify}
                            </Button>
                          )}
                          {!own && (
                            <Button
                              id={`us-edit-${u.id}`}
                              variant="outline"
                              size="sm"
                              aria-label={t.editUserFor(fullName(u))}
                              onClick={() => setEditing(u)}
                            >
                              {el.app.edit}
                            </Button>
                          )}
                          {!own && u.role !== 'ADMIN' && (
                            <ConfirmDialog
                              trigger={
                                <Button variant="ghost" size="sm" aria-label={t.deleteUserFor(fullName(u))}>
                                  {t.deleteUser}
                                </Button>
                              }
                              title={t.confirmDeleteUser(fullName(u))}
                              description={t.deleteUserText}
                              confirmLabel={t.deleteUserConfirm}
                              onConfirm={() => remove(u)}
                            />
                          )}
                        </div>
                      </div>
                      {deciding === u.id && (
                        <ReasonForm
                          label={t.reasonLabel}
                          defaultReason={u.verified ? undefined : t.defaultVerifyReason}
                          submitLabel={u.verified ? t.revoke : t.verify}
                          onCancel={() => setDeciding(null)}
                          onSubmit={async (reason) => {
                            await setUserVerified(u.username, !u.verified, reason);
                            setDeciding(null);
                            setMessage({ tone: 'success', text: t.saved });
                            state.refresh();
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              <Pager page={paged.page} pages={paged.pages} onChange={paged.setPage} />
            </>
          )
        }
      </ListState>
    </>
  );
}
