import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as publicApi from '@/api/public';
import type { FreelancerDetail, PortfolioItem } from '@/api/types';
import el from '@/i18n/el';
import FreelancerProfile from '../FreelancerProfile';

vi.unmock('axios');
vi.unmock('framer-motion');
vi.unmock('react-router-dom');
vi.mock('@/api/public', async (orig) => ({ ...(await orig<typeof publicApi>()), getFreelancer: vi.fn() }));

const work = (id: number, title: string): PortfolioItem => ({
  id, title, description: null, imageUrl: null, tags: [], createdAt: '2026-01-01T00:00:00Z',
  freelancerUsername: 'sofia', freelancerName: 'Σοφία Μ.', freelancerTitle: null, freelancerAvatarUrl: null,
});
const detail: FreelancerDetail = {
  username: 'sofia', displayName: 'Σοφία Μ.', title: null, city: null, hourlyRate: null, avatarUrl: null,
  skills: [], categories: [], averageRating: null, reviewCount: 0, coverImageUrl: null, bio: null,
  portfolio: [work(1, 'Πρώτη'), work(2, 'Δεύτερη')], reviews: [],
};

async function openSecond() {
  vi.mocked(publicApi.getFreelancer).mockResolvedValue(detail);
  render(
    <MemoryRouter initialEntries={['/talent/sofia']}>
      <Routes>
        <Route path="/talent/:username" element={<FreelancerProfile />} />
      </Routes>
    </MemoryRouter>,
  );
  const opener = await screen.findByRole('button', { name: 'Δεύτερη' });
  await userEvent.click(opener);
  return { opener, dialog: screen.getByRole('dialog', { name: el.profile.lightboxLabel }) };
}
const shown = () => screen.getByRole('dialog').querySelector('p')?.textContent;

describe('portfolio lightbox', () => {
  it('starts on the close button', async () => {
    await openSecond();
    expect(screen.getByRole('button', { name: el.profile.lightboxClose })).toHaveFocus();
  });

  it('moves between works with the arrow keys', async () => {
    await openSecond();
    expect(shown()).toBe('Δεύτερη');
    await userEvent.keyboard('{ArrowRight}');
    expect(shown()).toBe('Πρώτη');
    await userEvent.keyboard('{ArrowLeft}');
    expect(shown()).toBe('Δεύτερη');
  });

  it('is marked as an overlay so it does not take the page background', async () => {
    const { dialog } = await openSecond();
    // app.css paints every [data-ui="v2"] without data-slot as a page root.
    expect(dialog).toHaveAttribute('data-slot', 'lightbox');
  });

  it('keeps Tab inside the dialog', async () => {
    const { dialog } = await openSecond();
    for (let i = 0; i < 5; i += 1) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it('hides the page behind it and locks its scroll', async () => {
    await openSecond();
    expect(screen.queryByRole('button', { name: 'Πρώτη' })).not.toBeInTheDocument();
    expect(document.body).toHaveAttribute('data-scroll-locked');
  });

  it('closes on Escape and returns focus to the work that opened it', async () => {
    const { opener } = await openSecond();
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
