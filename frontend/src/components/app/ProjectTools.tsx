import { useState } from 'react';
import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { postReview, submitReport } from '@/api/app';
import { getSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { authField } from '@/components/public/AuthShell';

const t = el.app.tools;
const POLL_MS = 10_000;

function ReviewForm({ projectId, onDone }: { projectId: number; onDone: (msg: string) => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await postReview(projectId, rating, comment.trim());
      onDone(t.reviewDone);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-[22px] bg-surface p-5" aria-label={t.review}>
      <label htmlFor={`rating-${projectId}`} className="text-sm font-semibold">
        {t.rating}
      </label>
      <select
        id={`rating-${projectId}`}
        className={authField}
        value={rating}
        onChange={(e) => setRating(Number(e.target.value))}
      >
        {[5, 4, 3, 2, 1].map((n) => (
          <option key={n} value={n}>
            {t.stars(n)}
          </option>
        ))}
      </select>
      <label htmlFor={`comment-${projectId}`} className="text-sm font-semibold">
        {t.comment}
      </label>
      <textarea
        id={`comment-${projectId}`}
        className={`${authField} h-auto !rounded-[22px] py-3`}
        rows={3}
        maxLength={2000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <Button type="submit" variant="brand" className="self-start" disabled={busy}>
        {t.reviewSend}
      </Button>
    </form>
  );
}

function ReportForm({ projectId, onDone }: { projectId: number; onDone: (msg: string) => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setError(t.reasonRequired);
    setBusy(true);
    try {
      await submitReport(projectId, reason.trim());
      onDone(t.reportDone);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-[22px] bg-surface p-5" aria-label={t.report}>
      <label htmlFor={`reason-${projectId}`} className="text-sm font-semibold">
        {t.reason}
      </label>
      <textarea
        id={`reason-${projectId}`}
        className={`${authField} h-auto !rounded-[22px] py-3`}
        rows={3}
        maxLength={2000}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <Button type="submit" variant="brand" className="self-start" disabled={busy}>
        {t.reportSend}
      </Button>
    </form>
  );
}

type Tool = 'review' | 'report';

/** Chat, review and report buttons for a project, each opening its panel under the card. */
export function ProjectTools({ projectId, canReview }: { projectId: number; canReview: boolean }) {
  const [open, setOpen] = useState<Tool | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const tools: Tool[] = canReview ? ['review', 'report'] : ['report'];
  const messagesPath = `/${getSession()?.role === 'CLIENT' ? 'client' : 'freelancer'}/messages?project=${projectId}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to={messagesPath}>{t.chat}</Link>
        </Button>
        {tools.map((tool) => (
          <Button
            key={tool}
            variant={open === tool ? 'default' : 'outline'}
            size="sm"
            aria-expanded={open === tool}
            onClick={() => setOpen(open === tool ? null : tool)}
          >
            {t[tool]}
          </Button>
        ))}
      </div>
      {message && (
        <p role="status" className="text-sm font-semibold">
          {message}
        </p>
      )}
      {open === 'review' && (
        <ReviewForm
          projectId={projectId}
          onDone={(m) => {
            setMessage(m);
            setOpen(null);
          }}
        />
      )}
      {open === 'report' && (
        <ReportForm
          projectId={projectId}
          onDone={(m) => {
            setMessage(m);
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
