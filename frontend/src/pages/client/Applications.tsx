import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { CvAttachment } from '@/components/app/CvAttachment';
import { decideApplication, getApplicationsToMyProjects, getConversations } from '@/api/app';
import type { Application } from '@/api/appTypes';
import { conversationPath } from '@/lib/chat';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { StatusPill } from '@/components/app/StatusPill';
import { Button } from '@/components/ui/button';

const t = el.app.client;

export default function Applications() {
  const state = useAsync(getApplicationsToMyProjects, []);
  // Conversations only add links to history; without them the page still works.
  const chats = useAsync(getConversations, []);
  const canChat = (a: Application) =>
    a.applicationStatus === 'APPROVED' ||
    (a.applicationStatus === 'WAITING' && a.projectStatus === 'APPROVED') ||
    !!chats.data?.some((c) => c.projectId === a.project_id && c.freelancerUsername === a.freelancer);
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
      chats.refresh();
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
                  {canChat(a) && (
                    <Button asChild variant={a.applicationStatus === 'APPROVED' ? 'brand' : 'outline'} size="sm">
                      <Link
                        to={conversationPath('client', a.project_id, a.freelancer)}
                        aria-label={el.app.messenger.openChatWith(a.freelancer, a.projectTitle)}
                      >
                        {el.app.messenger.openChat}
                      </Link>
                    </Button>
                  )}
                </div>
                {a.cvFilePath && (
                  <CvAttachment application={{ ...a, cvFilePath: a.cvFilePath }} subject={`${a.freelancer}, «${a.projectTitle}»`} />
                )}
              </li>
            ))}
          </ul>
        )}
      </ListState>
    </>
  );
}
