import { useEffect, useMemo, useRef, useState } from 'react';
import el from '@/i18n/el';
import { applyToProject, getAvailableProjects, getMyApplications } from '@/api/app';
import type { Project } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ProjectRow } from '@/components/app/ProjectRow';
import { FilterBar } from '@/components/app/FilterBar';
import { RetryNotice } from '@/components/app/RetryNotice';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { authField } from '@/components/public/AuthShell';
import { FieldError } from '@/components/app/FieldError';
import { CvField } from '@/components/app/CvField';
import { useFormFocus } from '@/hooks/useFormFocus';

function ApplyForm({ project, onDone, onCancel }: { project: Project; onDone: () => void; onCancel: () => void }) {
  const t = el.app.freelancer;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [cv, setCv] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const form = useFormFocus(`apply-${project.id}`);
  const field = useRef<HTMLTextAreaElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMissing(!text.trim());
    if (!text.trim()) return field.current?.focus();
    setBusy(true);
    setError(null);
    try {
      if (cv) {
        setProgress(0);
        await applyToProject(project.id, text.trim(), cv, setProgress);
      } else await applyToProject(project.id, text.trim());
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <form ref={form} onSubmit={submit} className="flex flex-col gap-3 rounded-[22px] bg-surface p-5" aria-label={t.applyTitle}>
      <label htmlFor={`cover-${project.id}`} className="text-sm font-semibold">
        {t.coverLetter}
      </label>
      <textarea
        id={`cover-${project.id}`}
        ref={field}
        aria-invalid={missing}
        aria-describedby={missing ? `cover-${project.id}-error` : undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t.coverPlaceholder}
        rows={5}
        maxLength={2000}
        className={`${authField} h-auto !rounded-[22px] py-3`}
      />
      <FieldError id={`cover-${project.id}-error`}>{missing && t.coverRequired}</FieldError>
      <CvField id={`cv-${project.id}`} file={cv} onChange={setCv} progress={progress} />
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" variant="brand" disabled={busy}>
          {t.applySend}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {el.app.cancel}
        </Button>
      </div>
    </form>
  );
}

export default function FindProjects() {
  const t = el.app.freelancer;
  const state = useAsync(getAvailableProjects, []);
  const mine = useAsync(getMyApplications, []);
  const [query, setQuery] = useState('');
  const all = useMemo(() => state.data ?? [], [state.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) =>
      [p.title, p.description ?? '', p.clientUsername ?? p.client_username ?? ''].some((v) =>
        v.toLowerCase().includes(q),
      ),
    );
  }, [all, query]);
  const f = el.app.admin.filters;
  const [applying, setApplying] = useState<number | null>(null);
  const [sent, setSent] = useState<Set<number>>(new Set());
  const applied = (id: number) => sent.has(id) || (mine.data ?? []).some((a) => a.project_id === id);
  useEffect(() => {
    document.title = `${t.findTitle} · ErgoHub`;
  }, [t.findTitle]);

  return (
    <>
      <AppHead title={t.findTitle} lead={t.findLead} />
      {all.length > 0 && (
        <FilterBar
          query={query}
          onQuery={setQuery}
          placeholder={t.findPlaceholder}
          count={f.count(filtered.length, all.length)}
        />
      )}
      {mine.error && <RetryNotice text={t.applicationsFailed} onRetry={mine.retry} className="mb-5" />}
      <ListState {...state} empty={t.findEmpty}>
        {() =>
          filtered.length === 0 ? (
            <StateBlock kind="empty" title={f.noMatches} />
          ) : (
            <div className="grid gap-5 xl:grid-cols-2">
              {filtered.map((p) => (
                <div key={p.id} className="flex flex-col gap-3">
                  <ProjectRow
                    project={p}
                    showStatus={false}
                    actions={
                      applied(p.id) ? (
                        <p id={`apply-${p.id}`} tabIndex={-1} role="status" className="font-semibold">
                          {t.applyDone}
                        </p>
                      ) : (
                        <Button
                          id={`apply-${p.id}`}
                          variant="brand"
                          size="sm"
                          onClick={() => setApplying(p.id)}
                          aria-expanded={applying === p.id}
                        >
                          {t.apply}
                        </Button>
                      )
                    }
                  />
                  {applying === p.id && !applied(p.id) && (
                    <ApplyForm
                      project={p}
                      onCancel={() => setApplying(null)}
                      onDone={() => {
                        setSent((s) => new Set(s).add(p.id));
                        setApplying(null);
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )
        }
      </ListState>
    </>
  );
}
