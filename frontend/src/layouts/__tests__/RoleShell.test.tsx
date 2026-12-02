import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.mock('@/components/app/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/components/app/IdleSessionGuard', () => ({ IdleSessionGuard: () => null }));
vi.mock('@/hooks/useHeaderProfile', () => ({ useHeaderProfile: () => ({ name: null, avatarUrl: null }) }));
vi.mock('../AppLayout', () => ({ AppLayout: () => null }));

import * as session from '@/lib/session';
import el from '@/i18n/el';
import { RoleShell } from '../RoleShell';

describe('RoleShell assistant', () => {
  beforeEach(() => vi.restoreAllMocks());

  it.each(['CLIENT', 'FREELANCER', 'ADMIN'] as const)('mounts the launcher for %s', (role) => {
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'u', role });
    render(
      <MemoryRouter>
        <RoleShell nav={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: el.assistant.open })).toBeInTheDocument();
  });

  it.each(['CLIENT', 'FREELANCER', 'ADMIN'] as const)(
    'shows the %s suggestions and badge from the session',
    async (role) => {
      vi.spyOn(session, 'getSession').mockReturnValue({ username: 'u', role });
      render(
        <MemoryRouter>
          <RoleShell nav={[]} />
        </MemoryRouter>,
      );
      await userEvent.click(screen.getByRole('button', { name: el.assistant.open }));
      expect(await screen.findByText(el.assistant.signedInAs(el.app.roles[role]))).toBeInTheDocument();
      for (const s of el.assistant.suggestions[role]) expect(screen.getByText(s)).toBeInTheDocument();
      for (const other of (['CLIENT', 'FREELANCER', 'ADMIN'] as const).filter((r) => r !== role)) {
        expect(screen.queryByText(el.assistant.suggestions[other][0])).toBeNull();
      }
    },
  );
});
