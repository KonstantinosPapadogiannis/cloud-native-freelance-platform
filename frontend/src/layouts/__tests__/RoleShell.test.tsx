import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.mock('@/components/app/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/hooks/useClientAvatar', () => ({ useClientAvatar: () => null }));
vi.mock('../AppLayout', () => ({ AppLayout: () => null }));

import * as session from '@/lib/session';
import el from '@/i18n/el';
import { RoleShell } from '../RoleShell';

describe('RoleShell assistant', () => {
  beforeEach(() => vi.restoreAllMocks());

  it.each(['CLIENT', 'FREELANCER', 'ADMIN'] as const)('mounts the launcher for %s', (role) => {
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'u', role });
    render(<MemoryRouter><RoleShell nav={[]} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: el.assistant.open })).toBeInTheDocument();
  });
});
