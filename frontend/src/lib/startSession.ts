import { jwtDecode } from 'jwt-decode';
import { dropSignUpTicket } from '@/api/sessionEnd';
import { setAuthToken } from '@/services/auth';
import { clearPendingLogin } from '@/lib/pendingLogin';
import { takeReturnPath } from '@/lib/returnPath';

const HOME: Record<string, string> = {
  ADMIN: '/admin/dashboard',
  CLIENT: '/client/dashboard',
  FREELANCER: '/freelancer/dashboard',
};

type Claims = { sub?: string; role?: string; isVerified?: boolean };

/**
 * Stores a token that arrived without a typed username. Returns the page to open: the one asked for before signing
 * in, else the role home, or null for an unknown role.
 */
export function startSession(token: string): string | null {
  const { sub: username = '', role = '' } = jwtDecode<Claims>(token) ?? {};
  setAuthToken(token);
  clearPendingLogin();
  void dropSignUpTicket();
  localStorage.setItem('token', token);
  localStorage.setItem('username', username);
  return HOME[role] ? (takeReturnPath(role, username) ?? HOME[role]) : null;
}
