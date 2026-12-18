import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { dropSignUpTicket } from '../../api/sessionEnd';
import { login } from '../../services/auth';
import el from '../../i18n/el';
import { getPendingLogin, setPendingLogin } from '../../lib/pendingLogin';
import { Login } from '../Login';

vi.unmock('react-router-dom');
vi.mock('../../api/sessionEnd', () => ({ dropSignUpTicket: vi.fn() }));
vi.mock('../../services/auth', () => ({ login: vi.fn(), setAuthToken: vi.fn() }));
vi.mock('jwt-decode', () => ({ jwtDecode: vi.fn() }));

function renderLogin(url = '/login') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/client/dashboard" element={<p>client home</p>} />
        <Route path="/register" element={<p>register page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function submit() {
  await userEvent.type(screen.getByLabelText(el.auth.username), 'maria');
  await userEvent.type(screen.getByLabelText(el.auth.password), 'secret1');
  await userEvent.click(screen.getByRole('button', { name: el.auth.loginSubmit }));
}

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

test('renders the form and a link to register', () => {
  renderLogin();
  expect(screen.getByRole('heading', { name: el.auth.loginTitle })).toBeInTheDocument();
  expect(screen.getByLabelText(el.auth.password)).toHaveAttribute('type', 'password');
  expect(screen.getByRole('link', { name: el.auth.registerHere })).toHaveAttribute('href', '/register');
});

test('a verified client lands on the client dashboard', async () => {
  vi.mocked(login).mockResolvedValue({ data: { token: 't' } } as Awaited<ReturnType<typeof login>>);
  vi.mocked(jwtDecode).mockReturnValue({ role: 'CLIENT', isVerified: true });
  renderLogin();
  await submit();
  expect(await screen.findByText('client home')).toBeInTheDocument();
});

test('signing in forgets the credentials kept by an earlier registration', async () => {
  setPendingLogin('antonis', 'ticket-1');
  vi.mocked(login).mockResolvedValue({ data: { token: 't' } } as Awaited<ReturnType<typeof login>>);
  vi.mocked(jwtDecode).mockReturnValue({ role: 'CLIENT', isVerified: true });
  renderLogin();
  await submit();
  await screen.findByText('client home');
  expect(getPendingLogin()).toBeNull();
  expect(dropSignUpTicket).toHaveBeenCalled();
});

test('an unverified account stays on the page with a message', async () => {
  vi.mocked(login).mockResolvedValue({ data: { token: 't' } } as Awaited<ReturnType<typeof login>>);
  vi.mocked(jwtDecode).mockReturnValue({ role: 'CLIENT', isVerified: false });
  renderLogin();
  await submit();
  expect(await screen.findByRole('alert')).toHaveTextContent(el.auth.notVerified);
});

test.each([
  ['wrong credentials', { status: 401, code: 'UNAUTHENTICATED', network: false }, el.auth.invalidCredentials],
  ['an account awaiting approval', { status: 403, code: 'ACCOUNT_PENDING', network: false }, el.auth.notVerified],
  ['too many attempts', { status: 429, network: false }, el.errors.byStatus[429]],
  ['a server failure', { status: 500, network: false }, el.errors.byStatus[500]],
  ['no connection', { network: true }, el.errors.network],
  ['an unexpected failure', new Error('boom'), el.errors.unknown],
])('%s gets its own message', async (_name, failure, message) => {
  vi.mocked(login).mockRejectedValue(failure);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  renderLogin();
  await submit();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
});

test.each([
  [1, '1 δευτερόλεπτο'],
  [30, '30 δευτερόλεπτα'],
  [60, '1 λεπτό'],
  [240, '4 λεπτά'],
  [900, '15 λεπτά'],
])('tells an account in a wait to come back in %i seconds, with the ways in that stay open', async (seconds, shown) => {
  vi.mocked(login).mockRejectedValue({
    status: 429,
    code: 'TOO_MANY_REQUESTS',
    retryAfterSeconds: seconds,
    network: false,
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  renderLogin();
  await submit();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(`σε ${shown}`);
  expect(alert).toHaveTextContent('passkey');
  expect(alert).toHaveTextContent(el.auth.forgotLink);
});

test('says the account awaits approval when sent here for that reason', () => {
  renderLogin('/login?pending=1');
  expect(screen.getByRole('alert').textContent).toContain(el.auth.notVerified);
});

test('says the session expired when sent here for that reason', () => {
  renderLogin('/login?expired=1');
  expect(screen.getByRole('alert')).toHaveTextContent(el.errors.sessionExpired);
});

test.each([
  ['30', 'Αποσυνδέθηκες επειδή δεν υπήρχε δραστηριότητα για 30 λεπτά.'],
  ['1', 'Αποσυνδέθηκες επειδή δεν υπήρχε δραστηριότητα για 1 λεπτό.'],
])('explains an idle sign-out after %s minutes', (minutes, text) => {
  renderLogin(`/login?idle=${minutes}`);
  expect(screen.getByRole('alert')).toHaveTextContent(text);
});

test.each(['abc', '99999', '0'])('ignores a malformed idle value: %s', (value) => {
  renderLogin(`/login?idle=${value}`);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('an empty submit explains each field and focuses the first one', async () => {
  renderLogin();
  await userEvent.click(screen.getByRole('button', { name: el.auth.loginSubmit }));
  const username = screen.getByLabelText(el.auth.username);
  expect(username).toHaveFocus();
  expect(username).toHaveAttribute('aria-invalid', 'true');
  expect(username).toHaveAccessibleDescription(el.auth.usernameRequired);
  expect(screen.getByLabelText(el.auth.password)).toHaveAccessibleDescription(el.auth.passwordRequired);
  expect(login).not.toHaveBeenCalled();
});

test('sets the document title', () => {
  renderLogin();
  expect(document.title).toBe(`${el.auth.loginSubmit} · ErgoHub`);
});

test('links to the sign-in help', () => {
  renderLogin();
  expect(screen.getByRole('link', { name: el.help.signIn.link })).toHaveAttribute('href', '/help/sign-in');
});

test('the password is hidden until the keyboard or a tap asks for it', async () => {
  renderLogin();
  const field = screen.getByLabelText(el.auth.password);
  const eye = screen.getByRole('button', { name: el.auth.showPassword });
  expect(field).toHaveAttribute('type', 'password');
  expect(eye).toHaveAttribute('aria-pressed', 'false');
  eye.focus();
  await userEvent.keyboard('{Enter}');
  expect(field).toHaveAttribute('type', 'text');
  expect(eye).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(eye);
  expect(field).toHaveAttribute('type', 'password');
});
