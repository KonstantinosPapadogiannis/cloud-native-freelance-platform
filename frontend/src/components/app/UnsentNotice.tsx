import { Link, useLocation } from 'react-router-dom';
import { XIcon } from 'lucide-react';
import el from '@/i18n/el';
import { conversationOf, hideUnsent, useOutbox } from '@/lib/outbox';
import { getSession } from '@/lib/session';

const t = el.app.messenger;

/** Says on any page that a message did not go out. The messages page says it in its own place. */
export function UnsentNotice() {
  const { pathname } = useLocation();
  const session = getSession();
  const waiting = useOutbox(session?.username).unsent.filter((m) => !m.hidden);
  if (!session || pathname.endsWith('/messages') || !waiting.length) return null;
  return (
    // Above the assistant on a narrow screen, centred on a wide one: the corners hold the theme switch and the assistant.
    // data-ui brings the app's resets; data-slot keeps it from being taken for a page root.
    <div
      data-ui="v2"
      data-slot="unsent-notice"
      className="fixed inset-x-4 bottom-24 z-40 flex flex-col gap-2 md:inset-x-auto md:bottom-8 md:left-1/2 md:w-96 md:-translate-x-1/2"
    >
      {waiting.map((m) => (
        <div
          key={conversationOf(m)}
          role="alert"
          className="flex items-start gap-2 rounded-[22px] bg-surface py-3 pl-4 pr-2 text-sm text-ink shadow-panel ring-1 ring-ink/10"
        >
          <p className="m-0 flex-1 py-1">
            {t.unsent(m.name, m.projectTitle)}{' '}
            <Link
              className="font-semibold underline"
              to={{
                pathname: `/${session.role.toLowerCase()}/messages`,
                search: new URLSearchParams({ project: String(m.projectId), freelancer: m.freelancer }).toString(),
              }}
            >
              {t.openChat}
            </Link>
          </p>
          <button
            type="button"
            aria-label={t.hideNotice}
            onClick={() => hideUnsent(m)}
            className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-ink/5"
          >
            <XIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
