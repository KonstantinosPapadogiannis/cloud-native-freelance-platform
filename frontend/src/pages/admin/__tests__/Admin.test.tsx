import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
}));

import * as app from '@/api/app';
import Overview from '../Overview';
import Users from '../Users';

const m = vi.mocked(app);

describe('admin users', () => {
  beforeEach(() => {
    m.getUsers.mockResolvedValue([
      { id: 1, username: 'maria', email: 'm@x.gr', role: 'FREELANCER', verified: false },
      { id: 2, username: 'giorgos', email: 'g@x.gr', role: 'CLIENT', verified: true },
    ]);
    m.setUserVerified.mockResolvedValue(undefined as never);
  });

  it('verifies a user without a typed reason, using the default text', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Users /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: el.app.admin.verifyFor('maria') }));
    await user.click(within(screen.getByRole('form')).getByRole('button', { name: el.app.admin.verify }));
    expect(m.setUserVerified).toHaveBeenCalledWith('maria', true, el.app.admin.defaultVerifyReason);
  });

  it('admin delete failure renders an alert', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    m.deleteUser.mockRejectedValue(new ApiError(el.errors.byStatus[409], 409, null, null));
    render(<MemoryRouter><Users /></MemoryRouter>);
    await user.click((await screen.findAllByRole('button', { name: el.app.admin.deleteUser }))[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byStatus[409]);
  });

  it('still requires a reason to revoke a verification', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Users /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: el.app.admin.revokeFor('giorgos') }));
    await user.click(within(screen.getByRole('form')).getByRole('button', { name: el.app.admin.revoke }));
    expect(m.setUserVerified).not.toHaveBeenCalled();
    expect(await screen.findByText(el.app.admin.reasonRequired)).toBeInTheDocument();
  });
});

describe('admin overview', () => {
  it('explains the status panel while there are no projects', async () => {
    m.getAdminStats.mockResolvedValue({
      totalUsers: 1, admins: 0, clients: 1, freelancers: 0, pendingUsers: 0, totalProjects: 0,
      projectsByStatus: {}, reportsByStatus: {}, openReports: 0, reviews: 0,
    });
    render(<MemoryRouter><Overview /></MemoryRouter>);
    expect(await screen.findByText(el.app.admin.statusEmptyText)).toBeInTheDocument();
  });
});
