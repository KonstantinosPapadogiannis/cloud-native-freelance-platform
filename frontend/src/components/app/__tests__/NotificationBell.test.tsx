import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import { ApiError } from '@/api/ApiError';
import { notificationTarget } from '@/lib/notificationRoute';
import * as session from '@/lib/session';

vi.unmock('react-router-dom');
vi.unmock('axios');

vi.mock('@/api/app', () => ({
  getNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

import * as app from '@/api/app';
import { NotificationBell } from '../NotificationBell';
import { StatCard } from '../StatCard';

const m = vi.mocked(app);

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

describe('notification routing', () => {
  it('maps each role to the page that holds the subject', () => {
    expect(notificationTarget('USER_REGISTERED', 'ADMIN')).toBe('/admin/users');
    expect(notificationTarget('APPLICATION_RECEIVED', 'CLIENT')).toBe('/client/applications');
    expect(notificationTarget('APPLICATION_ACCEPTED', 'FREELANCER')).toBe('/freelancer/applications');
    expect(notificationTarget('ACCOUNT_APPROVED', 'FREELANCER')).toBe('/freelancer/dashboard');
  });

  it('opens the conversation a message notification is about', () => {
    expect(notificationTarget('NEW_MESSAGE', 'CLIENT', { projectId: '7' })).toBe('/client/messages?project=7');
    expect(notificationTarget('NEW_MESSAGE', 'FREELANCER', { projectId: '7' })).toBe('/freelancer/messages?project=7');
    // Rows written before the params existed can only open the list.
    expect(notificationTarget('NEW_MESSAGE', 'CLIENT', {})).toBe('/client/messages');
    expect(notificationTarget('NEW_MESSAGE', 'CLIENT', { projectId: '7', freelancer: 'a b' })).toBe(
      '/client/messages?project=7&freelancer=a+b',
    );
    expect(notificationTarget('PROJECT_APPROVED', 'CLIENT', { projectId: '7' })).toBe('/client/projects');
  });
});

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'nikos', role: 'FREELANCER' });
    m.getUnreadCount.mockResolvedValue(1);
    m.getNotifications.mockResolvedValue([
      {
        id: 7,
        type: 'APPLICATION_ACCEPTED',
        params: { projectTitle: 'Λογότυπο' },
        timestamp: '2026-11-20T10:00:00',
        read: false,
      },
    ]);
    m.markNotificationRead.mockResolvedValue(undefined as never);
  });

  it('marks the notification as read and opens the related page', async () => {
    render(
      <MemoryRouter initialEntries={['/freelancer/dashboard']}>
        <NotificationBell />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /1/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Λογότυπο/ }));
    expect(m.markNotificationRead).toHaveBeenCalledWith(7);
    expect(screen.getByTestId('where')).toHaveTextContent('/freelancer/applications');
  });
});

describe('NotificationBell message notifications', () => {
  it('opens the conversation of the notification clicked', async () => {
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'nikos', role: 'FREELANCER' });
    m.getUnreadCount.mockResolvedValue(1);
    m.getNotifications.mockResolvedValue([
      {
        id: 8,
        type: 'NEW_MESSAGE',
        params: { projectId: '7', projectTitle: 'Αφίσα' },
        timestamp: '2026-11-26T10:00:00Z',
        read: false,
      },
    ]);
    m.markNotificationRead.mockResolvedValue(undefined as never);
    render(
      <MemoryRouter initialEntries={['/freelancer/dashboard']}>
        <NotificationBell />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /1/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Αφίσα/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/freelancer/messages?project=7');
  });
});

describe('NotificationBell load failures', () => {
  const openBell = async () => {
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );
    const bell = await screen.findByRole('button', { name: el.app.notifications.unread(1) });
    await userEvent.click(bell);
    return bell;
  };
  const item = {
    id: 9,
    type: 'APPLICATION_ACCEPTED',
    params: { projectTitle: 'Βίντεο' },
    timestamp: '2026-11-26T10:00:00Z',
    read: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    m.getUnreadCount.mockResolvedValue(1);
  });

  it('does not claim there is nothing while loading', async () => {
    m.getNotifications.mockReturnValue(new Promise(() => {}));
    await openBell();
    expect(screen.getByRole('status')).toHaveTextContent(el.states.loading);
    expect(screen.queryByText(el.app.notifications.empty)).not.toBeInTheDocument();
  });

  it('offers retry when the list cannot load', async () => {
    m.getNotifications.mockRejectedValueOnce(new ApiError(el.errors.network, null, null, null));
    m.getNotifications.mockResolvedValue([item]);
    await openBell();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.network);
    expect(screen.queryByText(el.app.notifications.empty)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await screen.findByRole('button', { name: /Βίντεο/ })).toBeInTheDocument();
  });

  it('keeps the last items when a refresh fails', async () => {
    m.getNotifications.mockResolvedValueOnce([item]);
    m.getNotifications.mockRejectedValue(new Error('down'));
    const bell = await openBell();
    await screen.findByRole('button', { name: /Βίντεο/ });
    await userEvent.click(bell);
    await userEvent.click(bell);
    expect(m.getNotifications).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: /Βίντεο/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('NotificationBell focus', () => {
  const openBell = async () => {
    render(
      <MemoryRouter>
        <NotificationBell />
        <button type="button">outside</button>
      </MemoryRouter>,
    );
    const bell = await screen.findByRole('button', { name: el.app.notifications.unread(1) });
    await userEvent.click(bell);
    return bell;
  };

  beforeEach(() => {
    m.getUnreadCount.mockResolvedValue(1);
    m.getNotifications.mockResolvedValue([]);
  });

  it('moves focus into the popover it opens', async () => {
    await openBell();
    expect(screen.getByRole('dialog', { name: el.app.notifications.title })).toHaveFocus();
  });

  it('returns focus to the bell on Escape', async () => {
    const bell = await openBell();
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bell).toHaveFocus();
  });

  it('closes once focus leaves it, so it never covers the focused control', async () => {
    await openBell();
    await userEvent.tab();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.tab();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'outside' })).toHaveFocus();
  });

  it('leaves focus alone when a click outside closes it', async () => {
    await openBell();
    const outside = screen.getByRole('button', { name: 'outside' });
    await userEvent.click(outside);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(outside).toHaveFocus();
  });
});

describe('StatCard', () => {
  it('is a link only when a destination is given', () => {
    render(
      <MemoryRouter>
        <StatCard label="Χρήστες" value={3} to="/admin/users" />
        <StatCard label="Κριτικές" value={5} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /Χρήστες/ })).toHaveAttribute('href', '/admin/users');
    expect(screen.queryByRole('link', { name: /Κριτικές/ })).toBeNull();
  });
});
