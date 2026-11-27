import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getClientStats: vi.fn(),
  getMyProjects: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  completeProject: vi.fn(),
}));
vi.mock('@/api/public', () => ({ getCategories: vi.fn() }));

import el from '@/i18n/el';
import * as app from '@/api/app';
import Overview from '../Overview';
import Projects from '../Projects';

const m = vi.mocked(app);

describe('client dashboard', () => {
  beforeEach(() => {
    m.getClientStats.mockResolvedValue({ activeProjects: 4, completedProjects: 7, pendingApplications: 2 });
    m.getMyProjects.mockResolvedValue([]);
  });

  it('shows the stats from the backend', async () => {
    render(<MemoryRouter><Overview /></MemoryRouter>);
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('tells a client without projects where to publish the first one', async () => {
    render(<MemoryRouter><Overview /></MemoryRouter>);
    const link = await screen.findByRole('link', { name: el.app.client.overviewEmptyCta });
    expect(link).toHaveAttribute('href', '/client/projects');
    expect(screen.getByText(el.app.client.overviewEmptyText)).toBeInTheDocument();
  });

  it('shows why an admin denied a project', async () => {
    const base = { description: 'x', budget: 100, deadline: '2027-01-01' };
    m.getMyProjects.mockResolvedValue([
      { ...base, id: 1, title: 'Denied one', projectStatus: 'DENIED', statusReason: 'Too vague' },
      { ...base, id: 2, title: 'Approved one', projectStatus: 'APPROVED', statusReason: 'Looks fine' },
    ]);
    render(<MemoryRouter><Projects /></MemoryRouter>);
    expect(await screen.findByText('Too vague')).toBeInTheDocument();
    expect(screen.getByText(el.app.client.reasonLabel)).toBeInTheDocument();
    expect(screen.queryByText('Looks fine')).not.toBeInTheDocument();
  });

  it('shows an empty state when the client has no projects', async () => {
    render(<MemoryRouter><Projects /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(m.getMyProjects).toHaveBeenCalled();
  });
});
