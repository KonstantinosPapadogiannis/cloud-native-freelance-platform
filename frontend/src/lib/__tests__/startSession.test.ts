import { jwtDecode } from 'jwt-decode';
import { getPendingLogin, setPendingLogin } from '../pendingLogin';
import { startSession } from '../startSession';

vi.mock('@/services/auth', () => ({ setAuthToken: vi.fn() }));
vi.mock('jwt-decode', () => ({ jwtDecode: vi.fn() }));

test('a provider or passkey sign-in forgets the credentials kept by an earlier registration', () => {
  setPendingLogin('antonis', 'secret1');
  vi.mocked(jwtDecode).mockReturnValue({ sub: 'maria', role: 'CLIENT', isVerified: true });
  startSession('t', vi.fn());
  expect(getPendingLogin()).toBeNull();
});
