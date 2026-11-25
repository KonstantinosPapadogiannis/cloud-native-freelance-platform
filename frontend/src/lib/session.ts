import { jwtDecode } from 'jwt-decode';
import type { Role } from '@/api/appTypes';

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

export function logout(): void {
  localStorage.removeItem('token');
  window.location.assign('/login');
}
