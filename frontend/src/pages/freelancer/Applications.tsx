import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { CvAttachment } from '@/components/app/CvAttachment';
import { getConversations, getMyApplications } from '@/api/app';
import { conversationPath } from '@/lib/chat';
import { Button } from '@/components/ui/button';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { StatusPill } from '@/components/app/StatusPill';

export default function Applications() {
  const t = el.app.freelancer;
  const state = useAsync(getMyApplications, []);
  // The client starts the conversation, so the link appears only once one exists.
  const chats = useAsync(getConversations, []);
  useEffect(() => {
    document.title = `${t.applicationsTitle} · ErgoHub`;
  }, [t.applicationsTitle]);

  return (
    <>
      <AppHead title={t.applicationsTitle} />
      <ListState {...state} empty={t.applicationsEmpty}>
        {(items) => (
          <ul className="list-none p-0 grid gap-5 xl:grid-cols-2">
            {items.map((a) => (
              <li key={a.id} className="flex flex-col gap-3 rounded-[22px] bg-surface p-6 shadow-hairline">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="font-display text-xl font-extrabold tracking-[-0.5px]">{a.projectTitle}</h3>
                  <StatusPill status={a.applicationStatus} />
                </div>
                {a.cover_letter && <p className="line-clamp-3 text-ink-2">{a.cover_letter}</p>}
                {a.created_at && <p className="text-sm text-ink-3">{t.sentOn(formatDate(a.created_at))}</p>}
                {chats.data?.some((c) => c.projectId === a.project_id && c.freelancerUsername === a.freelancer) && (
                  <Button asChild variant="outline" size="sm" className="self-start">
                    <Link
                      to={conversationPath('freelancer', a.project_id, a.freelancer)}
                      aria-label={el.app.messenger.openChatAbout(a.projectTitle)}
                    >
                      {el.app.messenger.openChat}
                    </Link>
                  </Button>
                )}
                {a.cvFilePath && (
                  <CvAttachment application={{ ...a, cvFilePath: a.cvFilePath }} subject={`«${a.projectTitle}»`} />
                )}
              </li>
            ))}
          </ul>
        )}
      </ListState>
    </>
  );
}
