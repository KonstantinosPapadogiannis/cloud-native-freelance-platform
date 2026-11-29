import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { getProviders, getSecurity, startLink, unlink, type SecurityOverview } from '@/api/oauth';
import { ApiError } from '@/api/ApiError';
import { el } from '@/i18n/el';
import { logout } from '@/lib/session';
import { roleNav } from '@/layouts/roleNav';
import AccountSecurity from '../AccountSecurity';

vi.unmock('react-router-dom');
vi.mock('@/api/oauth', () => ({ getProviders: vi.fn(), getSecurity: vi.fn(), startLink: vi.fn(), unlink: vi.fn() }));
vi.mock('@/lib/session', () => ({ logout: vi.fn() }));

const t = el.oauth.security;
const assign = vi.fn();
const google = { provider: 'google' as const, email: 'maria@example.com', createdAt: '2026-11-02T10:00:00Z', lastUsedAt: '2026-11-20T10:00:00Z' };

const overview = (over: Partial<SecurityOverview> = {}): SecurityOverview => ({
  hasPassword: true,
  canLinkProviders: true,
  recentSignIn: true,
  identities: [google],
  ...over,
});

const renderPage = (url = '/account/security') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AccountSecurity />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.stubGlobal('location', { ...window.location, assign });
  vi.stubGlobal('confirm', vi.fn(() => true));
  vi.mocked(getProviders).mockResolvedValue([{ id: 'google', name: 'Google' }, { id: 'github', name: 'GitHub' }]);
  vi.mocked(getSecurity).mockResolvedValue(overview());
});
afterEach(() => vi.unstubAllGlobals());

test.each([
  [true, t.passwordSet, t.passwordChange],
  [false, t.passwordMissing, t.passwordCreate],
])('says whether a password exists (%s)', async (hasPassword, text, action) => {
  vi.mocked(getSecurity).mockResolvedValue(overview({ hasPassword }));
  renderPage();
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', '/forgot-password');
});

test('lists a linked identity and offers the others', async () => {
  renderPage();
  expect(await screen.findByText('maria@example.com')).toBeInTheDocument();
  expect(screen.getByText(/2 Νοεμβρίου 2026/)).toBeInTheDocument();
  expect(screen.getByText(/20 Νοεμβρίου 2026/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t.removeNamed('Google') })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: t.linkNamed('GitHub') })).toBeInTheDocument();
});

test('linking leaves for the provider', async () => {
  vi.mocked(startLink).mockResolvedValue('https://provider.example/auth');
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: t.linkNamed('GitHub') }));
  expect(startLink).toHaveBeenCalledWith('github');
  expect(assign).toHaveBeenCalledWith('https://provider.example/auth');
});

test('removing asks first, calls once and reloads', async () => {
  let finish = () => {};
  vi.mocked(unlink).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
  vi.mocked(getSecurity).mockResolvedValueOnce(overview()).mockResolvedValue(overview({ identities: [] }));
  renderPage();
  await userEvent.dblClick(await screen.findByRole('button', { name: t.removeNamed('Google') }));
  finish();
  expect(await screen.findByRole('status')).toHaveTextContent(t.removed('Google'));
  expect(confirm).toHaveBeenCalledWith(t.confirmRemove('Google'));
  expect(unlink).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole('button', { name: t.linkNamed('Google') })).toBeInTheDocument();
});

test('a refused confirmation changes nothing', async () => {
  vi.mocked(confirm).mockReturnValue(false);
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: t.removeNamed('Google') }));
  expect(unlink).not.toHaveBeenCalled();
});

test('the last sign-in method stays, with the reason', async () => {
  vi.mocked(unlink).mockRejectedValue(new ApiError('x', 409, 'LAST_SIGN_IN_METHOD', null));
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: t.removeNamed('Google') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(el.oauth.lastMethod);
});

test('an old sign-in is explained and can be renewed', async () => {
  vi.mocked(getSecurity).mockResolvedValue(overview({ recentSignIn: false }));
  renderPage();
  expect(await screen.findByText(el.oauth.reauth)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: t.signInAgain }));
  expect(logout).toHaveBeenCalled();
});

test('a refused change for an old sign-in offers to sign in again', async () => {
  vi.mocked(startLink).mockRejectedValue(new ApiError('x', 403, 'REAUTH_REQUIRED', null));
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: t.linkNamed('GitHub') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(el.oauth.reauth);
  expect(screen.getByRole('button', { name: t.signInAgain })).toBeInTheDocument();
});

test('an administrator is offered no provider', async () => {
  vi.mocked(getSecurity).mockResolvedValue(overview({ canLinkProviders: false, identities: [] }));
  renderPage();
  expect(await screen.findByText(el.oauth.notAllowed)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: t.linkNamed('GitHub') })).toBeNull();
});

test('says when no provider is available', async () => {
  vi.mocked(getProviders).mockResolvedValue([]);
  vi.mocked(getSecurity).mockResolvedValue(overview({ identities: [] }));
  renderPage();
  expect(await screen.findByText(t.noProviders)).toBeInTheDocument();
});

test.each([
  ['/account/security?linked=google', 'status', t.linked('Google')],
  ['/account/security?oauth_error=OAUTH_IDENTITY_IN_USE&provider=google', 'alert', el.oauth.identityInUse],
])('reports the outcome of a round trip: %s', async (url, role, text) => {
  renderPage(url);
  await screen.findByText('maria@example.com');
  expect(screen.getByRole(role)).toHaveTextContent(text);
});

test('ignores an unknown linked value', async () => {
  renderPage('/account/security?linked=evil.example');
  await screen.findByText('maria@example.com');
  expect(screen.queryByRole('status')).toBeNull();
});

test('a failed load offers a retry and invents nothing', async () => {
  vi.mocked(getSecurity).mockRejectedValueOnce(new ApiError(el.errors.network, null, null, null));
  renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.network);
  expect(screen.queryByText(t.passwordSet)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: el.states.retry }));
  expect(await screen.findByText(t.passwordSet)).toBeInTheDocument();
});

test.each(['ADMIN', 'CLIENT', 'FREELANCER'] as const)('%s reaches the page from the navigation', (role) => {
  expect(roleNav[role].map((item) => item.to)).toContain('/account/security');
});
