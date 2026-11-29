// Kept apart from the axios client so that signing out pulls in nothing else.

/**
 * Ends the session on the server. Bypasses the interceptor, so a refused token cannot start a second sign-out,
 * and uses keepalive so the request survives the page navigating away. Never throws: signing out locally must
 * not depend on the server answering.
 */
export async function endServerSession(): Promise<void> {
  const token = localStorage.getItem('token');
  if (!token) return;
  try {
    await fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/logout`, {
      method: 'POST',
      keepalive: true,
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // offline or the server is down: the session ends there on its own through the idle limit
  }
}

/** Discards an unfinished provider sign-up, whose cookie the page cannot read or delete itself. Never throws. */
export async function dropSignUpTicket(): Promise<void> {
  try {
    await fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/oauth/session`, { method: 'DELETE', keepalive: true });
  } catch {
    // offline: the ticket expires on its own within minutes
  }
}
