import { useEffect, useState } from 'react';
import el from '@/i18n/el';
import { getReports, updateReport } from '@/api/app';
import type { Report, ReportStatus } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { authField } from '@/components/public/AuthShell';
import { Button } from '@/components/ui/button';

const t = el.app.admin;
const statuses = Object.keys(t.reportStatus) as ReportStatus[];

function ReportCard({ report, onSaved }: { report: Report; onSaved: () => void }) {
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [response, setResponse] = useState(report.adminResponse ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateReport(report.id, status, response.trim());
      setMessage(t.saved);
      onSaved();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-[22px] bg-white p-6 shadow-hairline">
      <h3 className="font-display text-xl font-extrabold tracking-[-0.5px]">{report.projectTitle}</h3>
      <p className="text-sm text-ink-3">
        {t.reportBy(report.reporterUsername)} · {formatDate(report.createdAt)}
      </p>
      <p className="my-3 text-ink-2">{report.description}</p>
      <form onSubmit={save} className="flex flex-col gap-3" aria-label={report.projectTitle}>
        <label htmlFor={`st-${report.id}`} className="sr-only">
          {el.app.status.PENDING}
        </label>
        <select id={`st-${report.id}`} className={authField} value={status} onChange={(e) => setStatus(e.target.value as ReportStatus)}>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {t.reportStatus[s]}
            </option>
          ))}
        </select>
        <label htmlFor={`rs-${report.id}`} className="text-sm font-semibold">
          {t.response}
        </label>
        <textarea id={`rs-${report.id}`} rows={3} maxLength={2000} className={`${authField} h-auto !rounded-[22px] py-3`} value={response} onChange={(e) => setResponse(e.target.value)} />
        <div className="flex items-center gap-4">
          <Button type="submit" variant="brand" size="sm" disabled={busy}>
            {el.app.save}
          </Button>
          {message && (
            <p role="status" className="text-sm font-semibold">
              {message}
            </p>
          )}
        </div>
      </form>
    </li>
  );
}

export default function Reports() {
  const state = useAsync(getReports, []);
  useEffect(() => {
    document.title = `${t.reportsTitle} · ErgoHub`;
  }, []);
  return (
    <>
      <AppHead title={t.reportsTitle} />
      <ListState {...state} empty={t.reportsEmpty}>
        {(reports) => (
          <ul className="list-none p-0 grid gap-5 xl:grid-cols-2">
            {reports.map((r) => (
              <ReportCard key={r.id} report={r} onSaved={state.retry} />
            ))}
          </ul>
        )}
      </ListState>
    </>
  );
}
