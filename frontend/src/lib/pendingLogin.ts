/**
 * The account that was just registered and is awaiting approval, with the one-use ticket the server gave
 * for it. Never the password. Stored in sessionStorage (tab-scoped, gone when the tab closes) so a reload of
 * the pending page keeps working. The pending page trades the ticket for a session the moment an admin
 * approves the account, then clears it.
 */
const KEY = 'ergohub.pendingLogin';
type Pending = { username: string; ticket: string };

export const setPendingLogin = (username: string, ticket: string): void => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ username, ticket }));
  } catch {
    /* storage unavailable: the page just stays static */
  }
};

export const getPendingLogin = (): Pending | null => {
  try {
    const raw = sessionStorage.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as Partial<Pending>) : null;
    if (stored && typeof stored.ticket === 'string') return stored as Pending;
    // Anything else, such as a password kept by an older version, is dropped.
    if (raw) clearPendingLogin();
    return null;
  } catch {
    return null;
  }
};

/**
 * The stored ticket, only if it is for the account the pending page greets.
 * A provider sign-up gets no ticket, so whatever is left over belongs to someone else
 * and is dropped: using it would sign this person in to that account.
 */
export const pendingLoginFor = (username: string | undefined): Pending | null => {
  const stored = getPendingLogin();
  if (!stored || stored.username === username) return stored;
  clearPendingLogin();
  return null;
};

export const clearPendingLogin = (): void => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};
