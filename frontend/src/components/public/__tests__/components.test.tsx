import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { FreelancerCard as Freelancer, PortfolioItem } from '@/api/types';
import el from '@/i18n/el';
import { Avatar } from '../Avatar';
import { FreelancerCard } from '../FreelancerCard';
import { Pagination } from '../Pagination';
import { StateBlock } from '../StateBlock';
import { Stars } from '../Stars';
import { WorkCard } from '../WorkCard';

vi.unmock('react-router-dom');

const base: Freelancer = {
  username: 'maria', displayName: 'Μαρία Κ.', title: 'Product designer', city: 'Αθήνα', hourlyRate: 35,
  avatarUrl: null, skills: [], categories: [], averageRating: null, reviewCount: 0, coverImageUrl: null,
};
const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

test('avatar falls back to initials instead of a stock photo', () => {
  const { container } = render(<Avatar name="Μαρία Κοντού" />);
  expect(container).toHaveTextContent('ΜΚ');
  expect(container.querySelector('img')).toBeNull();
});

test('freelancer card shows the rate and subtitle when present', () => {
  inRouter(<FreelancerCard freelancer={base} />);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/freelancers/maria');
  expect(screen.getByText('35€/ώρα')).toBeInTheDocument();
  expect(screen.getByText('Product designer · Αθήνα')).toBeInTheDocument();
});

test('freelancer card hides the rate and subtitle when the data is missing', () => {
  inRouter(<FreelancerCard freelancer={{ ...base, hourlyRate: null, title: null, city: null }} />);
  expect(screen.queryByText(/€\/ώρα/)).toBeNull();
  expect(screen.queryByText('·', { exact: false })).toBeNull();
});

test('a very long name wraps inside the card instead of being cut', () => {
  inRouter(<FreelancerCard freelancer={{ ...base, displayName: 'Α'.repeat(120) }} />);
  const name = screen.getByText('Α'.repeat(120));
  expect(name).toHaveClass('break-words');
  expect(name).not.toHaveClass('truncate');
});

test('work card shows at most three tags and links to the maker', () => {
  const item: PortfolioItem = {
    id: 1, title: 'Λογότυπο', description: null, imageUrl: null, tags: ['a', 'b', 'c', 'd'],
    createdAt: '2026-01-01T00:00:00Z', freelancerUsername: 'sofia', freelancerName: 'Σοφία Μ.',
    freelancerTitle: 'Branding', freelancerAvatarUrl: null,
  };
  inRouter(<WorkCard item={item} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/freelancers/sofia');
});

test('stars expose the rating as a single label', () => {
  render(<Stars rating={4.5} />);
  expect(screen.getByRole('img', { name: '4,5 στα 5' })).toBeInTheDocument();
});

test('error block announces itself and retries', async () => {
  const onRetry = vi.fn();
  render(<StateBlock kind="error" onRetry={onRetry} />);
  expect(screen.getByRole('alert')).toHaveTextContent(el.states.errorTitle);
  await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
  expect(onRetry).toHaveBeenCalledOnce();
});

test('pagination disables the ends and reports changes', async () => {
  const onChange = vi.fn();
  render(<Pagination page={0} totalPages={3} onChange={onChange} />);
  expect(screen.getByRole('button', { name: el.talent.previous })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: el.talent.next }));
  expect(onChange).toHaveBeenCalledWith(1);
});
