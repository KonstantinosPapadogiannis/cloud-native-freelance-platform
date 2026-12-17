import { useEffect, useMemo, useState } from 'react';
import { Feedback, type Message } from '@/components/app/Feedback';
import { ReportChat } from '@/components/app/ReportChat';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { getReports, updateReport } from '@/api/app';
import type { Report, ReportStatus } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { AppHead } from '@/components/app/Panel';
import { FilterBar, FilterSelect } from '@/components/app/FilterBar';
import { Pager } from '@/components/app/Pager';
import { usePaged } from '@/hooks/usePaged';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { StateBlock } from '@/components/public/StateBlock';
import { ListState } from '@/components/app/ListState';
import { authField } from '@/components/public/AuthShell';
import { Button } from '@/components/ui/button';

const t = el.app.admin;
const f = t.filters;
const PAGE_SIZE = 12;
const statuses = Object.keys(t.reportStatus) as ReportStatus[];

/**
 * A form field that follows the report until the admin edits it, so a reload of the list never leaves an old value
 * behind to be saved over a newer one. `base` is what the edit started from, `seen` the last value of the report.
 */
function useReportField<T extends string>(server: T) {
  const [field, setField] = useState({ value: server, base: server, seen: server });
  if (field.seen !== server) {
    setField({ value: field.value === field.base ? server : field.value, base: server, seen: server });
  }
  return {
    value: field.value,
    changed: field.value.trim() !== field.base.trim(),
    set: (value: T) => setField((f) => ({ ...f, value })),
    /** After saving `sent`. A blank one keeps what is stored; anything typed during the request stays. */
    saved: (sent: T) =>
      setField((f) => {
        const stored = (sent || f.seen) as T;
        return { ...f, base: stored, value: f.value.trim() === sent ? stored : f.value };
      }),
  };
}

function ReportCard({ report, onSaved }: { report: Report; onSaved: () => void }) {
  const status = useReportField<ReportStatus>(report.status);
  const response = useReportField(report.adminResponse ?? '');
  const reply = useReportField(report.reporterReply ?? '');
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const sent = { status: status.value, response: response.value.trim(), reply: reply.value.trim() };
    try {
      // an untouched reply is left out: sending it back would undo a newer correction and notify the reporter
      await updateReport(report.id, sent.status, sent.response, reply.changed ? sent.reply : undefined);
      status.saved(sent.status);
      response.saved(sent.response);
      reply.saved(sent.reply);
      setMessage({ tone: 'success', text: t.saved });
      onSaved();
    } catch (err) {
      setMessage({ tone: 'error', text: thrownMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-[22px] bg-surface p-6 shadow-hairline">
      <h3 className="font-display text-xl font-extrabold tracking-[-0.5px]">{report.projectTitle}</h3>
      <p className="text-sm text-ink-3">
        {t.reportBy(report.reporterUsername)} · {formatDate(report.createdAt)}
      </p>
      <p className="my-3 text-ink-2">{report.description}</p>
      {report.conversationFreelancer && (
        <div className="mb-4 flex flex-col items-start gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={chatOpen}
            onClick={() => setChatOpen(!chatOpen)}
          >
            {chatOpen ? t.chat.hide : t.chat.show}
          </Button>
          {chatOpen && <ReportChat report={report} />}
        </div>
      )}
      <form onSubmit={save} className="flex flex-col gap-3" aria-label={report.projectTitle}>
        <label htmlFor={`st-${report.id}`} className="sr-only">
          {t.reportStatusFor(report.projectTitle)}
        </label>
        <select
          id={`st-${report.id}`}
          className={authField}
          value={status.value}
          onChange={(e) => status.set(e.target.value as ReportStatus)}
        >
          {statuses.map((s) => (
            <option key={s} value={s}>
              {t.reportStatus[s]}
            </option>
          ))}
        </select>
        <label htmlFor={`rr-${report.id}`} className="text-sm font-semibold">
          {t.reporterReply}
        </label>
        <p id={`rh-${report.id}`} className="-mt-2 text-sm text-ink-3">
          {t.reporterReplyHint}
        </p>
        <textarea
          id={`rr-${report.id}`}
          rows={3}
          maxLength={2000}
          aria-describedby={`rh-${report.id}`}
          className={`${authField} h-auto !rounded-[22px] py-3`}
          value={reply.value}
          onChange={(e) => reply.set(e.target.value)}
        />
        {report.reporterReplyAt && (
          <p className="-mt-2 text-xs text-ink-3">
            {t.reporterReplyAnswered(formatDate(report.reporterReplyAt))}
            {report.reporterReplyUpdatedAt &&
              ` · ${t.reporterReplyCorrected(formatDate(report.reporterReplyUpdatedAt))}`}
          </p>
        )}
        <label htmlFor={`rs-${report.id}`} className="text-sm font-semibold">
          {t.response}
        </label>
        <textarea
          id={`rs-${report.id}`}
          rows={3}
          maxLength={2000}
          className={`${authField} h-auto !rounded-[22px] py-3`}
          value={response.value}
          onChange={(e) => response.set(e.target.value)}
        />
        <div className="flex items-center gap-4">
          <Button type="submit" variant="brand" size="sm" disabled={busy}>
            {el.app.save}
          </Button>
          <Feedback message={message} />
        </div>
      </form>
    </li>
  );
}

export default function Reports() {
  const state = useAsync(getReports, [], { refreshMs: 30_000 });
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const all = useMemo(() => state.data ?? [], [state.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (r) =>
        (!q ||
          r.projectTitle.toLowerCase().includes(q) ||
          r.reporterUsername.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q)) &&
        (!status || r.status === status),
    );
  }, [all, query, status]);
  const paged = usePaged(filtered, PAGE_SIZE, `${query}|${status}`);
  useEffect(() => {
    document.title = `${t.reportsTitle} · ErgoHub`;
  }, []);
  return (
    <>
      <AppHead title={t.reportsTitle}>
        <UpdatedAgo at={state.updatedAt} />
      </AppHead>
      {all.length > 0 && (
        <FilterBar
          query={query}
          onQuery={setQuery}
          placeholder={f.reportsPlaceholder}
          count={f.count(filtered.length, all.length)}
        >
          <FilterSelect
            label={f.status}
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: f.allStatuses },
              ...statuses.map((s) => ({ value: s, label: t.reportStatus[s] })),
            ]}
          />
        </FilterBar>
      )}
      <ListState {...state} empty={t.reportsEmpty}>
        {() =>
          filtered.length === 0 ? (
            <StateBlock kind="empty" title={f.noMatches} />
          ) : (
            <>
              <ul className="list-none p-0 grid grid-cols-1 gap-5 xl:grid-cols-2">
                {paged.slice.map((r) => (
                  <ReportCard key={r.id} report={r} onSaved={state.refresh} />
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
