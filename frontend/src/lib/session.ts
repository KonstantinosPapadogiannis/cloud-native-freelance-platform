import { jwtDecode } from 'jwt-decode';
import type { Role } from '@/api/appTypes';
import { endServerSession } from '@/api/sessionEnd';
import { forgetUser } from '@/lib/forgetUser';
import { forgetReturnPath } from '@/lib/returnPath';

export interface Session {
  username: string;
  role: Role;
}

/** The user a token was issued to, or null when it cannot be read. */
export function subjectOf(token: string | null): string | null {
  try {
    return (token && jwtDecode(token).sub) || null;
  } catch {
    return null;
  }
}

/** Reads the signed-in user from the JWT. Returns null when there is no readable token. */
export function getSession(): Session | null {
  const token = localStorage.getItem('token');
  if (!token) return null;
  try {
    const { sub, role } = jwtDecode<{ sub?: string; role?: Role }>(token);
    return sub && role ? { username: sub, role } : null;
  } catch {
    return null;
  }
}

/**
 * Asks the server to end the session, so the token stops working everywhere, and signs out here. The token is
 * dropped before the answer arrives: the server refuses it as soon as the session ends, and a refusal of a
 * token we still hold counts as an expired session.
 */
export async function logout(): Promise<void> {
  const ended = endServerSession(); // reads the token before its first await
  forgetUser();
  await ended;
  forgetReturnPath(); // last: the route guard may have noted the page while the server was answering
  window.location.assign('/login');
}
