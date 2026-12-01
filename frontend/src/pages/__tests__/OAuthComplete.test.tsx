import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { exchangeSession, registerWithProvider } from '@/api/oauth';
import { ApiError } from '@/api/ApiError';
import { el } from '@/i18n/el';
import OAuthComplete from '../OAuthComplete';

vi.unmock('react-router-dom');
vi.mock('@/api/oauth', () => ({ exchangeSession: vi.fn(), registerWithProvider: vi.fn() }));
vi.mock('@/services/auth', () => ({ setAuthToken: vi.fn() }));
vi.mock('jwt-decode', () => ({ jwtDecode: vi.fn() }));
const dispatch = vi.fn();
vi.mock('react-redux', () => ({ useDispatch: () => dispatch }));

function Pending() {
  return <p>pending for {(useLocation().state as { username: string }).username}</p>;
}

const renderPage = () =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={['/oauth/complete']}>
        <Routes>
          <Route path="/oauth/complete" element={<OAuthComplete />} />
          <Route path="/freelancer/dashboard" element={<p>freelancer home</p>} />
          <Route path="/pending" element={<Pending />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  );

const signUp = (email: string | null, emailLocked: boolean) =>
  vi.mocked(exchangeSession).mockResolvedValue({ status: 'REGISTRATION_REQUIRED', provider: 'google', email, emailLocked });

async function chooseFreelancer() {
  await userEvent.click(screen.getByRole('combobox', { name: el.auth.role }));
  await userEvent.click(await screen.findByRole('option', { name: el.auth.roleFreelancer }));
}

async function fillAndSubmit(username = 'maria') {
  await userEvent.type(await screen.findByLabelText(el.auth.username), username);
  await chooseFreelancer();
  await userEvent.click(screen.getByRole('button', { name: el.auth.registerSubmit }));
}

beforeEach(() => {
  // jsdom has neither, and the account type dropdown calls both.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

test('signs in with a single exchange and lands on the role home', async () => {
  vi.mocked(exchangeSession).mockResolvedValue({ status: 'SIGNED_IN', token: 'tok', role: 'FREELANCER', isVerified: true });
  vi.mocked(jwtDecode).mockReturnValue({ sub: 'maria', role: 'FREELANCER', isVerified: true });
  renderPage();
  expect(await screen.findByText('freelancer home')).toBeInTheDocument();
  expect(exchangeSession).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('token')).toBe('tok');
  expect(localStorage.getItem('username')).toBe('maria');
  expect(dispatch).toHaveBeenCalledWith({
    type: 'LOGIN_SUCCESS',
    payload: { username: 'maria', role: 'FREELANCER', isVerified: true },
  });
});

test('a verified email is locked and the form is sent once', async () => {
  signUp('maria@example.com', true);
  // The request stays open during the double click, as it would over a network.
  let finish = () => {};
  vi.mocked(registerWithProvider).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
  renderPage();
  expect(await screen.findByLabelText(el.auth.email)).toHaveAttribute('readonly');
  await userEvent.type(screen.getByLabelText(el.auth.username), 'maria');
  await chooseFreelancer();
  await userEvent.dblClick(screen.getByRole('button', { name: el.auth.registerSubmit }));
  finish();
  expect(await screen.findByText('pending for maria')).toBeInTheDocument();
  expect(registerWithProvider).toHaveBeenCalledTimes(1);
  expect(registerWithProvider).toHaveBeenCalledWith({ username: 'maria', role: 'FREELANCER', email: 'maria@example.com' });
});

test.each([
  ['a suggested', 'maria@example.com', 'maria@example.com'],
  ['no', null, ''],
])('%s email stays editable', async (_name, email, value) => {
  signUp(email, false);
  renderPage();
  const field = await screen.findByLabelText(el.auth.email);
  expect(field).toHaveValue(value);
  expect(field).not.toHaveAttribute('readonly');
});

test('an incomplete form explains each field and sends nothing', async () => {
  signUp(null, false);
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: el.auth.registerSubmit }));
  expect(screen.getByLabelText(el.auth.username)).toHaveAccessibleDescription(el.auth.usernameRequired);
  expect(screen.getByLabelText(el.auth.email)).toHaveAccessibleDescription(el.auth.emailRequired);
  expect(registerWithProvider).not.toHaveBeenCalled();
});

test.each([
  ['USERNAME_TAKEN', false, el.errors.byCode.USERNAME_TAKEN],
  ['EMAIL_TAKEN', false, el.errors.byCode.EMAIL_TAKEN],
  ['EMAIL_TAKEN', true, el.oauth.emailInUse('Google')],
])('%s keeps the form (locked email: %s)', async (code, locked, message) => {
  signUp('maria@example.com', locked);
  vi.mocked(registerWithProvider).mockRejectedValue(new ApiError(el.errors.byCode[code as 'EMAIL_TAKEN'], 409, code, null));
  renderPage();
  await fillAndSubmit();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText(el.auth.username)).toHaveValue('maria');
});

test.each(['OAUTH_FLOW_EXPIRED', 'OAUTH_IDENTITY_IN_USE'])('%s on submit ends the form', async (code) => {
  signUp('maria@example.com', true);
  vi.mocked(registerWithProvider).mockRejectedValue(new ApiError('x', 400, code, null));
  renderPage();
  await fillAndSubmit();
  expect(await screen.findByRole('link', { name: el.pending.login })).toHaveAttribute('href', '/login');
  expect(screen.queryByLabelText(el.auth.username)).toBeNull();
});

test.each([
  ['OAUTH_FLOW_EXPIRED', el.oauth.flowExpired],
  ['ACCOUNT_PENDING', el.auth.notVerified],
  ['OAUTH_NOT_ALLOWED', el.oauth.notAllowed],
])('%s on exchange shows its message and a way back', async (code, message) => {
  vi.mocked(exchangeSession).mockRejectedValue(new ApiError('x', 403, code, null));
  renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByRole('link', { name: el.pending.login })).toHaveAttribute('href', '/login');
});

test('a network failure shows the connection message', async () => {
  vi.mocked(exchangeSession).mockRejectedValue(new ApiError(el.errors.network, null, null, null));
  renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.network);
});
