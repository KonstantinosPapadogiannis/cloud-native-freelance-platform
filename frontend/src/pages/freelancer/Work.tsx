import { useEffect, useState } from 'react';
import el from '@/i18n/el';
import { completeProject, getMyWork } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ProjectRow } from '@/components/app/ProjectRow';
import { ProjectTools } from '@/components/app/ProjectTools';
import { Button } from '@/components/ui/button';

export default function Work() {
  const t = el.app.freelancer;
  const state = useAsync(getMyWork, []);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    document.title = `${t.workTitle} · ErgoHub`;
  }, [t.workTitle]);

  const complete = async (id: number) => {
    setBusy(id);
    setMessage(null);
    try {
      await completeProject(id);
      setMessage(t.completeDone);
      state.refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <AppHead title={t.workTitle} />
      {message && (
        <p role="status" className="mb-5 rounded-full bg-lime px-5 py-3 font-semibold">
          {message}
        </p>
      )}
      <ListState {...state} empty={t.workEmpty}>
        {(projects) => (
          <div className="grid gap-5 xl:grid-cols-2">
            {projects.map((p) => (
              <ProjectRow
                key={p.id}
                project={p}
                actions={
                  <div className="flex w-full flex-col gap-4">
                    {p.projectStatus === 'IN_PROGRESS' && (
                      <Button variant="brand" size="sm" className="self-start" disabled={busy === p.id} onClick={() => complete(p.id)}>
                        {t.complete}
                      </Button>
                    )}
                    {(p.projectStatus === 'IN_PROGRESS' || p.projectStatus === 'COMPLETED') && (
                      <ProjectTools projectId={p.id} canReview={p.projectStatus === 'COMPLETED'} />
                    )}
                  </div>
                }
              />
            ))}
          </div>
        )}
      </ListState>
    </>
  );
}
