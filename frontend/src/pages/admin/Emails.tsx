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

// No border-solid: the theme has a colour named "solid", so that class would also reset the border colour.
const th = 'border-b border-ink-2/20 px-3 py-3 text-sm font-semibold text-ink-2 first:pl-5 last:pr-5';
// Below xl each row wraps into three lines (recipient and status, subject, type and date); from xl it is a table row.
const td = 'p-0 xl:border-b xl:border-ink-2/10 xl:px-3 xl:py-3 xl:align-middle xl:first:pl-5 xl:last:pr-5';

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
          options={[{ value: '', label: f.allTypes }, ...types.map((m) => ({ value: m, label: f.typeOptions[m] }))]}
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
            <table className="w-full border-collapse text-left max-xl:block">
              <caption className="sr-only">{t.emailsCaption}</caption>
              <thead className="max-xl:sr-only">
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
              <tbody className="max-xl:block [&>tr:last-child]:border-b-0 [&>tr:last-child>td]:border-b-0">
                {mails.map((m) => (
                  <tr
                    key={m.id}
                    className="max-xl:flex max-xl:flex-wrap max-xl:items-center max-xl:gap-x-3 max-xl:gap-y-1 max-xl:border-b max-xl:border-ink-2/10 max-xl:px-5 max-xl:py-4"
                  >
                    {/* Sized by its content, so a long address pushes the status pill down instead of breaking. */}
                    <td className={`${td} font-semibold max-xl:order-1 max-xl:min-w-0 max-xl:grow`}>
                      <span className="xl:block xl:max-w-[14rem] xl:truncate 2xl:max-w-[17rem]" title={m.recipient}>
                        {m.recipient}
                      </span>
                    </td>
                    <td className={`${td} text-ink-2 max-xl:order-3 max-xl:basis-full xl:min-w-[16rem]`}>
                      <span className="line-clamp-2" title={m.subject}>
                        {m.subject}
                      </span>
                    </td>
                    <td
                      className={`${td} text-sm text-ink-3 max-xl:order-4 max-xl:min-w-0 max-xl:flex-1 xl:text-ink-2 xl:[overflow-wrap:normal]`}
                    >
                      {t.mailType[m.mailType]}
                    </td>
                    <td
                      className={`${td} whitespace-nowrap text-sm tabular-nums text-ink-3 max-xl:order-5 xl:text-ink-2`}
                    >
                      <time dateTime={m.sentAt}>{formatDateTime(m.sentAt)}</time>
                    </td>
                    <td className={`${td} whitespace-nowrap max-xl:order-2 max-xl:shrink-0`}>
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
