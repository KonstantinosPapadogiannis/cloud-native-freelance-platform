import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FeaturedReview, PortfolioItem } from '@/api/types';
import el from '@/i18n/el';
import { Dots } from '../Dots';
import { ReviewSlider } from '../ReviewSlider';
import { WorkCarousel } from '../WorkCarousel';

vi.unmock('react-router-dom');
vi.unmock('framer-motion');

const motionPreference = (reduce: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(),
  }));
};
const review = (id: number, comment: string) =>
  ({ id, rating: 5, comment, authorName: 'Νίκος', authorAvatarUrl: null, freelancerName: 'Σοφία', freelancerUsername: 'sofia', freelancerTitle: null, freelancerAvatarUrl: null }) as unknown as FeaturedReview;
const work = (id: number): PortfolioItem => ({
  id, title: `Έργο ${id}`, description: null, imageUrl: null, tags: [], createdAt: '2026-01-01T00:00:00Z',
  freelancerUsername: 'sofia', freelancerName: 'Σοφία Μ.', freelancerTitle: null, freelancerAvatarUrl: null,
});
const pause = () => screen.getByRole('button', { name: el.landing.pauseSlides });
const play = () => screen.getByRole('button', { name: el.landing.playSlides });

beforeEach(() => {
  vi.useFakeTimers();
  motionPreference(false);
});
afterEach(() => vi.useRealTimers());

test('review slider stops for good until play is pressed', () => {
  render(
    <MemoryRouter>
      <ReviewSlider reviews={[review(1, 'Πρώτη'), review(2, 'Δεύτερη')]} />
    </MemoryRouter>,
  );
  const current = () => document.querySelector('button[aria-current="true"]')?.getAttribute('aria-label');
  fireEvent.click(pause());
  fireEvent.blur(play());
  act(() => vi.advanceTimersByTime(20_000));
  expect(current()).toBe(el.landing.goToSlide(1));
  fireEvent.click(play());
  fireEvent.blur(pause());
  act(() => vi.advanceTimersByTime(5000));
  expect(current()).toBe(el.landing.goToSlide(2));
});

test('review slider keeps moving under a resting mouse pointer', () => {
  render(
    <MemoryRouter>
      <ReviewSlider reviews={[review(1, 'Πρώτη'), review(2, 'Δεύτερη')]} />
    </MemoryRouter>,
  );
  fireEvent.mouseEnter(screen.getByRole('blockquote').closest('.bg-night')!);
  act(() => vi.advanceTimersByTime(5000));
  expect(document.querySelector('button[aria-current="true"]')).toHaveAttribute('aria-label', el.landing.goToSlide(2));
});

test('work carousel stops drifting when paused', () => {
  const scrolls = vi.fn();
  Element.prototype.scrollTo = scrolls;
  Element.prototype.scrollBy = scrolls;
  render(
    <MemoryRouter>
      <WorkCarousel items={[work(1), work(2)]} />
    </MemoryRouter>,
  );
  fireEvent.click(pause());
  fireEvent.blur(play());
  act(() => vi.advanceTimersByTime(20_000));
  expect(scrolls).not.toHaveBeenCalled();
  fireEvent.click(play());
  fireEvent.blur(pause());
  act(() => vi.advanceTimersByTime(4000));
  expect(scrolls).toHaveBeenCalledTimes(1);
});

test('dots have a 24px hit area around the same small dot', () => {
  render(<Dots count={3} active={0} onSelect={() => undefined} />);
  const [active, other] = screen.getAllByRole('button');
  expect(active).toHaveClass('h-6', 'min-w-6');
  expect(active.firstElementChild).toHaveClass('h-2', 'w-7');
  expect(other.firstElementChild).toHaveClass('h-2', 'w-2');
});

