import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { getProviders } from '@/api/oauth';
import { el } from '@/i18n/el';
import { login } from '@/services/auth';
import { Login } from '@/pages/Login';
import { Register } from '@/pages/Register';

vi.unmock('react-router-dom');
vi.mock('@/api/oauth', () => ({ getProviders: vi.fn(), startUrl: (id: string) => `/api/oauth/${id}/start` }));
vi.mock('@/services/auth', () => ({ login: vi.fn(), register: vi.fn(), setAuthToken: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));

const both = [{ id: 'google' as const, name: 'Google' }, { id: 'github' as const, name: 'GitHub' }];
const renderAt = (page: React.ReactNode, url = '/login') => render(<MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>);

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.mocked(getProviders).mockResolvedValue(both);
});

test.each([['sign-in', <Login />], ['sign-up', <Register />]])('%s links to each configured provider', async (_name, page) => {
  renderAt(page);
  expect(await screen.findByRole('link', { name: 'Συνέχεια με Google' })).toHaveAttribute('href', '/api/oauth/google/start');
  expect(screen.getByRole('link', { name: 'Συνέχεια με GitHub' })).toHaveAttribute('href', '/api/oauth/github/start');
  expect(screen.queryByRole('link', { name: 'Συνέχεια με Microsoft' })).toBeNull();
});

test.each([
  ['an empty list', () => vi.mocked(getProviders).mockResolvedValue([])],
  ['a failed request', () => vi.mocked(getProviders).mockRejectedValue(new Error('down'))],
])('%s shows no buttons and no error', async (_name, arrange) => {
  arrange();
  renderAt(<Login />);
  await vi.waitFor(() => expect(getProviders).toHaveBeenCalled());
  expect(screen.queryByRole('link', { name: /Συνέχεια με/ })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('explains a cancelled provider sign-in', () => {
  renderAt(<Login />, '/login?oauth_error=OAUTH_CANCELLED&provider=github');
  expect(screen.getByRole('alert')).toHaveTextContent('Η σύνδεση με GitHub ακυρώθηκε.');
});

test('never echoes query values', () => {
  renderAt(<Login />, '/login?oauth_error=%3Cb%3Ehack&provider=evil.example');
  expect(screen.getByRole('alert').textContent).toBe(el.oauth.failed(el.oauth.generic));
});

test('a pending account sent back by a provider reads the approval message', () => {
  renderAt(<Login />, '/login?oauth_error=ACCOUNT_PENDING&provider=google');
  expect(screen.getByRole('alert')).toHaveTextContent(el.auth.notVerified);
});

test.each([
  ['with providers', both, 'Λάθος όνομα χρήστη ή κωδικός. Αν γράφτηκες με Google, GitHub ή Microsoft, χρησιμοποίησε το αντίστοιχο κουμπί.'],
  ['without providers', [], 'Λάθος όνομα χρήστη ή κωδικός.'],
])('wrong credentials %s', async (_name, list, text) => {
  vi.mocked(getProviders).mockResolvedValue(list);
  vi.mocked(login).mockRejectedValue({ status: 401, network: false });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  renderAt(<Login />);
  if (list.length) await screen.findByRole('link', { name: 'Συνέχεια με Google' });
  await userEvent.type(screen.getByLabelText(el.auth.username), 'maria');
  await userEvent.type(screen.getByLabelText(el.auth.password), 'wrong');
  await userEvent.click(screen.getByRole('button', { name: el.auth.loginSubmit }));
  expect((await screen.findByRole('alert')).textContent).toBe(text);
});
