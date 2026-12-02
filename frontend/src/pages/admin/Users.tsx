import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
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

const t = el.app.admin;
const f = t.filters;
const PAGE_SIZE = 20;

/** Lower case without accents, so «δεσποινα» finds «Δέσποινα». */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
/** The username is added only when it says something the name does not. */
const fullName = (u: AdminUser) => (u.displayName === u.username ? u.username : `${u.displayName} (${u.username})`);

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
  const [removing, setRemoving] = useState<number | null>(null);
  useEffect(() => {
    document.title = `${t.usersTitle} · ErgoHub`;
  }, []);

  const remove = async (u: AdminUser) => {
    if (!window.confirm(t.confirmDeleteUser(fullName(u)))) return;
    setRemoving(u.id);
    try {
      await deleteUser(u.id);
      setMessage({ tone: 'success', text: t.saved });
      state.refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: thrownMessage(e) });
    } finally {
      setRemoving(null);
    }
  };

  return (
    <>
      <AppHead title={t.usersTitle}>
        <UpdatedAgo at={state.updatedAt} />
      </AppHead>
      <Feedback message={message} className="mb-5" />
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
              ...(['ADMIN', 'CLIENT', 'FREELANCER'] as const).map((r) => ({ value: r, label: el.app.roles[r] })),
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
                {paged.slice.map((u) => (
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
                      <span
                        className={cn(
                          'rounded-full px-3 py-1 text-xs font-semibold',
                          u.verified ? 'bg-lime text-on-lime' : 'bg-ink/10 text-ink-2',
                        )}
                      >
                        {u.verified ? t.verified : t.unverified}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          variant={u.verified ? 'outline' : 'brand'}
                          size="sm"
                          aria-label={u.verified ? t.revokeFor(fullName(u)) : t.verifyFor(fullName(u))}
                          onClick={() => setDeciding(deciding === u.id ? null : u.id)}
                        >
                          {u.verified ? t.revoke : t.verify}
                        </Button>
                        {u.role !== 'ADMIN' && (
                          <Button variant="ghost" size="sm" disabled={removing === u.id} onClick={() => remove(u)}>
                            {t.deleteUser}
                          </Button>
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
                ))}
              </ul>
              <Pager page={paged.page} pages={paged.pages} onChange={paged.setPage} />
            </>
          )
        }
      </ListState>
    </>
  );
}
