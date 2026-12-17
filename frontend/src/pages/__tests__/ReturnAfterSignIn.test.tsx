import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { expireSession } from '../../api/client';
import { PrivateRoute } from '../../components/PrivateRoute';
import el from '../../i18n/el';
import { logout } from '../../lib/session';
import { startSession } from '../../lib/startSession';
import { login } from '../../services/auth';
import { Login } from '../Login';

vi.unmock('react-router-dom');
vi.unmock('jwt-decode');
vi.mock('../../api/sessionEnd', () => ({ dropSignUpTicket: vi.fn(), endServerSession: vi.fn() }));
vi.mock('../../services/auth', () => ({ login: vi.fn(), setAuthToken: vi.fn() }));

const token = (sub: string, role: string) => `x.${btoa(JSON.stringify({ sub, role, isVerified: true }))}.x`;

function Page() {
  const { pathname, search } = useLocation();
  return <p>at {pathname + search}</p>;
}

function renderApp(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        {['CLIENT', 'FREELANCER', 'ADMIN'].map((role) => (
          <Route
            key={role}
            path={`/${role.toLowerCase()}/*`}
            element={
              <PrivateRoute role={role}>
                <Page />
              </PrivateRoute>
            }
          />
        ))}
      </Routes>
    </MemoryRouter>,
  );
}

async function signIn(username: string, role: string) {
  vi.mocked(login).mockResolvedValue({ data: { token: token(username, role) } } as Awaited<ReturnType<typeof login>>);
  await userEvent.type(screen.getByLabelText(el.auth.username), username);
  await userEvent.type(screen.getByLabelText(el.auth.password), 'secret1');
  await userEvent.click(screen.getByRole('button', { name: el.auth.loginSubmit }));
}

/** A full page load on `path`, as the browser reports it to code outside the router. */
function browserAt(path: string) {
  const url = new URL(path, 'http://localhost');
  vi.stubGlobal('location', { pathname: url.pathname, search: url.search, hash: url.hash, assign: vi.fn() });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a signed-out visitor gets the page they asked for after signing in', async () => {
  renderApp('/client/messages?project=3');
  await signIn('maria', 'CLIENT');
  expect(await screen.findByText('at /client/messages?project=3')).toBeInTheDocument();
});

test('a session that expired on a page brings the same account back to it', async () => {
  localStorage.setItem('token', token('nikos', 'FREELANCER'));
  browserAt('/freelancer/messages?project=3');
  expireSession();

  renderApp('/login?expired=1');
  await signIn('nikos', 'FREELANCER');
  expect(await screen.findByText('at /freelancer/messages?project=3')).toBeInTheDocument();
});

test('another account is not sent to the page of the expired session', async () => {
  localStorage.setItem('token', token('nikos', 'FREELANCER'));
  browserAt('/freelancer/messages?project=3');
  expireSession();

  renderApp('/login?expired=1');
  await signIn('eleni', 'FREELANCER');
  expect(await screen.findByText('at /freelancer/dashboard')).toBeInTheDocument();
});

test('a page of another role is not opened', async () => {
  renderApp('/admin/reports');
  await signIn('maria', 'CLIENT');
  expect(await screen.findByText('at /client/dashboard')).toBeInTheDocument();
});

test('a provider or passkey sign-in returns to the page too', () => {
  renderApp('/client/messages?project=3');
  expect(startSession(token('maria', 'CLIENT'))).toBe('/client/messages?project=3');
  expect(startSession(token('maria', 'CLIENT'))).toBe('/client/dashboard');
});

test('signing out forgets the page', async () => {
  renderApp('/client/messages?project=3');
  browserAt('/login');
  await logout();
  expect(startSession(token('maria', 'CLIENT'))).toBe('/client/dashboard');
});
