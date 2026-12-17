import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.mock('@/components/app/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/components/app/IdleSessionGuard', () => ({ IdleSessionGuard: () => <p>idle guard</p> }));
vi.mock('@/hooks/useHeaderProfile', () => ({ useHeaderProfile: () => ({ name: null, avatarUrl: null }) }));
vi.mock('../AppLayout', () => ({ AppLayout: () => null }));

import * as session from '@/lib/session';
import el from '@/i18n/el';
import { RoleShell } from '../RoleShell';

// The assistant itself is tested in SignedInLayout.test.tsx.
describe('RoleShell', () => {
  beforeEach(() => vi.restoreAllMocks());

  it.each(['CLIENT', 'FREELANCER', 'ADMIN'] as const)(
    'watches the idle limit for %s and leaves the assistant to SignedInLayout',
    (role) => {
      vi.spyOn(session, 'getSession').mockReturnValue({ username: 'u', role });
      render(
        <MemoryRouter>
          <RoleShell nav={[]} />
        </MemoryRouter>,
      );
      expect(screen.getByText('idle guard')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: el.assistant.open })).toBeNull();
    },
  );
});
