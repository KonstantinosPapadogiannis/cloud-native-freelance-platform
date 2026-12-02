import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('react-router-dom');
vi.unmock('axios');
vi.unmock('framer-motion');

vi.mock('@/api/app', () => ({
  getAvailableProjects: vi.fn(),
  getMyApplications: vi.fn(),
  applyToProject: vi.fn(),
  saveFile: vi.fn(),
}));

import * as app from '@/api/app';
import el from '@/i18n/el';
import FindProjects from '../FindProjects';
import Listing from '../Listing';

const m = vi.mocked(app);
const t = el.app.freelancer;
const description = 'Πρώτη παράγραφος.\nΔεύτερη παράγραφος με όλες τις λεπτομέρειες.';

beforeEach(() => {
  vi.clearAllMocks();
  m.getMyApplications.mockResolvedValue([]);
  m.getAvailableProjects.mockResolvedValue([
    {
      id: 7,
      title: 'Site',
      description,
      budget: 300,
      deadline: '2026-12-30',
      clientName: 'Μαρία Λαμπράκη',
      projectStatus: 'APPROVED',
    },
  ]);
  m.applyToProject.mockResolvedValue();
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/freelancer/projects" element={<FindProjects />} />
        <Route path="/freelancer/projects/:id" element={<Listing />} />
      </Routes>
    </MemoryRouter>,
  );

describe('listing page', () => {
  it('opens from the card and leads back to the same search', async () => {
    open('/freelancer/projects?q=site');
    await userEvent.click(await screen.findByRole('link', { name: el.listing.more }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Site' })).toBeInTheDocument();
    expect(screen.getByText(/Δεύτερη παράγραφος/)).not.toHaveClass('line-clamp-3');
    expect(screen.getByText('Μαρία Λαμπράκη')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: el.listing.backProjects }));
    expect(await screen.findByRole('searchbox')).toHaveValue('site');
  });

  it('applies from the listing page', async () => {
    open('/freelancer/projects/7');
    await userEvent.click(await screen.findByRole('button', { name: t.apply }));
    await userEvent.type(screen.getByLabelText(t.coverLetter), 'Γεια');
    await userEvent.click(screen.getByRole('button', { name: t.applySend }));
    expect(await screen.findByText(t.applyDone)).toBeInTheDocument();
    expect(m.applyToProject).toHaveBeenCalledWith(7, 'Γεια');
  });

  it('shows an existing application instead of the button', async () => {
    m.getMyApplications.mockResolvedValue([{ project_id: 7 }] as never);
    open('/freelancer/projects/7');
    expect(await screen.findByText(t.applyDone)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.apply })).not.toBeInTheDocument();
  });

  it('says so when the listing is gone', async () => {
    open('/freelancer/projects/99');
    expect(await screen.findByRole('heading', { name: el.listing.missingTitle })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('link', { name: el.listing.backProjects })).toBeInTheDocument());
  });
});
