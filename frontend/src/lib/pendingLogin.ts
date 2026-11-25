/**
 * Credentials of an account that was just registered and is awaiting approval.
 * Stored in sessionStorage (tab-scoped, gone when the tab closes) so a reload of the
 * pending page keeps working. The pending page uses them to sign in automatically
 * the moment an admin approves the account, then clears them.
 */
const KEY = 'ergohub.pendingLogin';
type Creds = { username: string; password: string };

export const setPendingLogin = (username: string, password: string): void => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ username, password }));
  } catch {
    /* storage unavailable: the page just stays static */
  }
};

export const getPendingLogin = (): Creds | null => {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Creds) : null;
  } catch {
    return null;
  }
};

export const clearPendingLogin = (): void => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};
