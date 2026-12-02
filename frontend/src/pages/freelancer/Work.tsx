import { useEffect, useState } from 'react';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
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
  const [message, setMessage] = useState<Message | null>(null);
  useEffect(() => {
    document.title = `${t.workTitle} · ErgoHub`;
  }, [t.workTitle]);

  const complete = async (id: number) => {
    setBusy(id);
    setMessage(null);
    try {
      await completeProject(id);
      setMessage({ tone: 'success', text: t.completeDone });
      state.refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: thrownMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <AppHead title={t.workTitle} />
      <Feedback message={message} className="mb-5" />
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
                      <Button
                        variant="brand"
                        size="sm"
                        className="self-start"
                        disabled={busy === p.id}
                        onClick={() => complete(p.id)}
                      >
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
