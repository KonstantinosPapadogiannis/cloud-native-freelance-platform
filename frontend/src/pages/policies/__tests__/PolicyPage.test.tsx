import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getPolicies, getPolicyVersion, getPolicyVersions } from '@/api/policies';
import type { PolicyVersion, PolicyVersionSummary } from '@/api/policies';
import { el } from '@/i18n/el';
import { formatDate } from '@/lib/format';
import PoliciesIndex from '../PoliciesIndex';
import PolicyPage from '../PolicyPage';

vi.unmock('react-router-dom');
vi.mock('@/api/policies', () => ({ getPolicies: vi.fn(), getPolicyVersions: vi.fn(), getPolicyVersion: vi.fn() }));

const t = el.policies;

const body = `### REV-3.2 Επεξεργασία αξιολόγησης
<!-- tag: enforced; enforced-by: src/main/java/Secret.java#edit -->
Κείμενο του όρου.
`;

const summary = (version: number, over: Partial<PolicyVersionSummary> = {}): PolicyVersionSummary => ({
  version,
  effectiveFrom: '2026-01-15',
  legalReview: 'reviewed',
  changeSummary: `Αλλαγές ${version}`,
  current: false,
  upcoming: false,
  ...over,
});

const doc = (over: Partial<PolicyVersion> = {}): PolicyVersion => ({
  slug: 'reviews',
  title: 'Αξιολογήσεις',
  version: 1,
  effectiveFrom: '2026-01-15',
  legalReview: 'reviewed',
  changeSummary: 'Πρώτη έκδοση.',
  body,
  upcoming: false,
  ...over,
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/policies" element={<PoliciesIndex />} />
        <Route path="/policies/:slug" element={<PolicyPage />} />
        <Route path="/policies/:slug/v/:version" element={<PolicyPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.mocked(getPolicyVersions).mockResolvedValue([summary(1, { current: true })]);
  vi.mocked(getPolicyVersion).mockResolvedValue(doc());
});

test('clause headings get their id as anchor', async () => {
  renderAt('/policies/reviews');
  const heading = await screen.findByRole('heading', { level: 3, name: /REV-3\.2/ });
  expect(heading).toHaveAttribute('id', 'REV-3.2');
  expect(within(heading).getByRole('link')).toHaveAttribute('href', '/policies/reviews#REV-3.2');
  expect(screen.getByText(t.tags.enforced)).toBeInTheDocument();
  expect(screen.getByText('Κείμενο του όρου.')).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/enforced-by|Secret\.java|<!--/);
});

test('scrolls to the clause in the address once the text has loaded', async () => {
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  renderAt('/policies/reviews#REV-3.2');
  const heading = await screen.findByRole('heading', { level: 3, name: /REV-3\.2/ });
  await vi.waitFor(() => expect(scrolled).toHaveBeenCalled());
  expect(scrolled.mock.contexts[0]).toBe(heading);
});

test('pending legal review shows the draft notice', async () => {
  vi.mocked(getPolicyVersion).mockResolvedValue(doc({ legalReview: 'pending' }));
  renderAt('/policies/reviews');
  expect(await screen.findByText(t.draftNotice)).toBeInTheDocument();
});

test('a reviewed text has no draft notice', async () => {
  renderAt('/policies/reviews');
  await screen.findByRole('heading', { level: 1, name: 'Αξιολογήσεις' });
  expect(screen.queryByText(t.draftNotice)).not.toBeInTheDocument();
});

test('upcoming version shows its date and is not labelled current', async () => {
  vi.mocked(getPolicyVersions).mockResolvedValue([
    summary(2, { upcoming: true, effectiveFrom: '2027-03-01' }),
    summary(1, { current: true }),
  ]);
  vi.mocked(getPolicyVersion).mockResolvedValue(doc({ version: 2, upcoming: true, effectiveFrom: '2027-03-01' }));
  renderAt('/policies/reviews/v/2');
  expect(await screen.findByText(t.upcomingNotice(formatDate('2027-03-01')))).toBeInTheDocument();
  expect(getPolicyVersion).toHaveBeenCalledWith('reviews', '2');
  expect(screen.queryByText(t.inForceSince(formatDate('2027-03-01')))).not.toBeInTheDocument();
  const rows = within(screen.getByRole('list', { name: t.history })).getAllByRole('listitem');
  expect(rows[0]).not.toHaveTextContent(t.current);
  expect(rows[1]).toHaveTextContent(t.current);
});

test('the policy address opens the version in force', async () => {
  vi.mocked(getPolicyVersions).mockResolvedValue([
    summary(3, { upcoming: true }),
    summary(2, { current: true }),
    summary(1),
  ]);
  renderAt('/policies/reviews');
  await screen.findByRole('heading', { level: 1, name: 'Αξιολογήσεις' });
  expect(getPolicyVersion).toHaveBeenCalledWith('reviews', 2);
});

test('with nothing in force yet, shows the soonest upcoming version as upcoming', async () => {
  vi.mocked(getPolicyVersions).mockResolvedValue([
    summary(2, { upcoming: true, effectiveFrom: '2027-06-01' }),
    summary(1, { upcoming: true, effectiveFrom: '2027-03-01' }),
  ]);
  vi.mocked(getPolicyVersion).mockResolvedValue(doc({ upcoming: true, effectiveFrom: '2027-03-01' }));
  renderAt('/policies/reviews');
  expect(await screen.findByText(t.upcomingNotice(formatDate('2027-03-01')))).toBeInTheDocument();
  expect(getPolicyVersion).toHaveBeenCalledWith('reviews', 1);
});

test('empty list shows the empty state', async () => {
  vi.mocked(getPolicies).mockResolvedValue([]);
  renderAt('/policies');
  expect(await screen.findByText('Δεν υπάρχουν ακόμη δημοσιευμένες πολιτικές.')).toBeInTheDocument();
});

test('the list tells apart policies in force from upcoming ones', async () => {
  vi.mocked(getPolicies).mockResolvedValue([
    {
      slug: 'privacy',
      title: 'Απόρρητο',
      currentVersion: null,
      upcomingVersion: 1,
      upcomingFrom: '2027-03-01',
      legalReview: 'pending',
    },
    {
      slug: 'reviews',
      title: 'Αξιολογήσεις',
      currentVersion: 2,
      upcomingVersion: null,
      upcomingFrom: null,
      legalReview: 'reviewed',
    },
  ]);
  renderAt('/policies');
  expect(await screen.findByRole('link', { name: 'Απόρρητο' })).toHaveAttribute('href', '/policies/privacy');
  const [privacy, reviews] = screen.getAllByRole('article');
  expect(privacy).toHaveTextContent(t.upcomingVersion(1, formatDate('2027-03-01')));
  expect(privacy).toHaveTextContent(t.draftBadge);
  expect(privacy).not.toHaveTextContent(t.current);
  expect(reviews).toHaveTextContent(t.versionNumber(2));
  expect(reviews).toHaveTextContent(t.current);
  expect(reviews).not.toHaveTextContent(t.draftBadge);
});
