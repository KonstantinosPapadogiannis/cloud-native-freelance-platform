import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, Report } from '@/api/appTypes';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';
import { notifyDataChanged } from '@/lib/dataChanged';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getAdminStats: vi.fn(),
  getUsers: vi.fn(),
  setUserVerified: vi.fn(),
  deleteUser: vi.fn(),
  getReports: vi.fn(),
  updateReport: vi.fn(),
  getReportMessages: vi.fn(),
  MESSAGE_PAGE_SIZE: 50,
}));

import * as app from '@/api/app';
import Overview from '../Overview';
import Users from '../Users';
import Reports from '../Reports';

const m = vi.mocked(app);

describe('admin users', () => {
  beforeEach(() => {
    m.getUsers.mockResolvedValue([
      {
        id: 1,
        username: 'maria',
        displayName: 'maria',
        avatarUrl: null,
        email: 'm@x.gr',
        role: 'FREELANCER',
        verified: false,
      },
      {
        id: 2,
        username: 'giorgos',
        displayName: 'Γιώργος Νικολάου',
        avatarUrl: '/api/public/media/img-g.jpg',
        email: 'g@x.gr',
        role: 'CLIENT',
        verified: true,
      },
    ]);
    m.setUserVerified.mockResolvedValue(undefined as never);
  });

  it('shows the name and photo of an account and finds it without accents', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Γιώργος Νικολάου')).toBeInTheDocument();
    expect(container.querySelector('img')?.getAttribute('src')).toContain('/api/public/media/img-g.jpg');
    await user.type(screen.getByRole('searchbox'), 'γιωργος');
    expect(screen.getByText('Γιώργος Νικολάου')).toBeInTheDocument();
    expect(screen.queryByText('maria')).toBeNull();
  });

  it('verifies a user without a typed reason, using the default text', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: el.app.admin.verifyFor('maria') }));
    await user.click(within(screen.getByRole('form')).getByRole('button', { name: el.app.admin.verify }));
    expect(m.setUserVerified).toHaveBeenCalledWith('maria', true, el.app.admin.defaultVerifyReason);
  });

  it('admin delete failure renders an alert in the confirmation dialog', async () => {
    const user = userEvent.setup();
    m.deleteUser.mockRejectedValue(new ApiError(el.errors.byStatus[409], 409, null, null));
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: el.app.admin.deleteUserFor('maria') }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: el.app.admin.deleteUserConfirm }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(el.errors.byStatus[409]);
  });

  it('still requires a reason to revoke a verification', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: el.app.admin.revokeFor('Γιώργος Νικολάου (giorgos)') }));
    await user.click(within(screen.getByRole('form')).getByRole('button', { name: el.app.admin.revoke }));
    expect(m.setUserVerified).not.toHaveBeenCalled();
    expect(await screen.findByText(el.app.admin.reasonRequired)).toBeInTheDocument();
  });
});

describe('admin overview', () => {
  it('explains the status panel while there are no projects', async () => {
    m.getAdminStats.mockResolvedValue({
      totalUsers: 1,
      admins: 0,
      clients: 1,
      freelancers: 0,
      pendingUsers: 0,
      totalProjects: 0,
      projectsByStatus: {},
      reportsByStatus: {},
      openReports: 0,
      reviews: 0,
    });
    render(
      <MemoryRouter>
        <Overview />
      </MemoryRouter>,
    );
    expect(await screen.findByText(el.app.admin.statusEmptyText)).toBeInTheDocument();
  });
});

describe('admin reports: the reported conversation', () => {
  const t = el.app.admin.chat;
  const report: Report = {
    id: 4,
    projectId: 7,
    projectTitle: 'Site',
    reporterUsername: 'maria',
    description: 'x',
    status: 'PENDING',
    createdAt: '2027-01-01T10:00:00Z',
    adminResponse: null,
    reporterReply: null,
    reporterReplyAt: null,
    reporterReplyUpdatedAt: null,
    conversationFreelancer: 'nikos',
  };
  const message = (id: number, content = `μήνυμα ${id}`): ChatMessage => ({
    id,
    content,
    sender: id % 2 ? 'maria' : 'nikos',
    readAt: null,
    timestamp: new Date(Date.UTC(2027, 0, 1, 10, id)).toISOString(),
  });
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => message(from + i));

  beforeEach(() => {
    vi.clearAllMocks();
    m.getReports.mockResolvedValue([report]);
  });

  const open = async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Reports />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: t.show }));
    return user;
  };
  const transcript = () => screen.findByRole('region', { name: t.title('nikos') });

  it('offers no transcript for a report without a readable conversation', async () => {
    m.getReports.mockResolvedValue([{ ...report, conversationFreelancer: null }]);
    render(
      <MemoryRouter>
        <Reports />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Site' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.show })).not.toBeInTheDocument();
    expect(m.getReportMessages).not.toHaveBeenCalled();
  });

  it('shows sender, time and plain text, with nothing to write in, and hides it again', async () => {
    m.getReportMessages.mockResolvedValue({ messages: [message(1, '<b>γεια</b>')], total: 1 });
    const user = await open();
    const box = await transcript();
    expect(await within(box).findByText('<b>γεια</b>')).toBeInTheDocument();
    expect(within(box).getByText('maria')).toBeInTheDocument();
    expect(within(box).getByText(/1 Ιαν.*12:01/)).toBeInTheDocument();
    expect(within(box).getByText(t.readOnly)).toBeInTheDocument();
    expect(within(box).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(box).queryByRole('button', { name: el.app.messenger.loadOlder })).not.toBeInTheDocument();
    expect(m.getReportMessages).toHaveBeenCalledWith(4, 0);
    await user.click(screen.getByRole('button', { name: t.hide }));
    expect(screen.queryByRole('region', { name: t.title('nikos') })).not.toBeInTheDocument();
  });

  it('says so when no messages were exchanged', async () => {
    m.getReportMessages.mockResolvedValue({ messages: [], total: 0 });
    await open();
    expect(await screen.findByText(t.empty)).toBeInTheDocument();
  });

  it('shows the failure and retries', async () => {
    m.getReportMessages.mockRejectedValueOnce(new ApiError(el.errors.byStatus[500], 500, null, null));
    m.getReportMessages.mockResolvedValue({ messages: [message(1)], total: 1 });
    const user = await open();
    expect(await screen.findByText(el.errors.byStatus[500])).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await screen.findByText('μήνυμα 1')).toBeInTheDocument();
  });

  it('prepends older messages without duplicates, even when newer ones arrived in between', async () => {
    // 60 messages at first; then 55 more arrive, so page 1 holds nothing older than what is shown.
    m.getReportMessages.mockResolvedValueOnce({ messages: range(11, 60), total: 60 });
    m.getReportMessages.mockResolvedValueOnce({ messages: range(16, 65), total: 115 });
    m.getReportMessages.mockResolvedValueOnce({ messages: range(1, 15), total: 115 });
    const user = await open();
    await user.click(await screen.findByRole('button', { name: el.app.messenger.loadOlder }));
    expect(await screen.findByText('μήνυμα 1')).toBeInTheDocument();
    const shown = within(await transcript())
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(shown).toHaveLength(65);
    expect(shown[0]).toContain('μήνυμα 1');
    expect(shown[64]).toContain('μήνυμα 65');
    expect(m.getReportMessages.mock.calls).toEqual([
      [4, 0],
      [4, 1],
      [4, 2],
    ]);
    expect(screen.queryByRole('button', { name: el.app.messenger.loadOlder })).not.toBeInTheDocument();
  });

  it('reports a refused older page, as after the report was closed', async () => {
    m.getReportMessages.mockResolvedValueOnce({ messages: range(11, 60), total: 60 });
    m.getReportMessages.mockRejectedValue(new ApiError(el.errors.byStatus[403], 403, null, null));
    const user = await open();
    await user.click(await screen.findByRole('button', { name: el.app.messenger.loadOlder }));
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byStatus[403]);
  });

  it('removes the transcript once the report is saved as closed', async () => {
    m.getReportMessages.mockResolvedValue({ messages: [message(1)], total: 1 });
    m.updateReport.mockResolvedValue(undefined);
    const user = await open();
    await screen.findByText('μήνυμα 1');
    m.getReports.mockResolvedValue([{ ...report, status: 'RESOLVED', conversationFreelancer: null }]);
    await user.click(screen.getByRole('button', { name: el.app.save }));
    await vi.waitFor(() => expect(screen.queryByText('μήνυμα 1')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: t.show })).not.toBeInTheDocument();
  });
});

describe('admin reports: the two texts', () => {
  const t = el.app.admin;
  const report: Report = {
    id: 9,
    projectId: 3,
    projectTitle: 'Λογότυπο',
    reporterUsername: 'maria',
    description: 'Δεν απαντά',
    status: 'IN_REVIEW',
    createdAt: '2027-01-01T10:00:00Z',
    adminResponse: 'Σημείωση για την ομάδα',
    reporterReply: null,
    reporterReplyAt: null,
    reporterReplyUpdatedAt: null,
    conversationFreelancer: null,
  };
  const openReports = async (changes: Partial<Report> = {}) => {
    m.getReports.mockResolvedValue([{ ...report, ...changes }]);
    render(
      <MemoryRouter>
        <Reports />
      </MemoryRouter>,
    );
    await screen.findByText('Λογότυπο');
  };

  it('keeps the internal note and the reporter reply apart, each labelled for who reads it', async () => {
    await openReports();
    const note = screen.getByLabelText(t.response);
    const reply = screen.getByLabelText(t.reporterReply);
    expect(note).toHaveValue('Σημείωση για την ομάδα');
    expect(reply).toHaveValue('');
    expect(note).not.toBe(reply);
    expect(screen.getByText(t.reporterReplyHint)).toBeInTheDocument();
  });

  it('sends the reply separately from the note', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(t.reporterReply), '  Το διορθώσαμε.  ');
    await user.click(screen.getByRole('button', { name: el.app.save }));
    expect(m.updateReport).toHaveBeenCalledWith(9, { reporterReply: 'Το διορθώσαμε.', previousReply: '' });
  });

  it('shows the refusal inline when a report is closed without a reply', async () => {
    m.updateReport.mockRejectedValue(new ApiError(el.errors.byCode.REPLY_REQUIRED, 422, 'REPLY_REQUIRED', null));
    await openReports();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText(t.reportStatusFor('Λογότυπο')), 'RESOLVED');
    await user.click(screen.getByRole('button', { name: el.app.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byCode.REPLY_REQUIRED);
  });

  // another admin, or the assistant, changes the report while the card is on screen; the list then reloads
  const changedElsewhere = (changes: Partial<Report>) => {
    m.getReports.mockResolvedValue([{ ...report, ...changes }]);
    act(() => notifyDataChanged());
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: el.app.save }));

  it('does not send back a reply the admin did not touch', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports({ reporterReply: 'Πρώτη απάντηση' });
    await userEvent.selectOptions(screen.getByLabelText(t.reportStatusFor('Λογότυπο')), 'RESOLVED');
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, { status: 'RESOLVED' });
  });

  it('follows changes made elsewhere in the fields the admin has not touched', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports({ reporterReply: 'Παλιά' });
    changedElsewhere({ reporterReply: 'Νεότερη', status: 'RESOLVED', adminResponse: 'Νέα σημείωση' });
    await waitFor(() => expect(screen.getByLabelText(t.reporterReply)).toHaveValue('Νεότερη'));
    expect(screen.getByLabelText(t.reportStatusFor('Λογότυπο'))).toHaveValue('RESOLVED');
    expect(screen.getByLabelText(t.response)).toHaveValue('Νέα σημείωση');
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, {});
  });

  it('keeps what the admin is writing when the list reloads, and sends it', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports();
    await userEvent.type(screen.getByLabelText(t.reporterReply), 'Δική μου');
    changedElsewhere({ reporterReply: 'Άλλη', description: 'Νέα περιγραφή' });
    await screen.findByText('Νέα περιγραφή');
    expect(screen.getByLabelText(t.reporterReply)).toHaveValue('Δική μου');
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, { reporterReply: 'Δική μου', previousReply: 'Άλλη' });
  });

  it('follows the report again after a save', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports();
    await userEvent.type(screen.getByLabelText(t.reporterReply), 'Δική μου');
    m.getReports.mockResolvedValue([{ ...report, reporterReply: 'Δική μου' }]);
    await save();
    changedElsewhere({ reporterReply: 'Διορθωμένη' });
    await waitFor(() => expect(screen.getByLabelText(t.reporterReply)).toHaveValue('Διορθωμένη'));
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, {});
  });

  it('sends only the field the admin changed, so an older status does not come back', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports();
    await userEvent.type(screen.getByLabelText(t.response), ' 2');
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, { adminResponse: 'Σημείωση για την ομάδα 2' });
  });

  it('says so when the reply changed while the admin was writing', async () => {
    await openReports();
    await userEvent.type(screen.getByLabelText(t.reporterReply), 'Δική μου');
    expect(screen.queryByText(t.reporterReplyMoved('Άλλη'))).not.toBeInTheDocument();
    changedElsewhere({ reporterReply: 'Άλλη' });
    expect(await screen.findByText(t.reporterReplyMoved('Άλλη'))).toBeInTheDocument();
  });

  it('shows the newer reply after a refused save, and sends over it the second time', async () => {
    m.updateReport
      .mockRejectedValueOnce(new ApiError(el.errors.byCode.REPLY_CONFLICT, 409, 'REPLY_CONFLICT', null))
      .mockResolvedValue(undefined);
    await openReports({ reporterReply: 'Παλιά' });
    const reply = screen.getByLabelText(t.reporterReply);
    await userEvent.clear(reply);
    await userEvent.type(reply, 'Δική μου');
    m.getReports.mockResolvedValue([{ ...report, reporterReply: 'Νεότερη' }]);
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, { reporterReply: 'Δική μου', previousReply: 'Παλιά' });
    expect(await screen.findByText(t.reporterReplyMoved('Νεότερη'))).toBeInTheDocument();
    expect(reply).toHaveValue('Δική μου');
    await save();
    expect(m.updateReport).toHaveBeenLastCalledWith(9, { reporterReply: 'Δική μου', previousReply: 'Νεότερη' });
  });

  it('shows the stored reply again after a blank one is saved, since a blank one keeps it', async () => {
    m.updateReport.mockResolvedValue(undefined);
    await openReports({ reporterReply: 'Έγινε' });
    await userEvent.clear(screen.getByLabelText(t.reporterReply));
    await save();
    await waitFor(() => expect(screen.getByLabelText(t.reporterReply)).toHaveValue('Έγινε'));
  });

  it('shows when the reply was first written and last corrected', async () => {
    m.getReports.mockResolvedValue([
      {
        ...report,
        reporterReply: 'Έγινε',
        reporterReplyAt: '2027-02-01T10:00:00Z',
        reporterReplyUpdatedAt: '2027-02-05T10:00:00Z',
      },
    ]);
    render(
      <MemoryRouter>
        <Reports />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Πρώτη απάντηση/)).toHaveTextContent(/Τελευταία διόρθωση/);
  });
});
