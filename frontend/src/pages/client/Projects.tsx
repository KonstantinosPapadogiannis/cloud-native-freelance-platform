import { useEffect, useState } from 'react';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import { completeProject, deleteProject, getMyProjects } from '@/api/app';
import type { Project } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ProjectRow } from '@/components/app/ProjectRow';
import { ProjectTools } from '@/components/app/ProjectTools';
import { Button } from '@/components/ui/button';
import { ProjectForm } from '@/components/app/ProjectForm';

const t = el.app.client;

export default function Projects() {
  const state = useAsync(getMyProjects, []);
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    document.title = `${t.projectsTitle} · ErgoHub`;
  }, []);

  const run = async (action: () => Promise<void>, done: string) => {
    setWorking(true);
    try {
      await action();
      setMessage({ tone: 'success', text: done });
      state.refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: thrownMessage(e) });
    } finally {
      setWorking(false);
    }
  };

  const remove = (p: Project) => {
    if (window.confirm(t.confirmDelete(p.title))) run(() => deleteProject(p.id), t.deleted);
  };

  return (
    <>
      <AppHead title={t.projectsTitle}>
        {editing === null && (
          <Button id="pr-new" variant="brand" onClick={() => setEditing('new')}>
            {t.newProject}
          </Button>
        )}
      </AppHead>
      <Feedback message={message} className="mb-5" />
      {editing !== null && (
        <ProjectForm
          withImage
          key={editing === 'new' ? 'new' : editing.id}
          project={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setMessage({ tone: 'success', text: t.saved });
            state.refresh();
          }}
        />
      )}
      <ListState {...state} empty={t.projectsEmpty}>
        {(projects) => (
          <div className="grid gap-5 xl:grid-cols-2">
            {projects.map((p) => {
              const editable = p.projectStatus === 'PENDING' || p.projectStatus === 'DENIED';
              return (
                <ProjectRow
                  key={p.id}
                  project={p}
                  actions={
                    <div className="flex w-full flex-col gap-4">
                      <div className="flex flex-wrap gap-2">
                        {editable && (
                          <>
                            <Button id={`pr-edit-${p.id}`} variant="outline" size="sm" onClick={() => setEditing(p)}>
                              {el.app.edit}
                            </Button>
                            <Button variant="ghost" size="sm" disabled={working} onClick={() => remove(p)}>
                              {el.app.delete}
                            </Button>
                          </>
                        )}
                        {p.projectStatus === 'IN_PROGRESS' && (
                          <Button
                            variant="brand"
                            size="sm"
                            disabled={working}
                            onClick={() => run(() => completeProject(p.id), t.completeDone)}
                          >
                            {t.complete}
                          </Button>
                        )}
                      </div>
                      {(p.projectStatus === 'IN_PROGRESS' || p.projectStatus === 'COMPLETED') && (
                        <ProjectTools projectId={p.id} canReview={p.projectStatus === 'COMPLETED'} />
                      )}
                    </div>
                  }
                />
              );
            })}
          </div>
        )}
      </ListState>
    </>
  );
}
