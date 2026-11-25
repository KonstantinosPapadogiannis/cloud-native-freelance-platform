import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { login } from '../../services/auth';
import el from '../../i18n/el';
import { Login } from '../Login';

vi.unmock('react-router-dom');
vi.mock('../../services/auth', () => ({ login: vi.fn(), setAuthToken: vi.fn() }));
vi.mock('jwt-decode', () => ({ jwtDecode: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));

function renderLogin() {
    return render(
        <MemoryRouter initialEntries={['/login']}>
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
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

test('renders the form and a link to register', () => {
    renderLogin();
    expect(screen.getByRole('heading', { name: el.auth.loginTitle })).toBeInTheDocument();
    expect(screen.getByLabelText(el.auth.password)).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: el.auth.registerHere })).toHaveAttribute('href', '/register');
});

test('a verified client lands on the client dashboard', async () => {
    login.mockResolvedValue({ data: { token: 't' } });
    jwtDecode.mockReturnValue({ role: 'CLIENT', isVerified: true });
    renderLogin();
    await submit();
    expect(await screen.findByText('client home')).toBeInTheDocument();
});

test('an unverified account stays on the page with a message', async () => {
    login.mockResolvedValue({ data: { token: 't' } });
    jwtDecode.mockReturnValue({ role: 'CLIENT', isVerified: false });
    renderLogin();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.auth.notVerified);
});

test('wrong credentials show an error', async () => {
    login.mockRejectedValue(new Error('401'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderLogin();
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.auth.invalidCredentials);
});
