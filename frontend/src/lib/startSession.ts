import { jwtDecode } from 'jwt-decode';
import { dropSignUpTicket } from '@/api/sessionEnd';
import { setAuthToken } from '@/services/auth';
import { clearPendingLogin } from '@/lib/pendingLogin';

const HOME: Record<string, string> = {
  ADMIN: '/admin/dashboard',
  CLIENT: '/client/dashboard',
  FREELANCER: '/freelancer/dashboard',
};

type Claims = { sub?: string; role?: string; isVerified?: boolean };

/** Stores a token that arrived without a typed username. Returns the role home, or null for an unknown role. */
export function startSession(token: string, dispatch: (action: { type: string; payload: object }) => void): string | null {
  const { sub: username = '', role = '', isVerified } = jwtDecode<Claims>(token) ?? {};
  setAuthToken(token);
  clearPendingLogin();
  void dropSignUpTicket();
  localStorage.setItem('token', token);
  localStorage.setItem('username', username);
  dispatch({ type: 'LOGIN_SUCCESS', payload: { username, role, isVerified } });
  return HOME[role] ?? null;
}
