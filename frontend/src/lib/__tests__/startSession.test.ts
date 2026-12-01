import { jwtDecode } from 'jwt-decode';
import { dropSignUpTicket } from '@/api/sessionEnd';
import { getPendingLogin, setPendingLogin } from '../pendingLogin';
import { startSession } from '../startSession';

vi.mock('@/services/auth', () => ({ setAuthToken: vi.fn() }));
vi.mock('jwt-decode', () => ({ jwtDecode: vi.fn() }));
vi.mock('@/api/sessionEnd', () => ({ dropSignUpTicket: vi.fn() }));

test('a provider or passkey sign-in forgets the credentials kept by an earlier registration', () => {
  setPendingLogin('antonis', 'ticket-1');
  vi.mocked(jwtDecode).mockReturnValue({ sub: 'maria', role: 'CLIENT', isVerified: true });
  startSession('t', vi.fn());
  expect(getPendingLogin()).toBeNull();
  expect(dropSignUpTicket).toHaveBeenCalled();
});
