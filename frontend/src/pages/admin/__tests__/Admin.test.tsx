import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage, Report } from '@/api/appTypes';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';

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
