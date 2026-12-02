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
  getApplicationsToMyProjects: vi.fn(),
  getConversations: vi.fn(),
  decideApplication: vi.fn(),
}));
vi.mock('@/api/public', () => ({ getCategories: vi.fn() }));

import el from '@/i18n/el';
import * as app from '@/api/app';
import Overview from '../Overview';
import Projects from '../Projects';
import Applications from '../Applications';
import type { Application, Conversation } from '@/api/appTypes';

const m = vi.mocked(app);

describe('client dashboard', () => {
  beforeEach(() => {
    m.getClientStats.mockResolvedValue({ activeProjects: 4, completedProjects: 7, pendingApplications: 2 });
    m.getMyProjects.mockResolvedValue([]);
  });

  it('shows the stats from the backend', async () => {
    render(
      <MemoryRouter>
        <Overview />
      </MemoryRouter>,
    );
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('tells a client without projects where to publish the first one', async () => {
    render(
      <MemoryRouter>
        <Overview />
      </MemoryRouter>,
    );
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
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Too vague')).toBeInTheDocument();
    expect(screen.getByText(el.app.client.reasonLabel)).toBeInTheDocument();
    expect(screen.queryByText('Looks fine')).not.toBeInTheDocument();
  });

  it('shows an empty state when the client has no projects', async () => {
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(m.getMyProjects).toHaveBeenCalled();
  });
});

describe('chat from the client applications', () => {
  const application = (id: number, freelancer: string, over: Partial<Application> = {}): Application => ({
    id,
    projectTitle: 'Site',
    project_id: 7,
    projectStatus: 'APPROVED',
    cover_letter: null,
    applicationStatus: 'WAITING',
    freelancer,
    created_at: null,
    cvFilePath: null,
    ...over,
  });
  const link = (name: string) => screen.queryByRole('link', { name: el.app.messenger.openChatWith(name, 'Site') });

  it('links to the conversation of each applicant who can be reached or has history', async () => {
    m.getApplicationsToMyProjects.mockResolvedValue([
      application(1, 'waiting'),
      application(2, 'chosen', { applicationStatus: 'APPROVED', projectStatus: 'IN_PROGRESS' }),
      application(3, 'refused', { applicationStatus: 'REJECTED' }),
      application(4, 'silent', { applicationStatus: 'REJECTED' }),
      application(5, 'closed', { projectStatus: 'EXPIRED' }),
    ]);
    m.getConversations.mockResolvedValue([{ projectId: 7, freelancerUsername: 'refused' } as Conversation]);
    render(
      <MemoryRouter>
        <Applications />
      </MemoryRouter>,
    );
    await screen.findByRole('link', { name: el.app.messenger.openChatWith('refused', 'Site') });
    expect(link('waiting')).toHaveAttribute('href', '/client/messages?project=7&freelancer=waiting');
    expect(link('chosen')).toHaveAttribute('href', '/client/messages?project=7&freelancer=chosen');
    expect(link('silent')).not.toBeInTheDocument();
    expect(link('closed')).not.toBeInTheDocument();
  });
});
