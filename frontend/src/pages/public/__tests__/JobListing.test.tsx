import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as publicApi from '@/api/public';
import el from '@/i18n/el';
import Jobs from '../Jobs';
import JobListing from '../JobListing';

vi.unmock('axios');
vi.unmock('framer-motion');
vi.unmock('react-router-dom');
vi.mock('@/api/public', async (orig) => ({ ...(await orig<typeof publicApi>()), getPublicProjects: vi.fn() }));

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() });
  vi.mocked(publicApi.getPublicProjects).mockImplementation(async (page = 0) => ({
    items: [{ id: page + 1, title: `Έργο ${page + 1}`, description: `Όλο το κείμενο ${page + 1}`, budget: 400, deadline: null, createdAt: null, imageUrl: null }],
    page, size: 12, total: 24, totalPages: 2,
  }));
});

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/jobs" element={<Jobs />} />
        <Route path="/jobs/:id" element={<JobListing />} />
      </Routes>
    </MemoryRouter>,
  );

it('opens a listing from page two and returns to page two', async () => {
  open('/jobs?page=2');
  await userEvent.click(await screen.findByRole('link', { name: el.listing.more }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Έργο 2' })).toBeInTheDocument();
  expect(screen.getByText('Όλο το κείμενο 2')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: el.jobs.cta })[0]).toHaveAttribute('href', '/login');
  await userEvent.click(screen.getByRole('link', { name: el.listing.backJobs }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Έργο 2' })).toBeInTheDocument();
});

it('opens a direct address of a listing beyond the first page', async () => {
  open('/jobs/2');
  expect(await screen.findByRole('heading', { level: 1, name: 'Έργο 2' })).toBeInTheDocument();
});

it('says so when no open listing has that address', async () => {
  open('/jobs/99');
  expect(await screen.findByRole('heading', { name: el.listing.missingTitle })).toBeInTheDocument();
});
