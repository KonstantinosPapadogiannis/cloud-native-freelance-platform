import { useEffect, useMemo, useState } from 'react';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { completeProject, decideProject, deleteProject, getAllProjects } from '@/api/app';
import { useAsync } from '@/hooks/useAsync';
import { AppHead } from '@/components/app/Panel';
import { FilterBar, FilterSelect } from '@/components/app/FilterBar';
import { Pager } from '@/components/app/Pager';
import { usePaged } from '@/hooks/usePaged';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';
import { StateBlock } from '@/components/public/StateBlock';
import type { Project, ProjectStatus } from '@/api/appTypes';
import { ListState } from '@/components/app/ListState';
import { ProjectRow } from '@/components/app/ProjectRow';
import { ReasonForm } from '@/components/app/ReasonForm';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/app/ConfirmDialog';
import { ProjectForm } from '@/components/app/ProjectForm';

const t = el.app.admin;
const f = t.filters;
const PAGE_SIZE = 20;
const statuses: ProjectStatus[] = ['PENDING', 'APPROVED', 'DENIED', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED'];
/** Editing stops once the work is over; deleting stops once a freelancer is on it, and the server refuses it too. */
const editable: ProjectStatus[] = ['PENDING', 'APPROVED', 'DENIED', 'IN_PROGRESS'];
const deletable: ProjectStatus[] = ['PENDING', 'APPROVED', 'DENIED', 'EXPIRED'];

export default function Projects() {
  const state = useAsync(getAllProjects, [], { refreshMs: 30_000 });
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const all = useMemo(() => state.data ?? [], [state.data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (p) =>
        (!q ||
          p.title.toLowerCase().includes(q) ||
          (p.clientUsername ?? p.client_username ?? '').toLowerCase().includes(q)) &&
        (!status || p.projectStatus === status),
    );
  }, [all, query, status]);
  const paged = usePaged(filtered, PAGE_SIZE, `${query}|${status}`);
  const [deciding, setDeciding] = useState<{ id: number; decision: 'approve' | 'deny' } | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Project | null>(null);
  useEffect(() => {
    document.title = `${t.projectsTitle} · ErgoHub`;
  }, []);

  // A form left open on a deleted or completed project could only end in a refusal.
  const closeForm = (p: Project) => setEditing((open) => (open?.id === p.id ? null : open));
  /** Both reject on refusal, so the dialog keeps the reason next to the button that caused it. */
  const remove = async (p: Project) => {
    await deleteProject(p.id);
    closeForm(p);
    setMessage({ tone: 'success', text: t.projectDeleted });
    state.refresh();
  };
  const complete = async (p: Project) => {
    await completeProject(p.id);
    closeForm(p);
    setMessage({ tone: 'success', text: t.projectCompleted });
    state.refresh();
  };

  return (
    <>
      <AppHead title={t.projectsTitle}>
        <UpdatedAgo at={state.updatedAt} />
      </AppHead>
      <Feedback message={message} className="mb-5" />
      {editing && (
        <ProjectForm
          key={editing.id}
          project={editing}
          withImage={false}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setMessage({ tone: 'success', text: t.saved });
            state.refresh();
          }}
        />
      )}
      {all.length > 0 && (
        <FilterBar
          query={query}
          onQuery={setQuery}
          placeholder={f.projectsPlaceholder}
          count={f.count(filtered.length, all.length)}
        >
          <FilterSelect
            label={f.status}
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: f.allStatuses },
              ...statuses.map((s) => ({ value: s, label: el.app.status[s] })),
            ]}
          />
        </FilterBar>
      )}
      <ListState {...state} empty={t.projectsEmpty}>
        {() =>
          filtered.length === 0 ? (
            <StateBlock kind="empty" title={f.noMatches} />
          ) : (
            <>
              <div className="grid gap-5 xl:grid-cols-2">
                {paged.slice.map((p) => (
                  <div key={p.id} className="flex flex-col gap-3">
                    <ProjectRow
                      project={p}
                      actions={
                        p.projectStatus !== 'COMPLETED' && (
                          <>
                            {p.projectStatus === 'PENDING' && (
                              <>
                                <Button
                                  variant="brand"
                                  size="sm"
                                  aria-label={t.approveProjectFor(p.title)}
                                  onClick={() => setDeciding({ id: p.id, decision: 'approve' })}
                                >
                                  {t.approveProject}
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  aria-label={t.denyProjectFor(p.title)}
                                  onClick={() => setDeciding({ id: p.id, decision: 'deny' })}
                                >
                                  {t.denyProject}
                                </Button>
                              </>
                            )}
                            {p.projectStatus === 'IN_PROGRESS' && (
                              <ConfirmDialog
                                trigger={
                                  <Button variant="brand" size="sm" aria-label={t.completeProjectFor(p.title)}>
                                    {t.completeProjectConfirm}
                                  </Button>
                                }
                                title={t.completeProjectTitle(p.title)}
                                description={t.completeProjectText}
                                confirmLabel={t.completeProjectConfirm}
                                onConfirm={() => complete(p)}
                                tone="brand"
                              />
                            )}
                            {editable.includes(p.projectStatus) && (
                              <Button
                                id={`pr-edit-${p.id}`}
                                variant="outline"
                                size="sm"
                                aria-label={t.editProjectFor(p.title)}
                                onClick={() => {
                                  setDeciding(null);
                                  setEditing(p);
                                }}
                              >
                                {el.app.edit}
                              </Button>
                            )}
                            {deletable.includes(p.projectStatus) && (
                              <ConfirmDialog
                                trigger={
                                  <Button variant="ghost" size="sm" aria-label={t.deleteProjectFor(p.title)}>
                                    {el.app.delete}
                                  </Button>
                                }
                                title={t.deleteProjectTitle(p.title)}
                                description={t.deleteProjectText}
                                confirmLabel={t.deleteProjectConfirm}
                                onConfirm={() => remove(p)}
                              />
                            )}
                          </>
                        )
                      }
                    />
                    {deciding?.id === p.id && (
                      <ReasonForm
                        key={deciding.decision}
                        label={t.reasonLabel}
                        defaultReason={deciding.decision === 'approve' ? t.defaultApproveReason : undefined}
                        submitLabel={deciding.decision === 'approve' ? t.approveProject : t.denyProject}
                        onCancel={() => setDeciding(null)}
                        onSubmit={async (reason) => {
                          await decideProject(p.id, deciding.decision, reason);
                          setDeciding(null);
                          setMessage({ tone: 'success', text: t.saved });
                          state.refresh();
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <Pager page={paged.page} pages={paged.pages} onChange={paged.setPage} />
            </>
          )
        }
      </ListState>
    </>
  );
}
