import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { dropSignUpTicket } from '../../api/sessionEnd';
import { register } from '../../services/auth';
import el from '../../i18n/el';
import { Register } from '../Register';

vi.unmock('react-router-dom');
vi.mock('../../api/sessionEnd', () => ({ dropSignUpTicket: vi.fn() }));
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
    const v = { username: 'nikos', email: 'nikos@example.com', password: 'secret12', confirm: 'secret12', ...over };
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

test('starts as a client and links to login', () => {
    renderPage();
    expect(screen.getByRole('combobox', { name: el.auth.role })).toHaveTextContent(el.auth.roleClient);
    expect(screen.getByRole('link', { name: el.auth.loginHere })).toHaveAttribute('href', '/login');
});

test('sends the account type picked from the list', async () => {
    // jsdom has neither, and the dropdown calls both.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
    vi.mocked(register).mockResolvedValue({});
    renderPage();
    await userEvent.click(screen.getByRole('combobox', { name: el.auth.role }));
    await userEvent.click(await screen.findByRole('option', { name: el.auth.roleFreelancer }));
    await fill();
    expect(await screen.findByText('done')).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ role: 'FREELANCER' }));
});

test('shows validation messages and does not call the API', async () => {
    renderPage();
    await fill({ email: '', confirm: 'other1' });
    expect(await screen.findByText(el.auth.emailRequired)).toBeInTheDocument();
    expect(screen.getByText(el.auth.passwordMismatch)).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
});

test('rejects a password shorter than the backend accepts', async () => {
    renderPage();
    await fill({ password: 'secret1', confirm: 'secret1' });
    expect(await screen.findByText(el.auth.passwordShort)).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
});

test('rejects a username the backend would refuse', async () => {
    renderPage();
    await fill({ username: 'ab/cd' });
    expect(await screen.findByText(el.auth.usernameChars)).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
});

test('accepts a Greek username with a space', async () => {
    vi.mocked(register).mockResolvedValue({});
    renderPage();
    await fill({ username: 'Μαρία Κ' });
    expect(await screen.findByText('done')).toBeInTheDocument();
});

test('a successful registration moves on', async () => {
    vi.mocked(register).mockResolvedValue({});
    renderPage();
    await fill();
    expect(await screen.findByText('done')).toBeInTheDocument();
    expect(dropSignUpTicket).toHaveBeenCalled();
});

test('the tab keeps the sign-up ticket, never the password', async () => {
    sessionStorage.clear();
    vi.mocked(register).mockResolvedValue({ pendingTicket: 'ticket-xyz' });
    renderPage();
    await fill({ password: 'secret-pass-9', confirm: 'secret-pass-9' });
    expect(await screen.findByText('done')).toBeInTheDocument();
    const kept = Object.keys(sessionStorage).map((k) => sessionStorage.getItem(k)).join(' ');
    expect(kept).toContain('ticket-xyz');
    expect(kept).not.toContain('secret-pass-9');
});

test('a failed registration shows an error', async () => {
    vi.mocked(register).mockRejectedValue(new Error('409'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage();
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.auth.registerFailed);
});

test('a taken email gets its own message', async () => {
    vi.mocked(register).mockRejectedValue({ code: 'EMAIL_TAKEN', status: 409 });
    renderPage();
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byCode.EMAIL_TAKEN);
});

test('links each error to its field and focuses the first one', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: el.auth.registerSubmit }));
    const username = screen.getByLabelText(el.auth.username);
    await waitFor(() => expect(username).toHaveFocus());
    expect(username).toHaveAccessibleDescription(el.auth.usernameRequired);
    expect(screen.getByLabelText(el.auth.email)).toHaveAccessibleDescription(el.auth.emailRequired);
});

test.each([
    [{ status: 500, network: false }, el.errors.byStatus[500]],
    [{ network: true }, el.errors.network],
])('does not blame the username when the service fails', async (failure, message) => {
    vi.mocked(register).mockRejectedValue(failure);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPage();
    await fill();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
});

test('sets the document title', () => {
    renderPage();
    expect(document.title).toBe(`${el.auth.registerHere} · ErgoHub`);
});

test('links to the sign-in help', () => {
    renderPage();
    expect(screen.getByRole('link', { name: el.help.signIn.link })).toHaveAttribute('href', '/help/sign-in');
});
