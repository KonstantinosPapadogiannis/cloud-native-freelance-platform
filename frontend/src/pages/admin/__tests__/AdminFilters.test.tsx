import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import type { AdminUser } from '@/api/appTypes';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getUsers: vi.fn(),
  setUserVerified: vi.fn(),
  deleteUser: vi.fn(),
}));

import * as app from '@/api/app';
import Users from '../Users';
import { UpdatedAgo } from '@/components/app/UpdatedAgo';

const m = vi.mocked(app);
const f = el.app.admin.filters;

const users: AdminUser[] = Array.from({ length: 45 }, (_, i) => ({
  id: i + 1,
  username: `user${String(i + 1).padStart(2, '0')}`,
  displayName: `user${String(i + 1).padStart(2, '0')}`,
  avatarUrl: null,
  email: `user${i + 1}@x.gr`,
  role: i % 3 === 0 ? 'CLIENT' : 'FREELANCER',
  verified: i % 5 !== 0,
}));

describe('admin users list', () => {
  beforeEach(() => m.getUsers.mockResolvedValue(users));

  it('paginates large lists', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    expect(await screen.findByText('user01')).toBeInTheDocument();
    expect(screen.queryByText('user21')).toBeNull();
    expect(screen.getByText(el.app.pager.page(1, 3))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: el.app.pager.next }));
    expect(await screen.findByText('user21')).toBeInTheDocument();
  });

  it('filters by search text and resets to the first page', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    await screen.findByText('user01');
    await user.type(screen.getByRole('searchbox'), 'user07');
    expect(screen.getByText('user07')).toBeInTheDocument();
    expect(screen.queryByText('user01')).toBeNull();
    expect(screen.getByText(f.count(1, 45))).toBeInTheDocument();
  });

  it('role filter uses the short freelancer label', async () => {
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    const row = (await screen.findByText('user02')).closest('li')!;

    const roleFilter = screen.getByLabelText(f.role);
    expect(within(roleFilter).getByRole('option', { name: 'Επαγγελματίας' })).toBeInTheDocument();
    expect(within(roleFilter).queryByRole('option', { name: el.app.roles.FREELANCER })).toBeNull();
    expect(row).toHaveTextContent(el.app.roles.FREELANCER);
  });

  it('shows a «no matches» state, not the empty-list state, when filters exclude everything', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    );
    await screen.findByText('user01');
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText(f.noMatches)).toBeInTheDocument();
  });

  it('opens already filtered to pending accounts from the dashboard stat link', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/users?verified=no']}>
        <Users />
      </MemoryRouter>,
    );
    await screen.findByText('user01'); // index 0 is unverified
    expect(screen.queryByText('user02')).toBeNull(); // index 1 is verified
    expect(screen.getByLabelText(f.verified)).toHaveValue('no');
  });
});

describe('UpdatedAgo', () => {
  it('renders nothing before the first load and a seconds label after', () => {
    const { container, rerender } = render(<UpdatedAgo at={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<UpdatedAgo at={Date.now() - 12_000} />);
    expect(screen.getByText(/Ενημερώθηκε πριν 1\d δευτ\./)).toBeInTheDocument();
  });
});
