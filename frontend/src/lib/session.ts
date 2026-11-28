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

/** Ends the session on the server first, so the token stops working everywhere, then signs out here. */
export async function logout(): Promise<void> {
  await endServerSession();
  localStorage.removeItem('token');
  window.location.assign('/login');
}
