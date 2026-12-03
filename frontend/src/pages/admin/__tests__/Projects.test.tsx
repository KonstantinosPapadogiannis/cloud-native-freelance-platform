import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, ProjectStatus } from '@/api/appTypes';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getAllProjects: vi.fn(),
  decideProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  completeProject: vi.fn(),
  createProject: vi.fn(),
  uploadProjectImage: vi.fn(),
  removeProjectImage: vi.fn(),
}));

import * as app from '@/api/app';
import Projects from '../Projects';

const m = vi.mocked(app);
const t = el.app.admin;
const TITLE = 'Κατάλογος για αρτοποιείο στη Λάρισα';

const project = (projectStatus: ProjectStatus, deadline = '2027-03-01'): Project => ({
  id: 4,
  title: TITLE,
  description: 'Ηλεκτρονικός κατάλογος με 40 προϊόντα και φόρμα παραγγελίας.',
  budget: 500,
  deadline,
  client_username: 'nikos',
  projectStatus,
});

function setup(p: Project) {
  m.getAllProjects.mockResolvedValue([p]);
  render(
    <MemoryRouter>
      <Projects />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

const row = async () => (await screen.findByRole('heading', { name: TITLE })).closest('article')!;
const announced = async (text: string) =>
  expect((await screen.findByText(text)).closest('[role="status"]')).not.toBeNull();

const actions: Array<[ProjectStatus, string[]]> = [
  [
    'PENDING',
    [t.approveProjectFor(TITLE), t.denyProjectFor(TITLE), t.editProjectFor(TITLE), t.deleteProjectFor(TITLE)],
  ],
  ['APPROVED', [t.editProjectFor(TITLE), t.deleteProjectFor(TITLE)]],
  ['DENIED', [t.editProjectFor(TITLE), t.deleteProjectFor(TITLE)]],
  ['IN_PROGRESS', [t.completeProjectFor(TITLE), t.editProjectFor(TITLE)]],
  ['EXPIRED', [t.deleteProjectFor(TITLE)]],
  ['COMPLETED', []],
];

describe('admin projects page', () => {
  beforeEach(() => {
    m.updateProject.mockResolvedValue(undefined);
    m.deleteProject.mockResolvedValue(undefined);
    m.completeProject.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(actions)('actionsFollowTheStatus: %s', async (status, names) => {
    setup(project(status));

    const buttons = within(await row()).queryAllByRole('button');

    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(names);
  });

  it('completeAsksFirst', async () => {
    const user = setup(project('IN_PROGRESS'));
    await user.click(await screen.findByRole('button', { name: t.completeProjectFor(TITLE) }));

    const dialog = await screen.findByRole('alertdialog', { name: t.completeProjectTitle(TITLE) });
    expect(dialog).toHaveAccessibleDescription(t.completeProjectText);
    expect(m.completeProject).not.toHaveBeenCalled();
    const confirm = within(dialog).getByRole('button', { name: t.completeProjectConfirm });
    // Completing deletes nothing, so it keeps the brand colour instead of the red of delete.
    expect(confirm).toHaveClass('bg-brand');
    await user.click(confirm);

    await announced(t.projectCompleted);
    expect(m.completeProject).toHaveBeenCalledWith(4);
    await waitFor(() => expect(m.getAllProjects).toHaveBeenCalledTimes(2));
  });

  it('deleteRefusalShowsTheReason', async () => {
    m.deleteProject.mockRejectedValue(new ApiError(el.errors.byCode.PROJECT_IN_USE, 409, 'PROJECT_IN_USE', null));
    const user = setup(project('APPROVED'));
    await user.click(await screen.findByRole('button', { name: t.deleteProjectFor(TITLE) }));

    const dialog = await screen.findByRole('alertdialog', { name: t.deleteProjectTitle(TITLE) });
    expect(dialog).toHaveAccessibleDescription(t.deleteProjectText);
    const confirm = within(dialog).getByRole('button', { name: t.deleteProjectConfirm });
    expect(confirm).toHaveClass('bg-destructive');
    await user.click(confirm);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(el.errors.byCode.PROJECT_IN_USE);
    expect(m.deleteProject).toHaveBeenCalledWith(4);
    expect(m.getAllProjects).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['APPROVED', t.deleteProjectFor(TITLE), t.deleteProjectConfirm, t.projectDeleted],
    ['IN_PROGRESS', t.completeProjectFor(TITLE), t.completeProjectConfirm, t.projectCompleted],
  ] as const)('the edit form closes when its project is gone or over: %s', async (status, open, confirm, done) => {
    const user = setup(project(status));
    await user.click(await screen.findByRole('button', { name: t.editProjectFor(TITLE) }));
    expect(screen.getByRole('form', { name: el.app.client.editProject })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: open }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: confirm }));

    await announced(done);
    expect(screen.queryByRole('form', { name: el.app.client.editProject })).not.toBeInTheDocument();
  });

  it('adminEditHasNoImageField', async () => {
    const user = setup(project('APPROVED'));
    await user.click(await screen.findByRole('button', { name: t.editProjectFor(TITLE) }));
    const form = screen.getByRole('form', { name: el.app.client.editProject });
    expect(form.querySelector('input[type="file"]')).toBeNull();
    const title = within(form).getByLabelText(el.app.client.fTitle);
    await user.clear(title);
    await user.type(title, 'Κατάλογος για αρτοποιείο');

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    await announced(t.saved);
    expect(m.updateProject).toHaveBeenCalledWith(4, {
      title: 'Κατάλογος για αρτοποιείο',
      description: 'Ηλεκτρονικός κατάλογος με 40 προϊόντα και φόρμα παραγγελίας.',
      budget: 500,
      deadline: '2027-03-01',
    });
    expect(m.uploadProjectImage).not.toHaveBeenCalled();
    expect(m.removeProjectImage).not.toHaveBeenCalled();
    await waitFor(() => expect(m.getAllProjects).toHaveBeenCalledTimes(2));
  });

  it('pastDeadlineIsCaughtBeforeSaving', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00+02:00'));
    const user = setup(project('IN_PROGRESS', '2026-11-20'));
    await user.click(await screen.findByRole('button', { name: t.editProjectFor(TITLE) }));
    const form = screen.getByRole('form', { name: el.app.client.editProject });
    const deadline = form.querySelector<HTMLInputElement>('#pr-deadline')!;
    // Moving it to another past day is caught; keeping the stored one is allowed (see ProjectForm.test).
    await user.clear(deadline);
    await user.type(deadline, '2026-11-21');

    await user.click(within(form).getByRole('button', { name: el.app.save }));

    expect(deadline).toHaveAttribute('aria-invalid', 'true');
    expect(deadline).toHaveAccessibleDescription(el.app.client.deadlinePast);
    expect(deadline).toHaveFocus();
    expect(m.updateProject).not.toHaveBeenCalled();
  });
});
