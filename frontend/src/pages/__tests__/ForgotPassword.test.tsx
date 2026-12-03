import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { ApiError } from '@/api/ApiError';
import { requestPasswordReset } from '@/api/password';
import { ownEmail } from '@/api/signedIn';
import el from '@/i18n/el';
import { ForgotPassword } from '../ForgotPassword';

vi.unmock('react-router-dom');
vi.mock('@/api/password', () => ({ requestPasswordReset: vi.fn(), resetPassword: vi.fn() }));
vi.mock('@/api/signedIn', () => ({ ownEmail: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ownEmail).mockResolvedValue(null);
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

function renderPage() {
  return render(
    <MemoryRouter>
      <ForgotPassword />
    </MemoryRouter>,
  );
}

async function submit(email: string) {
  await userEvent.type(screen.getByLabelText(el.auth.email), email);
  await userEvent.click(screen.getByRole('button', { name: el.auth.forgotSubmit }));
}

test('shows the same neutral answer for any address and replaces the form', async () => {
  vi.mocked(requestPasswordReset).mockResolvedValue(undefined);
  renderPage();
  await submit('nobody@example.com');
  expect(requestPasswordReset).toHaveBeenCalledWith('nobody@example.com');
  expect(await screen.findByRole('status')).toHaveTextContent(el.auth.forgotSent('nobody@example.com'));
  expect(screen.getByText(el.auth.forgotSentHint)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: el.auth.forgotSubmit })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: el.auth.backToLogin })).toHaveAttribute('href', '/login');
});

test('brings the form back to correct the address', async () => {
  vi.mocked(requestPasswordReset).mockResolvedValue(undefined);
  renderPage();
  await submit('anna@example.com');
  await userEvent.click(await screen.findByRole('button', { name: el.auth.forgotAgain }));
  expect(screen.getByLabelText(el.auth.email)).toHaveValue('anna@example.com');
  expect(screen.getByLabelText(el.auth.email)).toHaveFocus();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('blocks an empty or malformed address before calling the backend', async () => {
  renderPage();
  await submit('not-an-email');
  expect(requestPasswordReset).not.toHaveBeenCalled();
  expect(screen.getByText(el.auth.emailInvalid)).toBeInTheDocument();
});

test('a 429 shows the limit message', async () => {
  vi.mocked(requestPasswordReset).mockRejectedValue(
    new ApiError(el.errors.byStatus[429], 429, 'TOO_MANY_REQUESTS', null),
  );
  renderPage();
  await submit('anna@example.com');
  expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byCode.TOO_MANY_REQUESTS);
});

test("starts with the signed-in user's email", async () => {
  vi.mocked(ownEmail).mockResolvedValue('anna@example.com');
  renderPage();
  await waitFor(() => expect(screen.getByLabelText(el.auth.email)).toHaveValue('anna@example.com'));
});
