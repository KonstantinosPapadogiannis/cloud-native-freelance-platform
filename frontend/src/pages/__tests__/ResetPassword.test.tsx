import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { ApiError } from '@/api/ApiError';
import { resetPassword } from '@/api/password';
import el from '@/i18n/el';
import { ResetPassword } from '../ResetPassword';

vi.unmock('react-router-dom');
vi.mock('@/api/password', () => ({ requestPasswordReset: vi.fn(), resetPassword: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

function renderPage(search = '?token=abc123') {
  window.history.replaceState(null, '', `/reset-password${search}`);
  return render(
    <MemoryRouter initialEntries={[`/reset-password${search}`]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/login" element={<p>login page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fill(password: string, confirm = password) {
  await userEvent.type(screen.getByLabelText(el.auth.newPassword), password);
  await userEvent.type(screen.getByLabelText(el.auth.confirmPassword), confirm);
  await userEvent.click(screen.getByRole('button', { name: el.auth.resetSubmit }));
}

test('without a token it shows an invalid-link message and no fields', () => {
  renderPage('');
  expect(screen.getByText(el.errors.byCode.RESET_TOKEN_INVALID)).toBeInTheDocument();
  expect(screen.queryByLabelText(el.auth.newPassword)).not.toBeInTheDocument();
});

test('mismatched passwords do not reach the backend', async () => {
  renderPage();
  await fill('longenough1', 'different1');
  expect(resetPassword).not.toHaveBeenCalled();
  expect(screen.getByText(el.auth.passwordMismatch)).toBeInTheDocument();
});

test('a short password is refused before the request', async () => {
  renderPage();
  await fill('short');
  expect(resetPassword).not.toHaveBeenCalled();
  expect(screen.getByText(el.auth.passwordShort)).toBeInTheDocument();
});

test('tokenIsRemovedFromTheUrlAfterLoad', async () => {
  vi.mocked(resetPassword).mockResolvedValue(undefined);
  renderPage('?token=abc123');
  await waitFor(() => expect(window.location.search).not.toContain('abc123'));
  await fill('longenough1');
  expect(resetPassword).toHaveBeenCalledWith('abc123', 'longenough1');
});

test('an invalid token shows the Greek message', async () => {
  vi.mocked(resetPassword).mockRejectedValue(new ApiError('x', 400, 'RESET_TOKEN_INVALID', null));
  renderPage();
  await fill('longenough1');
  expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byCode.RESET_TOKEN_INVALID);
});

test('success goes to the login page', async () => {
  vi.mocked(resetPassword).mockResolvedValue(undefined);
  renderPage();
  await fill('longenough1');
  expect(await screen.findByText('login page')).toBeInTheDocument();
});
