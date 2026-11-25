import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';

vi.unmock('react-router-dom');
vi.unmock('axios');

import PendingApproval from '../PendingApproval';
import NotFound from '../NotFound';

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

describe('PendingApproval', () => {
  it('greets the new user by name and shows the three steps', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/pending', state: { username: 'nikos' } }]}>
        <PendingApproval />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: el.pending.title })).toBeInTheDocument();
    expect(screen.getByText(el.pending.leadNamed('nikos'))).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: el.pending.stepsLabel })).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(el.pending.stepActive)).toBeInTheDocument();
  });

  it('goes back to the login page', async () => {
    render(
      <MemoryRouter initialEntries={['/pending']}>
        <Routes>
          <Route path="/pending" element={<PendingApproval />} />
          <Route path="/login" element={<p>login page</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: el.pending.login }));
    expect(screen.getByText('login page')).toBeInTheDocument();
  });
});

describe('NotFound', () => {
  it('offers a way home', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: el.notFound.title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: el.notFound.home })).toHaveAttribute('href', '/');
  });
});
