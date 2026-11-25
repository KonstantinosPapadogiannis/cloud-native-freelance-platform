import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { register } from '../../services/auth';
import el from '../../i18n/el';
import { Register } from '../Register';

vi.unmock('react-router-dom');
vi.mock('../../services/auth', () => ({ register: vi.fn() }));

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/register']}>
            <Routes>
                <Route path="/register" element={<Register />} />
                <Route path="/pending" element={<p>done</p>} />
            </Routes>
        </MemoryRouter>,
    );
}

async function fill(over = {}) {
    const v = { username: 'nikos', email: 'nikos@example.com', password: 'secret1', confirm: 'secret1', ...over };
    await userEvent.type(screen.getByLabelText(el.auth.username), v.username);
    if (v.email) await userEvent.type(screen.getByLabelText(el.auth.email), v.email);
    await userEvent.type(screen.getByLabelText(el.auth.password, { exact: true }), v.password);
    await userEvent.type(screen.getByLabelText(el.auth.confirmPassword), v.confirm);
    await userEvent.click(screen.getByRole('button', { name: el.auth.registerSubmit }));
}

beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

test('renders both roles and a link to login', () => {
    renderPage();
    expect(screen.getByRole('option', { name: el.auth.roleClient })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: el.auth.roleFreelancer })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: el.auth.loginHere })).toHaveAttribute('href', '/login');
});

test('shows validation messages and does not call the API', async () => {
    renderPage();
    await fill({ email: '', confirm: 'other1' });
    expect(await screen.findByText(el.auth.emailRequired)).toBeInTheDocument();
    expect(screen.getByText(el.auth.passwordMismatch)).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
});

test('a successful registration moves on', async () => {
    register.mockResolvedValue({});
    renderPage();
    await fill();
    expect(await screen.findByText('done')).toBeInTheDocument();
});

test('a failed registration shows an error', async () => {
    register.mockRejectedValue(new Error('409'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage();
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.auth.registerFailed);
});

test('a taken email gets its own message', async () => {
    register.mockRejectedValue({ code: 'EMAIL_TAKEN', status: 409 });
    renderPage();
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byCode.EMAIL_TAKEN);
});
