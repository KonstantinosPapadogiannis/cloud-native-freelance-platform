/**
 * Credentials of an account that was just registered and is awaiting approval.
 * Kept only in memory (never in storage or router state), so a reload clears them.
 * The pending page uses them to sign in automatically the moment an admin approves the account.
 */
let pending: { username: string; password: string } | null = null;

export const setPendingLogin = (username: string, password: string): void => {
  pending = { username, password };
};
export const getPendingLogin = () => pending;
export const clearPendingLogin = (): void => {
  pending = null;
};
