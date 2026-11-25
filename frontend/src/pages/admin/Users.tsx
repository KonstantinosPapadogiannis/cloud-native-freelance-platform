import { useEffect, useState } from 'react';
import el from '@/i18n/el';
import { deleteUser, getUsers, setUserVerified } from '@/api/app';
import type { AdminUser } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ReasonForm } from '@/components/app/ReasonForm';
import { Avatar } from '@/components/public/Avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const t = el.app.admin;

export default function Users() {
  const state = useAsync(getUsers, []);
  const [deciding, setDeciding] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  useEffect(() => {
    document.title = `${t.usersTitle} · ErgoHub`;
  }, []);

  const remove = async (u: AdminUser) => {
    if (!window.confirm(t.confirmDeleteUser(u.username))) return;
    setRemoving(u.id);
    try {
      await deleteUser(u.id);
      setMessage(t.saved);
      state.retry();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setRemoving(null);
    }
  };

  return (
    <>
      <AppHead title={t.usersTitle} />
      {message && <p role="status" className="mb-5 rounded-full bg-lime px-5 py-3 font-semibold">{message}</p>}
      <ListState {...state} empty={t.usersEmpty}>
        {(users) => (
          <ul className="list-none p-0 grid gap-4">
            {users.map((u) => (
              <li key={u.id} className="flex flex-col gap-4 rounded-[22px] bg-white p-5 shadow-hairline">
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar name={u.username} />
                  <div className="mr-auto">
                    <p className="font-semibold">{u.username}</p>
                    <p className="text-sm text-ink-3">
                      {u.email} · {el.app.roles[u.role]}
                    </p>
                  </div>
                  <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', u.verified ? 'bg-lime' : 'bg-ink/10 text-ink-2')}>
                    {u.verified ? t.verified : t.unverified}
                  </span>
                  <div className="flex gap-2">
                    <Button variant={u.verified ? 'outline' : 'brand'} size="sm" onClick={() => setDeciding(deciding === u.id ? null : u.id)}>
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
                      setMessage(t.saved);
                      state.retry();
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </ListState>
    </>
  );
}
