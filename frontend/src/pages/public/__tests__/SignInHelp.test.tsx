import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getProviders } from '@/api/oauth';
import { getSessionPolicy } from '@/api/session';
import { el } from '@/i18n/el';
import { passkeysSupported } from '@/lib/webauthn';
import SignInHelp from '../SignInHelp';

vi.unmock('react-router-dom');
vi.mock('@/api/oauth', () => ({ getProviders: vi.fn() }));
vi.mock('@/api/session', () => ({ getSessionPolicy: vi.fn() }));
vi.mock('@/lib/webauthn', () => ({ passkeysSupported: vi.fn() }));

const t = el.help.signIn;
const renderPage = () =>
  render(
    <MemoryRouter>
      <SignInHelp />
    </MemoryRouter>,
  );
const section = (name: string) => screen.queryByRole('heading', { level: 2, name });

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.mocked(getProviders).mockResolvedValue([{ id: 'github', name: 'GitHub' }]);
  vi.mocked(getSessionPolicy).mockResolvedValue({ idleTimeoutMinutes: 45 });
  vi.mocked(passkeysSupported).mockReturnValue(true);
});

test('explains every way in, the idle limit, recovery and approval', async () => {
  renderPage();
  expect(screen.getByRole('heading', { level: 1, name: t.title })).toBeInTheDocument();
  for (const name of [t.password.title, t.passkeys.title, t.idle.title, t.recovery.title, t.approval.title]) {
    expect(section(name)).toBeInTheDocument();
  }
  expect(await screen.findByText(t.idle.limit(45))).toBeInTheDocument();
  expect(screen.queryByText(t.passkeys.unsupported)).not.toBeInTheDocument();
});

test('names only the configured providers', async () => {
  renderPage();
  expect(await screen.findByText(t.providers.available('GitHub'))).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/Google|Microsoft/);
});

test('leaves the provider section out when none is configured', async () => {
  vi.mocked(getProviders).mockResolvedValue([]);
  renderPage();
  expect(await screen.findByText(t.idle.limit(45))).toBeInTheDocument();
  expect(section(t.providers.title)).not.toBeInTheDocument();
});

test('says no number when the limit cannot be read', async () => {
  vi.mocked(getSessionPolicy).mockRejectedValue(new Error('offline'));
  renderPage();
  await screen.findByText(t.providers.available('GitHub'));
  expect(section(t.idle.title)).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/\d+ λεπτά χωρίς/);
});

test('says when this browser cannot use passkeys', () => {
  vi.mocked(passkeysSupported).mockReturnValue(false);
  renderPage();
  expect(screen.getByText(t.passkeys.unsupported)).toBeInTheDocument();
});

test.each([
  ['one provider', ['GitHub'], 'GitHub'],
  ['three', ['Google', 'GitHub', 'Microsoft'], 'Google, GitHub ή Microsoft'],
])('joins %s the Greek way', async (_case, names, joined) => {
  vi.mocked(getProviders).mockResolvedValue(names.map((name) => ({ id: 'github', name })));
  renderPage();
  expect(await screen.findByText(t.providers.available(joined))).toBeInTheDocument();
});
