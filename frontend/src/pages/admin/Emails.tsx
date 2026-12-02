import { useEffect, useState } from 'react';
import el from '@/i18n/el';
import { getMails } from '@/api/app';
import type { MailQuery, MailType } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { AppHead } from '@/components/app/Panel';
import { FilterBar, FilterSelect } from '@/components/app/FilterBar';
import { ListState } from '@/components/app/ListState';
import { Pager } from '@/components/app/Pager';
import { StatusPill } from '@/components/app/StatusPill';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';

const t = el.app.admin;
const f = t.filters;
const col = t.emailColumns;
const PAGE_SIZE = 20;
const SEARCH_DELAY_MS = 300;
const types = Object.keys(t.mailType) as MailType[];

const th = 'border-0 border-b border-solid border-ink-2/20 px-4 py-3 text-sm font-semibold text-ink-2';
const td = 'border-0 border-b border-solid border-ink-2/10 px-4 py-3 align-middle';

/** Every email the platform tried to send, newest first, filtered and paged on the server. */
export default function Emails() {
  const [query, setQuery] = useState('');
  const [recipient, setRecipient] = useState('');
  const [status, setStatus] = useState<MailQuery['status']>('');
  const [type, setType] = useState<MailQuery['type']>('');
  const [page, setPage] = useState(1);

  // The search runs once typing pauses, and a new search starts from the first page.
  useEffect(() => {
    const next = query.trim();
    if (next === recipient) return;
    const id = setTimeout(() => {
      setRecipient(next);
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(id);
  }, [query, recipient]);

  const state = useAsync(
    () => getMails({ status, recipient, type, page: page - 1, size: PAGE_SIZE }),
    [status, recipient, type, page],
    { refreshMs: 30_000 },
  );

  useEffect(() => {
    document.title = `${t.emailsTitle} · ErgoHub`;
  }, []);

  const filtered = status !== '' || type !== '' || recipient !== '';
  const total = state.data?.total;

  return (
    <>
      <AppHead title={t.emailsTitle}>
        <UpdatedAgo at={state.updatedAt} />
      </AppHead>
      <FilterBar
        query={query}
        onQuery={setQuery}
        placeholder={f.emailsPlaceholder}
        count={total === undefined ? '' : f.emailsCount(total)}
      >
        <FilterSelect
          label={f.status}
          value={status}
          onChange={(v) => {
            setStatus(v as MailQuery['status']);
            setPage(1);
          }}
          options={[
            { value: '', label: f.allStatuses },
            { value: 'sent', label: f.onlySent },
            { value: 'failed', label: f.onlyFailed },
          ]}
        />
        <FilterSelect
          label={f.type}
          value={type}
          onChange={(v) => {
            setType(v as MailQuery['type']);
            setPage(1);
          }}
          options={[{ value: '', label: f.allTypes }, ...types.map((m) => ({ value: m, label: t.mailType[m] }))]}
        />
      </FilterBar>
      <ListState {...state} data={state.data?.items ?? null} empty={filtered ? f.noMatches : t.emailsEmpty}>
        {(mails) => (
          <div
            role="region"
            aria-label={t.emailsTitle}
            tabIndex={0}
            className="overflow-x-auto rounded-[22px] bg-surface shadow-hairline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <table className="w-full min-w-[760px] border-collapse text-left">
              <caption className="sr-only">{t.emailsCaption}</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    {col.recipient}
                  </th>
                  <th scope="col" className={th}>
                    {col.subject}
                  </th>
                  <th scope="col" className={th}>
                    {col.type}
                  </th>
                  <th scope="col" className={th}>
                    {col.sentAt}
                  </th>
                  <th scope="col" className={th}>
                    {col.status}
                  </th>
                </tr>
              </thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {mails.map((m) => (
                  <tr key={m.id}>
                    <td className={`${td} whitespace-nowrap font-semibold`}>{m.recipient}</td>
                    <td className={`${td} w-full max-w-0 text-ink-2`}>
                      <span className="block truncate" title={m.subject}>
                        {m.subject}
                      </span>
                    </td>
                    <td className={`${td} whitespace-nowrap text-sm text-ink-2`}>{t.mailType[m.mailType]}</td>
                    <td className={`${td} whitespace-nowrap text-sm tabular-nums text-ink-2`}>
                      <time dateTime={m.sentAt}>{formatDateTime(m.sentAt)}</time>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      <StatusPill status={m.sent ? 'SENT' : 'FAILED'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ListState>
      {!state.error && <Pager page={page} pages={state.data?.totalPages ?? 0} onChange={setPage} />}
    </>
  );
}
