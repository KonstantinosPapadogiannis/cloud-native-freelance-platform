// Questions about the stored token from pages that are open to everyone. Plain fetch on purpose: the axios
// client answers a 401 by leaving for the login page, and these pages must stay where they are.
import { forgetUser } from '@/lib/forgetUser';
import { setAuthToken } from '@/services/auth';

function ask(path: string, token: string): Promise<Response> {
  return fetch(`${import.meta.env.VITE_API_URL ?? ''}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5000),
  });
}

/**
 * Signs out here if the server no longer accepts the stored token, as after a password reset. Asks first,
 * because the reset link may belong to another account than the signed-in one. Never throws.
 */
export async function forgetDeadSession(): Promise<void> {
  const token = localStorage.getItem('token');
  if (!token) return;
  try {
    const { status } = await ask('/api/session', token);
    if (status !== 401 || localStorage.getItem('token') !== token) return;
    forgetUser();
    setAuthToken(null);
  } catch {
    // no answer: the next authenticated request settles it
  }
}
