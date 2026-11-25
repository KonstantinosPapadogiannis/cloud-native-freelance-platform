import { useEffect, useState } from 'react';
import el from '@/i18n/el';
import { decideProject, getAllProjects } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ProjectRow } from '@/components/app/ProjectRow';
import { ReasonForm } from '@/components/app/ReasonForm';
import { Button } from '@/components/ui/button';

const t = el.app.admin;

export default function Projects() {
  const state = useAsync(getAllProjects, []);
  const [deciding, setDeciding] = useState<{ id: number; decision: 'approve' | 'deny' } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    document.title = `${t.projectsTitle} · ErgoHub`;
  }, []);

  return (
    <>
      <AppHead title={t.projectsTitle} />
      {message && <p role="status" className="mb-5 rounded-full bg-lime px-5 py-3 font-semibold">{message}</p>}
      <ListState {...state} empty={t.projectsEmpty}>
        {(projects) => (
          <div className="grid gap-5 xl:grid-cols-2">
            {projects.map((p) => (
              <div key={p.id} className="flex flex-col gap-3">
                <ProjectRow
                  project={p}
                  actions={
                    p.projectStatus === 'PENDING' && (
                      <>
                        <Button variant="brand" size="sm" onClick={() => setDeciding({ id: p.id, decision: 'approve' })}>
                          {t.approveProject}
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setDeciding({ id: p.id, decision: 'deny' })}>
                          {t.denyProject}
                        </Button>
                      </>
                    )
                  }
                />
                {deciding?.id === p.id && (
                  <ReasonForm
                    label={t.reasonLabel}
                    defaultReason={deciding.decision === 'approve' ? t.defaultApproveReason : undefined}
                    submitLabel={deciding.decision === 'approve' ? t.approveProject : t.denyProject}
                    onCancel={() => setDeciding(null)}
                    onSubmit={async (reason) => {
                      await decideProject(p.id, deciding.decision, reason);
                      setDeciding(null);
                      setMessage(t.saved);
                      state.retry();
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </ListState>
    </>
  );
}
