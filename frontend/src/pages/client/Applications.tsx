import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { decideApplication, downloadCv, getApplicationsToMyProjects } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { StatusPill } from '@/components/app/StatusPill';
import { Button } from '@/components/ui/button';

/** The download keeps the extension of the uploaded file. */
const cvExtension = (path: string | null) => /\.[a-z0-9]+$/i.exec(path ?? '')?.[0].toLowerCase() ?? '';

const t = el.app.client;

export default function Applications() {
  const state = useAsync(getApplicationsToMyProjects, []);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    document.title = `${t.applicationsTitle} · ErgoHub`;
  }, []);

  const decide = async (id: number, decision: 'approve' | 'reject') => {
    setBusy(id);
    try {
      await decideApplication(id, decision);
      setMessage({ tone: 'success', text: t.decided });
      state.refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <AppHead title={t.applicationsTitle} />
      <Feedback message={message} className="mb-5" />
      <ListState {...state} empty={t.applicationsEmpty}>
        {(items) => (
          <ul className="list-none p-0 grid gap-5 xl:grid-cols-2">
            {items.map((a) => (
              <li key={a.id} className="flex flex-col gap-3 rounded-[22px] bg-surface p-6 shadow-hairline">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-xl font-extrabold tracking-[-0.5px]">{a.projectTitle}</h3>
                    <p className="text-sm text-ink-3">
                      {t.from(a.freelancer)}
                      {a.created_at && ` · ${formatDate(a.created_at)}`}
                    </p>
                  </div>
                  <StatusPill status={a.applicationStatus} />
                </div>
                {a.cover_letter && <p className="text-ink-2">{a.cover_letter}</p>}
                <div className="flex flex-wrap gap-2">
                  {a.applicationStatus === 'WAITING' && (
                    <>
                      <Button variant="brand" size="sm" disabled={busy === a.id} aria-label={t.approveFor(a.freelancer, a.projectTitle)} onClick={() => decide(a.id, 'approve')}>{t.approve}</Button>
                      <Button variant="outline" size="sm" disabled={busy === a.id} aria-label={t.rejectFor(a.freelancer, a.projectTitle)} onClick={() => decide(a.id, 'reject')}>{t.reject}</Button>
                    </>
                  )}
                  {a.applicationStatus === 'APPROVED' && (
                    <Button asChild variant="brand" size="sm">
                      <Link to={`/client/messages?project=${a.project_id}`}>{el.app.messenger.openChat}</Link>
                    </Button>
                  )}
                  {a.cvFilePath && (
                    <Button variant="ghost" size="sm" aria-label={t.cvFor(a.freelancer, a.projectTitle)} onClick={() => downloadCv(a.id, `cv-${a.freelancer}${cvExtension(a.cvFilePath)}`).catch((e: Error) => setMessage({ tone: 'error', text: e.message }))}>
                      {t.cv}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ListState>
    </>
  );
}
