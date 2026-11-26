import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ApiError } from '@/api/client';
import * as publicApi from '@/api/public';
import type { FreelancerCard, Page, PortfolioItem } from '@/api/types';
import el from '@/i18n/el';
import Landing from '../Landing';

vi.unmock('axios');
vi.unmock('framer-motion');
vi.unmock('react-router-dom');
vi.mock('@/api/public', async (orig) => ({ ...(await orig<typeof publicApi>()), getFreelancers: vi.fn(), getPublicStats: vi.fn(), getCategories: vi.fn(), getRecentPortfolio: vi.fn(), getRecentReviews: vi.fn() }));

const f = (username: string, name: string): FreelancerCard => ({
  username, displayName: name, title: 'Developer', city: 'Αθήνα', hourlyRate: 40, avatarUrl: null, skills: [],
  categories: [], averageRating: 5, reviewCount: 1, coverImageUrl: null,
});
const page = (items: FreelancerCard[]): Page<FreelancerCard> => ({ items, page: 0, size: 2, total: items.length, totalPages: 1 });
const work: PortfolioItem = {
  id: 1, title: 'Brand', description: null, imageUrl: null, tags: ['Logo'], createdAt: '2026-01-01T00:00:00Z',
  freelancerUsername: 'sofia', freelancerName: 'Σοφία Μ.', freelancerTitle: 'Branding', freelancerAvatarUrl: null,
};

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
function renderLanding() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}
function mockOk(stats = { freelancers: 2, completedProjects: 1, reviews: 120, averageRating: 4.9 as number | null }) {
  vi.mocked(publicApi.getFreelancers).mockResolvedValue(page([f('maria', 'Μαρία Κ.'), f('giorgos', 'Γιώργος Α.')]));
  vi.mocked(publicApi.getPublicStats).mockResolvedValue(stats);
  vi.mocked(publicApi.getCategories).mockResolvedValue([
    { id: 1, slug: 'web', name: 'Web development', freelancerCount: 2 },
    { id: 2, slug: 'empty', name: 'Κενή', freelancerCount: 0 },
  ]);
  vi.mocked(publicApi.getRecentPortfolio).mockResolvedValue([work]);
  vi.mocked(publicApi.getRecentReviews).mockResolvedValue([]);
}
beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  }));
});

test('renders hero cards, sticker, categories and recent work from the API', async () => {
  mockOk();
  renderLanding();
  expect(await screen.findByRole('link', { name: el.cards.openProfile('Μαρία Κ.') })).toBeInTheDocument();
  expect(screen.getByText('★ 4,9 από 120 κριτικές')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Web development' })).toHaveAttribute('href', '/talent?category=web');
  expect(screen.queryByRole('link', { name: 'Κενή' })).toBeNull();
  expect(await screen.findByRole('link', { name: el.cards.workBy('Brand', 'Σοφία Μ.') })).toBeInTheDocument();
});

test('hides the sticker when there are no reviews', async () => {
  mockOk({ freelancers: 2, completedProjects: 0, reviews: 0, averageRating: null });
  renderLanding();
  await screen.findByRole('link', { name: el.cards.openProfile('Μαρία Κ.') });
  expect(screen.queryByText(/★/)).toBeNull();
});

test('search goes to /talent with an encoded query', async () => {
  mockOk();
  renderLanding();
  await userEvent.type(screen.getByRole('searchbox', { name: el.landing.searchLabel }), 'React developer');
  await userEvent.click(screen.getByRole('button', { name: el.landing.searchButton }));
  expect(await screen.findByTestId('where')).toHaveTextContent('/talent?q=React+developer');
});

test('shows an empty hero when no freelancer has a profile yet', async () => {
  mockOk();
  vi.mocked(publicApi.getFreelancers).mockResolvedValue(page([]));
  renderLanding();
  expect(await screen.findByText(el.landing.heroEmptyTitle)).toBeInTheDocument();
});

test('a failing section shows an error with retry while the rest still renders', async () => {
  mockOk();
  vi.mocked(publicApi.getRecentPortfolio).mockRejectedValueOnce(new ApiError('x', 500, null, null));
  renderLanding();
  const alert = await screen.findByRole('alert');
  vi.mocked(publicApi.getRecentPortfolio).mockResolvedValue([work]);
  await userEvent.click(within(alert).getByRole('button', { name: el.states.retry }));
  await waitFor(() => expect(screen.getByRole('link', { name: el.cards.workBy('Brand', 'Σοφία Μ.') })).toBeInTheDocument());
  expect(screen.getByRole('link', { name: el.cards.openProfile('Μαρία Κ.') })).toBeInTheDocument();
});

test('the rotating hero cards can be paused', async () => {
  mockOk();
  vi.mocked(publicApi.getRecentPortfolio).mockResolvedValue([]);
  renderLanding();
  await screen.findByRole('link', { name: el.cards.openProfile('Μαρία Κ.') });
  await userEvent.click(screen.getByRole('button', { name: el.landing.pauseSlides }));
  expect(screen.getByRole('button', { name: el.landing.playSlides })).toBeInTheDocument();
});
