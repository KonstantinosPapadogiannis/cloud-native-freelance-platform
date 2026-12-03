import { useCallback, useEffect, useId, useState } from 'react';
import el from '@/i18n/el';
import { MESSAGE_PAGE_SIZE, getReportMessages } from '@/api/app';
import type { ApiError } from '@/api/client';
import type { ChatMessage, Report } from '@/api/appTypes';
import { reportAttachmentUrl } from '@/lib/chat';
import { formatDateTime } from '@/lib/format';
import { Attachment } from '@/components/app/Attachment';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const t = el.app.admin.chat;

const byAge = (a: ChatMessage, b: ChatMessage) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id - b.id;

const merge = (shown: ChatMessage[], page: ChatMessage[]) =>
  [...new Map([...shown, ...page].map((m) => [m.id, m])).values()].sort(byAge);

/** The conversation an open report is about, for the admin to read. Nothing here writes or marks as read. */
export function ReportChat({ report }: { report: Report }) {
  const headingId = useId();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const loadNewest = useCallback(async () => {
    setFailure(null);
    try {
      const page = await getReportMessages(report.id, 0);
      setMessages(page.messages);
      setHasOlder(page.total > page.messages.length);
    } catch (err) {
      setFailure(err as ApiError);
    }
  }, [report.id]);

  useEffect(() => {
    void loadNewest();
  }, [loadNewest]);

  const loadOlder = async (shown: ChatMessage[]) => {
    setBusy(true);
    setFailure(null);
    try {
      let merged = shown;
      // Messages sent since the last fetch push older ones to later pages, so go on until one turns up.
      for (let page = Math.floor(shown.length / MESSAGE_PAGE_SIZE); ; page++) {
        const result = await getReportMessages(report.id, page);
        merged = merge(merged, result.messages);
        const end = page * MESSAGE_PAGE_SIZE + result.messages.length >= result.total;
        if (end || byAge(merged[0], shown[0]) < 0) {
          setHasOlder(!end);
          break;
        }
      }
      setMessages(merged);
    } catch (err) {
      setFailure(err as ApiError);
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby={headingId} className="w-full rounded-[22px] bg-bg p-4 shadow-hairline">
      <h4 id={headingId} className="font-display text-base font-extrabold">
        {t.title(report.conversationFreelancer ?? '')}
      </h4>
      <p className="mb-3 text-sm text-ink-3">{t.readOnly}</p>
      {messages === null ? (
        failure ? (
          <StateBlock kind="error" error={failure} onRetry={() => void loadNewest()} />
        ) : (
          <LoadingStatus className="grid gap-3">
            <Skeleton className="h-10 w-2/3 rounded-3xl" />
            <Skeleton className="h-10 w-1/2 rounded-3xl" />
          </LoadingStatus>
        )
      ) : messages.length === 0 ? (
        <p className="text-ink-2">{t.empty}</p>
      ) : (
        // Focusable, so a long history can be scrolled with the keyboard.
        <div role="group" aria-labelledby={headingId} tabIndex={0} className="max-h-96 overflow-y-auto">
          {failure && (
            <p role="alert" className="mb-2 text-sm font-medium text-danger">
              {failure.message}
            </p>
          )}
          {hasOlder && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mb-3"
              disabled={busy}
              onClick={() => void loadOlder(messages)}
            >
              {el.app.messenger.loadOlder}
            </Button>
          )}
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {messages.map((m) => (
              <li key={m.id}>
                <p className="flex flex-wrap items-baseline gap-2 text-xs text-ink-3">
                  <span className="font-bold text-ink">{m.sender}</span>
                  <time dateTime={m.timestamp}>{formatDateTime(m.timestamp)}</time>
                </p>
                {m.content && <p className="whitespace-pre-wrap break-words text-ink-2">{m.content}</p>}
                {m.attachment && (
                  <div className="mt-1 w-80 max-w-full rounded-[18px] bg-surface p-1.5">
                    <Attachment file={m.attachment} url={reportAttachmentUrl(report.id, m.id)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
