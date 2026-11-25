import { useCallback, useEffect, useRef, useState } from 'react';
import el from '@/i18n/el';
import { getMessages, postReview, sendMessage, submitReport } from '@/api/app';
import type { ChatMessage } from '@/api/appTypes';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format';
import { getSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { authField } from '@/components/public/AuthShell';

const t = el.app.tools;
const POLL_MS = 10_000;

function ChatPanel({ projectId }: { projectId: number }) {
  const me = getSession()?.username;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    getMessages(projectId).then(setMessages, () => undefined);
  }, [projectId]);

  useEffect(() => {
    load();
    const id = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = text.trim();
    if (!content || busy) return;
    setBusy(true);
    try {
      await sendMessage(projectId, content);
      setText('');
      setError(null);
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-[22px] bg-surface p-5">
      <ul className="list-none p-0 flex max-h-72 flex-col gap-2 overflow-y-auto" aria-live="polite">
        {messages.length === 0 && <li className="text-ink-2">{t.noMessages}</li>}
        {messages.map((m) => (
          <li
            key={m.id}
            className={cn(
              'max-w-[80%] rounded-2xl px-4 py-2',
              m.sender === me ? 'self-end bg-ink text-white' : 'self-start bg-white',
            )}
          >
            <span className="block text-xs opacity-70">
              {m.sender} · {formatDate(m.timestamp)}
            </span>
            {m.content}
          </li>
        ))}
        <div ref={end} />
      </ul>
      <form onSubmit={send} className="flex gap-2">
        <input
          aria-label={t.messageLabel}
          className={authField}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.messagePlaceholder}
          maxLength={2000}
        />
        <Button type="submit" variant="brand" disabled={busy}>
          {t.send}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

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

type Tool = 'chat' | 'review' | 'report';

/** Chat, review and report buttons for a project, each opening its panel under the card. */
export function ProjectTools({ projectId, canReview }: { projectId: number; canReview: boolean }) {
  const [open, setOpen] = useState<Tool | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const tools: Tool[] = canReview ? ['chat', 'review', 'report'] : ['chat', 'report'];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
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
      {open === 'chat' && <ChatPanel projectId={projectId} />}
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
