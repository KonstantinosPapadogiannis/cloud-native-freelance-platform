import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import Users from '../Users';

const m = vi.mocked(app);

describe('admin users', () => {
  beforeEach(() => {
    m.getUsers.mockResolvedValue([
      { id: 1, username: 'maria', email: 'm@x.gr', role: 'FREELANCER', verified: false },
    ]);
    m.setUserVerified.mockResolvedValue(undefined as never);
  });

  it('requires a reason before verifying a user', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Users /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: el.app.admin.verify }));
    const form = screen.getByRole('form');
    await user.click(within(form).getByRole('button', { name: 'Έγκριση' }));
    expect(m.setUserVerified).not.toHaveBeenCalled();
    expect(await screen.findByText(el.app.admin.reasonRequired)).toBeInTheDocument();
  });
});
