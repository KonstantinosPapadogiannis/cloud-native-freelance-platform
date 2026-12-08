import { useEffect } from 'react';
import el from '@/i18n/el';
import { getMyReports } from '@/api/app';
import type { MyReport, ReportStatus } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';

const t = el.app.myReports;
const CLOSED: ReportStatus[] = ['RESOLVED', 'DISMISSED'];

const pillTone: Record<ReportStatus, string> = {
  PENDING: 'bg-ink/10 text-ink-2',
  IN_REVIEW: 'bg-brand text-white',
  RESOLVED: 'bg-lime text-on-lime',
  DISMISSED: 'bg-solid text-on-solid',
};

function Reply({ report }: { report: MyReport }) {
  if (!report.reporterReply) {
    return (
      <p className="rounded-[14px] border border-dashed border-ink/20 px-4 py-3 text-sm text-ink-3">
        {CLOSED.includes(report.status) ? t.closedWithoutReply : t.waiting}
      </p>
    );
  }
  return (
    <div className="rounded-[14px] bg-lime/25 px-4 py-3">
      <h4 className="text-sm font-semibold">{t.replyLabel}</h4>
      <p className="mt-1 whitespace-pre-line break-words text-ink">{report.reporterReply}</p>
      <p className="mt-2 text-xs text-ink-3">
        {t.answeredOn(formatDate(report.reporterReplyAt))}
        {report.reporterReplyUpdatedAt && ` · ${t.correctedOn(formatDate(report.reporterReplyUpdatedAt))}`}
      </p>
    </div>
  );
}

/** The reports the signed-in client or freelancer filed. The reply shown here is the only admin text they get. */
export function MyReports() {
  const state = useAsync(getMyReports, []);
  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);
  return (
    <>
      <AppHead title={t.title} lead={t.lead} />
      <ListState {...state} empty={t.empty}>
        {(reports) => (
          <ul className="grid list-none grid-cols-1 gap-5 p-0 xl:grid-cols-2">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 rounded-[22px] bg-surface p-6 shadow-hairline">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-xl font-extrabold tracking-[-0.5px]">
                    {r.projectTitle || t.deletedProject}
                  </h3>
                  <span
                    className={cn(
                      'inline-flex shrink-0 rounded-full px-3 py-1 text-xs font-semibold',
                      pillTone[r.status],
                    )}
                  >
                    {t.status[r.status]}
                  </span>
                </div>
                <p className="text-sm text-ink-3">{t.filedOn(formatDate(r.createdAt))}</p>
                <div>
                  <h4 className="text-sm font-semibold">{t.reasonLabel}</h4>
                  <p className="mt-1 whitespace-pre-line break-words text-ink-2">{r.reason}</p>
                </div>
                <Reply report={r} />
              </li>
            ))}
          </ul>
        )}
      </ListState>
    </>
  );
}
