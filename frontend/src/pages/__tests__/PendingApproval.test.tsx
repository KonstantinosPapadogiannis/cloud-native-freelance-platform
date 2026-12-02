import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import { pendingStatus } from '@/services/auth';
import { clearPendingLogin, getPendingLogin, setPendingLogin } from '@/lib/pendingLogin';

vi.mock('@/services/auth', () => ({ pendingStatus: vi.fn() }));

vi.unmock('react-router-dom');
vi.unmock('axios');

import PendingApproval from '../PendingApproval';
import NotFound from '../NotFound';

beforeEach(() => {
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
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

describe('PendingApproval live approval', () => {
  const jwt = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;
  const mount = (username?: string) =>
    render(
      <MemoryRouter initialEntries={[{ pathname: '/pending', state: username ? { username } : null }]}>
        <Routes>
          <Route path="/pending" element={<PendingApproval />} />
          <Route path="/client/dashboard" element={<p>client home</p>} />
        </Routes>
      </MemoryRouter>,
    );

  afterEach(() => {
    vi.useRealTimers();
    clearPendingLogin();
    localStorage.clear();
  });

  // A provider sign-up gets no ticket, so an earlier registration in this tab must not be signed in.
  it('never signs in with the credentials of another account', async () => {
    vi.useFakeTimers();
    vi.mocked(pendingStatus).mockClear();
    setPendingLogin('antonis', 'ticket-a');
    vi.mocked(pendingStatus).mockResolvedValue({
      status: 200,
      data: { token: jwt({ role: 'CLIENT', isVerified: true }) },
    } as never);
    mount('maria');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(pendingStatus).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBeNull();
    expect(getPendingLogin()).toBeNull();
    expect(screen.getByRole('heading', { name: el.pending.title })).toBeInTheDocument();
  });

  it('keeps watching for the account it greets', async () => {
    vi.useFakeTimers();
    vi.mocked(pendingStatus).mockClear();
    setPendingLogin('nikos', 'ticket-n');
    vi.mocked(pendingStatus).mockResolvedValue({ status: 204 } as never);
    mount('nikos');
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(pendingStatus).toHaveBeenCalledWith('ticket-n');
  });

  it('keeps waiting while the account is still pending', async () => {
    vi.useFakeTimers();
    setPendingLogin('nikos', 'ticket-n');
    vi.mocked(pendingStatus).mockResolvedValue({ status: 204 } as never);
    mount('nikos');
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(pendingStatus).toHaveBeenCalledWith('ticket-n');
    expect(screen.getByRole('heading', { name: el.pending.title })).toBeInTheDocument();
  });

  it('signs in and opens the dashboard once approved', async () => {
    vi.useFakeTimers();
    setPendingLogin('nikos', 'ticket-n');
    vi.mocked(pendingStatus).mockResolvedValue({
      status: 200,
      data: { token: jwt({ role: 'CLIENT', isVerified: true }) },
    } as never);
    mount('nikos');
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.getByRole('heading', { name: el.pending.approvedTitle })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1700));
    expect(screen.getByText('client home')).toBeInTheDocument();
    expect(localStorage.getItem('username')).toBe('nikos');
  });

  it('stops watching when the ticket is no longer valid', async () => {
    vi.useFakeTimers();
    vi.mocked(pendingStatus).mockClear();
    setPendingLogin('nikos', 'ticket-n');
    vi.mocked(pendingStatus).mockRejectedValue({ code: 'NOT_FOUND', status: 404 });
    mount('nikos');
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(pendingStatus).toHaveBeenCalledTimes(1);
    expect(getPendingLogin()).toBeNull();
    expect(screen.queryByText(el.pending.watching)).not.toBeInTheDocument();
  });
});
