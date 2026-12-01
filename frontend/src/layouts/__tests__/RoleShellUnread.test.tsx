import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.mock('@/components/app/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/components/app/IdleSessionGuard', () => ({ IdleSessionGuard: () => null }));
vi.mock('@/components/assistant/AssistantLauncher', () => ({ AssistantLauncher: () => null }));
vi.mock('@/hooks/useHeaderProfile', () => ({ useHeaderProfile: () => ({ name: null, avatarUrl: null }) }));
vi.mock('@/api/app', () => ({ getConversations: vi.fn() }));

import * as app from '@/api/app';
import type { Conversation } from '@/api/appTypes';
import * as session from '@/lib/session';
import el from '@/i18n/el';
import { RoleShell } from '../RoleShell';

const m = vi.mocked(app);
const nav = [{ to: '/client/messages', label: el.app.client.nav.messages }];
const withUnread = (...counts: number[]) => counts.map((unreadCount) => ({ unreadCount }) as Conversation);
const link = () => screen.getByRole('link', { name: new RegExp(el.app.client.nav.messages) });
const renderShell = () =>
  render(
    <MemoryRouter initialEntries={['/client/dashboard']}>
      <RoleShell nav={nav} />
    </MemoryRouter>,
  );

describe('RoleShell unread messages', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'u', role: 'CLIENT' });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('shows the unread total next to Messages and keeps it fresh', async () => {
    m.getConversations.mockResolvedValue(withUnread(2, 1));
    renderShell();
    expect(await within(link()).findByText('3')).toBeInTheDocument();
    expect(link()).toHaveAccessibleName(new RegExp(el.app.messenger.unread(3)));

    m.getConversations.mockResolvedValue(withUnread(0, 0));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(within(link()).queryByText('3')).not.toBeInTheDocument();
    expect(link()).toHaveAccessibleName(el.app.client.nav.messages);
  });

  it('does not ask for conversations as an admin, who has none', () => {
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'a', role: 'ADMIN' });
    renderShell();
    expect(m.getConversations).not.toHaveBeenCalled();
  });
});
