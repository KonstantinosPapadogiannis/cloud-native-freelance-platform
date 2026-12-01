import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import el from '@/i18n/el';
import { getAvailableProjects, getMyApplications } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ProjectRow } from '@/components/app/ProjectRow';
import { FilterBar } from '@/components/app/FilterBar';
import { RetryNotice } from '@/components/app/RetryNotice';
import { StateBlock } from '@/components/public/StateBlock';
import { Button } from '@/components/ui/button';
import { ApplyForm } from './ApplyForm';

export default function FindProjects() {
  const t = el.app.freelancer;
  const state = useAsync(getAvailableProjects, []);
  const mine = useAsync(getMyApplications, []);
  // The search is mirrored in the address, so coming back from a listing keeps it.
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(() => params.get('q') ?? '');
  const search = (next: string) => {
    setQuery(next);
    setParams(next ? { q: next } : {}, { replace: true });
  };
  const all = useMemo(() => state.data ?? [], [state.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) =>
      [p.title, p.description ?? '', p.clientName ?? '', p.clientUsername ?? p.client_username ?? ''].some((v) =>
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
          onQuery={search}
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
                    to={`/freelancer/projects/${p.id}`}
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
