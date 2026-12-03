import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { getProviders, getSecurity, startLink, unlink, type SecurityOverview } from '@/api/oauth';
import { ApiError } from '@/api/ApiError';
import { el } from '@/i18n/el';
import { logout } from '@/lib/session';
import { register, registrationOptions, remove, rename } from '@/api/passkeys';
import { createPasskey, passkeysSupported } from '@/lib/webauthn';
import { roleNav } from '@/layouts/roleNav';
import AccountSecurity from '../AccountSecurity';

vi.unmock('react-router-dom');
vi.mock('@/api/oauth', () => ({ getProviders: vi.fn(), getSecurity: vi.fn(), startLink: vi.fn(), unlink: vi.fn() }));
vi.mock('@/lib/session', () => ({ logout: vi.fn() }));
vi.mock('@/api/passkeys', () => ({
  registrationOptions: vi.fn(),
  register: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('@/lib/webauthn', async (original) => ({
  ...(await original<typeof import('@/lib/webauthn')>()),
  passkeysSupported: vi.fn(),
  createPasskey: vi.fn(),
}));

const t = el.oauth.security;
const assign = vi.fn();
const google = {
  provider: 'google' as const,
  email: 'maria@example.com',
  createdAt: '2026-11-02T10:00:00Z',
  lastUsedAt: '2026-11-20T10:00:00Z',
};

const laptop = { id: 7, name: 'Φορητός', createdAt: '2026-11-03T10:00:00Z', lastUsedAt: '2026-11-21T10:00:00Z' };
const credential = { id: 'AQID' } as Awaited<ReturnType<typeof createPasskey>>;
const k = el.passkeys;
const nameField = () => screen.findByRole('textbox', { name: k.name });
const withPasskey = (over: Partial<SecurityOverview> = {}) =>
  vi.mocked(getSecurity).mockResolvedValue(overview({ passkeys: [laptop], ...over }));

const overview = (over: Partial<SecurityOverview> = {}): SecurityOverview => ({
  email: 'maria@example.com',
  hasPassword: true,
  canLinkProviders: true,
  recentSignIn: true,
  identities: [google],
  passkeys: [],
  ...over,
});

const renderPage = (url = '/account/security') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AccountSecurity />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(passkeysSupported).mockReturnValue(true);
  vi.mocked(registrationOptions).mockResolvedValue({ ticket: 'ticket', publicKey: { challenge: 'AQID' } });
  vi.mocked(createPasskey).mockResolvedValue(credential);
  vi.mocked(register).mockResolvedValue(laptop);
  vi.mocked(rename).mockResolvedValue();
  vi.mocked(remove).mockResolvedValue();
  vi.stubGlobal('location', { ...window.location, assign });
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
  vi.mocked(getProviders).mockResolvedValue([
    { id: 'google', name: 'Google' },
    { id: 'github', name: 'GitHub' },
  ]);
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
  vi.mocked(getSecurity)
    .mockResolvedValueOnce(overview())
    .mockResolvedValue(overview({ identities: [] }));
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

test('lists a passkey with its dates', async () => {
  withPasskey();
  renderPage();
  expect(await screen.findByText('Φορητός')).toBeInTheDocument();
  expect(screen.getByText(/3 Νοεμβρίου 2026.*21 Νοεμβρίου 2026/)).toBeInTheDocument();
});

test('says when there is no passkey', async () => {
  renderPage();
  expect(await screen.findByText(k.none)).toBeInTheDocument();
});

test('adding runs one ceremony, reloads and reports success', async () => {
  vi.mocked(getSecurity)
    .mockResolvedValueOnce(overview())
    .mockResolvedValue(overview({ passkeys: [laptop] }));
  renderPage();
  const field = await nameField();
  expect(screen.getByRole('button', { name: k.add })).toBeDisabled();
  await userEvent.type(field, '   ');
  expect(screen.getByRole('button', { name: k.add })).toBeDisabled();
  await userEvent.type(field, 'Φορητός ');
  await userEvent.dblClick(screen.getByRole('button', { name: k.add }));
  expect(await screen.findByRole('status')).toHaveTextContent(k.added('Φορητός'));
  expect(registrationOptions).toHaveBeenCalledTimes(1);
  expect(createPasskey).toHaveBeenCalledWith({ challenge: 'AQID' });
  expect(register).toHaveBeenCalledTimes(1);
  expect(register).toHaveBeenCalledWith('ticket', 'Φορητός', credential);
  expect(await screen.findByRole('button', { name: k.removeNamed('Φορητός') })).toBeInTheDocument();
  expect(field).toHaveValue('');
});

test.each([
  ['a cancelled prompt', new DOMException('', 'NotAllowedError'), k.cancelled],
  ['a passkey already on the device', new DOMException('', 'InvalidStateError'), k.onThisDevice],
  ['another browser failure', new DOMException('', 'SecurityError'), el.errors.byCode.PASSKEY_REGISTRATION_FAILED],
])('%s while adding is explained and the name stays', async (_name, failure, text) => {
  vi.mocked(createPasskey).mockRejectedValue(failure);
  renderPage();
  const field = await nameField();
  await userEvent.type(field, 'Φορητός');
  await userEvent.click(screen.getByRole('button', { name: k.add }));
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
  expect(register).not.toHaveBeenCalled();
  expect(field).toHaveValue('Φορητός');
});

test('renaming saves the trimmed name', async () => {
  withPasskey();
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: k.renameNamed('Φορητός') }));
  const field = screen.getByRole('textbox', { name: k.newName('Φορητός') });
  expect(field).toHaveFocus();
  await userEvent.clear(field);
  expect(screen.getByRole('button', { name: k.save })).toBeDisabled();
  await userEvent.type(field, ' Γραφείο {Enter}');
  expect(rename).toHaveBeenCalledWith(7, 'Γραφείο');
  expect(await screen.findByRole('status')).toHaveTextContent(k.renamed);
});

test('a cancelled rename changes nothing', async () => {
  withPasskey();
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: k.renameNamed('Φορητός') }));
  await userEvent.click(screen.getByRole('button', { name: k.cancel }));
  expect(rename).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: k.renameNamed('Φορητός') })).toBeInTheDocument();
});

test('removing a passkey asks first and reloads', async () => {
  vi.mocked(getSecurity)
    .mockResolvedValueOnce(overview({ passkeys: [laptop] }))
    .mockResolvedValue(overview());
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: k.removeNamed('Φορητός') }));
  expect(confirm).toHaveBeenCalledWith(k.confirmRemove('Φορητός'));
  expect(remove).toHaveBeenCalledWith(7);
  expect(await screen.findByRole('status')).toHaveTextContent(k.removed('Φορητός'));
  expect(await screen.findByText(k.none)).toBeInTheDocument();
});

test('the only way in cannot be removed', async () => {
  vi.mocked(remove).mockRejectedValue(new ApiError('x', 409, 'LAST_SIGN_IN_METHOD', null));
  withPasskey();
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: k.removeNamed('Φορητός') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(el.oauth.lastMethod);
});

test('an administrator with no passkey can renew an old sign-in and add one', async () => {
  vi.mocked(getSecurity).mockResolvedValue(overview({ canLinkProviders: false, recentSignIn: false, identities: [] }));
  renderPage();
  expect(await screen.findByRole('button', { name: t.signInAgain })).toBeInTheDocument();
  await userEvent.type(await nameField(), 'Φορητός');
  expect(screen.getByRole('button', { name: k.add })).toBeEnabled();
});

test('a browser without passkeys lists and removes but adds none', async () => {
  vi.mocked(passkeysSupported).mockReturnValue(false);
  withPasskey();
  renderPage();
  expect(await screen.findByRole('button', { name: k.removeNamed('Φορητός') })).toBeInTheDocument();
  expect(screen.getByText(k.unsupported)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: k.add })).toBeNull();
});

describe('the outcome of an action', () => {
  const scrolled = vi.fn();
  beforeEach(() => {
    Element.prototype.scrollIntoView = function (this: Element, options) {
      scrolled(this.textContent, options);
    };
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  test('is brought into view after a success', async () => {
    renderPage();
    await userEvent.type(await nameField(), 'Φορητός');
    expect(scrolled).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: k.add }));
    await screen.findByText(k.added('Φορητός'));
    expect(scrolled).toHaveBeenLastCalledWith(k.added('Φορητός'), { block: 'nearest' });
  });

  test('is brought into view after a failure', async () => {
    vi.mocked(startLink).mockRejectedValue(new ApiError(el.errors.unknown, 500, null, null));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: t.linkNamed('GitHub') }));
    await screen.findByRole('alert');
    expect(scrolled).toHaveBeenLastCalledWith(el.errors.unknown, { block: 'nearest' });
  });
});

test('links to the sign-in help', () => {
  renderPage();
  expect(screen.getByRole('link', { name: el.help.signIn.link })).toHaveAttribute('href', '/help/sign-in');
});
