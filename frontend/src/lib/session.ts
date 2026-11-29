import { jwtDecode } from 'jwt-decode';
import type { Role } from '@/api/appTypes';
import { endServerSession } from '@/api/sessionEnd';

export interface Session {
  username: string;
  role: Role;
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
  localStorage.removeItem('token');
  await ended;
  window.location.assign('/login');
}
