import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '@/api/ApiError';
import { signIn, signInOptions } from '@/api/passkeys';
import { el } from '@/i18n/el';
import { startSession } from '@/lib/startSession';
import { getPasskey, passkeysSupported } from '@/lib/webauthn';
import { PasskeyButton } from '../PasskeyButton';

vi.unmock('react-router-dom');
vi.mock('@/api/passkeys', () => ({ signIn: vi.fn(), signInOptions: vi.fn() }));
vi.mock('@/lib/startSession', () => ({ startSession: vi.fn() }));
vi.mock('@/lib/webauthn', async (original) => ({
  ...(await original<typeof import('@/lib/webauthn')>()),
  passkeysSupported: vi.fn(),
  getPasskey: vi.fn(),
}));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));

const renderButton = (divider = false) =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<PasskeyButton divider={divider} />} />
        <Route path="/client/dashboard" element={<p>client home</p>} />
      </Routes>
    </MemoryRouter>,
  );

const button = () => screen.getByRole('button', { name: el.passkeys.signIn });
const credential = { id: 'AQID' } as Awaited<ReturnType<typeof getPasskey>>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(passkeysSupported).mockReturnValue(true);
  vi.mocked(signInOptions).mockResolvedValue({ ticket: 'ticket', publicKey: { challenge: 'AQID' } });
  vi.mocked(getPasskey).mockResolvedValue(credential);
  vi.mocked(signIn).mockResolvedValue({ token: 'token', role: 'CLIENT', isVerified: true });
  vi.mocked(startSession).mockReturnValue('/client/dashboard');
});

test('renders nothing in a browser without passkeys', () => {
  vi.mocked(passkeysSupported).mockReturnValue(false);
  const { container } = renderButton(true);
  expect(container).toBeEmptyDOMElement();
});

test.each([
  [true, 1],
  [false, 0],
])('divider %s', (divider, count) => {
  renderButton(divider);
  expect(screen.queryAllByText(el.oauth.or)).toHaveLength(count);
});

test('signs in and goes to the role home', async () => {
  renderButton();
  await userEvent.click(button());
  expect(await screen.findByText('client home')).toBeInTheDocument();
  expect(signIn).toHaveBeenCalledWith('ticket', credential);
  expect(startSession).toHaveBeenCalledWith('token', expect.any(Function));
});

test('a cancelled prompt says so and lets the user try again', async () => {
  vi.mocked(getPasskey).mockRejectedValue(new DOMException('', 'NotAllowedError'));
  renderButton();
  await userEvent.click(button());
  expect(await screen.findByRole('alert')).toHaveTextContent('Η σύνδεση με passkey ακυρώθηκε.');
  expect(button()).toBeEnabled();
  expect(signIn).not.toHaveBeenCalled();
});

test('an unknown passkey says so', async () => {
  vi.mocked(signIn).mockRejectedValue(new ApiError('', 401, 'PASSKEY_UNKNOWN', null));
  renderButton();
  await userEvent.click(button());
  expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.byCode.PASSKEY_UNKNOWN);
});

test('a second click while waiting starts nothing', async () => {
  vi.mocked(getPasskey).mockReturnValue(new Promise(() => {}));
  renderButton();
  await userEvent.dblClick(button());
  expect(signInOptions).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button')).toBeDisabled();
});
