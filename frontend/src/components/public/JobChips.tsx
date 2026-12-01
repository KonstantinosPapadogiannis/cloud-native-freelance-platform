import el from '@/i18n/el';
import type { PublicProject } from '@/api/types';
import { formatDate } from '@/lib/format';

/** Budget and deadline of a public listing. */
export function JobChips({ job }: { job: PublicProject }) {
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      <span className="rounded-full bg-lime px-3 py-1 font-medium text-on-lime">
        {job.budget != null ? el.jobs.budget(job.budget) : el.jobs.budgetOpen}
      </span>
      {job.deadline && <span className="rounded-full bg-bg px-3 py-1">{el.jobs.deadline(formatDate(job.deadline))}</span>}
    </div>
  );
}
