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

  it('shows an empty state when the client has no projects', async () => {
    render(<MemoryRouter><Projects /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(m.getMyProjects).toHaveBeenCalled();
  });
});
