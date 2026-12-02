import { useEffect, useState } from 'react';
import { Feedback, type Message } from '@/components/app/Feedback';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';
import {
  completeProject,
  createProject,
  deleteProject,
  getMyProjects,
  removeProjectImage,
  updateProject,
  uploadProjectImage,
} from '@/api/app';
import type { Project } from '@/api/appTypes';
import { useAsync } from '@/hooks/useAsync';
import { AppHead, Panel } from '@/components/app/Panel';
import { ListState } from '@/components/app/ListState';
import { ImageField } from '@/components/app/ImageField';
import { ProjectRow } from '@/components/app/ProjectRow';
import { ProjectTools } from '@/components/app/ProjectTools';
import { FieldError } from '@/components/app/FieldError';
import { useFormFocus } from '@/hooks/useFormFocus';
import { authField } from '@/components/public/AuthShell';
import { Button } from '@/components/ui/button';

const t = el.app.client;

function ProjectForm({
  project,
  onSaved,
  onCancel,
}: {
  project: Project | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(project?.title ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [budget, setBudget] = useState(project?.budget == null ? '' : String(project.budget));
  const [deadline, setDeadline] = useState(project?.deadline?.slice(0, 10) ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [removed, setRemoved] = useState(false);
  /** Set once the project itself is stored; a failed image upload is then retried without saving again. */
  const [savedId, setSavedId] = useState<number | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const locked = savedId !== null;
  const formRef = useFormFocus(project ? `pr-edit-${project.id}` : 'pr-new');
  const [invalid, setInvalid] = useState<{ id: string; text: string } | null>(null);

  // The form opens above the list; bring it into view, or a click on a card far down seems to do nothing.
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    formRef.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }, [formRef]);

  const reject = (id: string, text: string) => {
    setInvalid({ id, text });
    document.getElementById(id)?.focus();
  };
  const checked = (id: string) => ({
    id,
    'aria-invalid': invalid?.id === id,
    'aria-describedby': invalid?.id === id ? `${id}-error` : undefined,
  });
  const fieldError = (id: string) => <FieldError id={`${id}-error`}>{invalid?.id === id && invalid.text}</FieldError>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(budget.replace(',', '.'));
    if (!title.trim()) return reject('pr-title', t.titleRequired);
    if (!description.trim()) return reject('pr-desc', t.descriptionRequired);
    if (!Number.isFinite(amount) || amount <= 0) return reject('pr-budget', t.budgetInvalid);
    if (!deadline) return reject('pr-deadline', t.deadlineRequired);
    setInvalid(null);
    setBusy(true);
    setError(null);
    setImageFailed(false);
    const input = { title: title.trim(), description: description.trim(), budget: amount, deadline };
    let id = savedId;
    try {
      if (id === null) {
        if (project) {
          await updateProject(project.id, input);
          id = project.id;
        } else {
          id = (await createProject(input)).id;
        }
        setSavedId(id);
      }
    } catch (err) {
      setError(thrownMessage(err));
      setBusy(false);
      return;
    }
    try {
      if (file) await uploadProjectImage(id, file);
      else if (removed) await removeProjectImage(id);
    } catch (err) {
      setImageFailed(true);
      setError(thrownMessage(err));
      setBusy(false);
      return;
    }
    onSaved();
  };

  return (
    <Panel className="mb-8">
      <form
        ref={formRef}
        onSubmit={submit}
        className="grid gap-4 md:grid-cols-2"
        aria-label={project ? t.editProject : t.newProject}
      >
        <h2 className="font-display text-2xl font-extrabold tracking-[-0.5px] md:col-span-2">
          {project ? t.editProject : t.newProject}
        </h2>
        <div className="flex flex-col gap-2 md:col-span-2">
          <label htmlFor="pr-title" className="text-sm font-semibold">
            {t.fTitle}
          </label>
          <input
            {...checked('pr-title')}
            className={authField}
            disabled={locked}
            value={title}
            maxLength={150}
            onChange={(e) => setTitle(e.target.value)}
          />
          {fieldError('pr-title')}
        </div>
        <div className="flex flex-col gap-2 md:col-span-2">
          <label htmlFor="pr-desc" className="text-sm font-semibold">
            {t.fDescription}
          </label>
          <textarea
            {...checked('pr-desc')}
            rows={5}
            disabled={locked}
            maxLength={5000}
            className={`${authField} h-auto !rounded-[22px] py-3`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          {fieldError('pr-desc')}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="pr-budget" className="text-sm font-semibold">
            {t.fBudget}
          </label>
          <input
            {...checked('pr-budget')}
            inputMode="decimal"
            disabled={locked}
            className={authField}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
          {fieldError('pr-budget')}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="pr-deadline" className="text-sm font-semibold">
            {t.fDeadline}
          </label>
          <input
            {...checked('pr-deadline')}
            type="date"
            disabled={locked}
            className={authField}
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
          />
          {fieldError('pr-deadline')}
        </div>
        <ImageField
          current={project?.imageUrl}
          file={file}
          removed={removed}
          alt={el.app.image.alt(title || project?.title || '')}
          disabled={busy}
          onPick={setFile}
          onRemoveStored={setRemoved}
          onError={setError}
        />
        {imageFailed && (
          <p role="alert" className="text-sm font-semibold text-danger md:col-span-2">
            {t.imageFailed}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger md:col-span-2">
            {error}
          </p>
        )}
        <div className="flex gap-3 md:col-span-2">
          <Button type="submit" variant="brand" disabled={busy}>
            {busy ? el.app.saving : imageFailed ? t.imageRetry : project ? el.app.save : t.publish}
          </Button>
          <Button type="button" variant="ghost" onClick={locked ? onSaved : onCancel}>
            {imageFailed ? t.imageClose : el.app.cancel}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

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
