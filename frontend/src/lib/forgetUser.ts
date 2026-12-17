import { dropSignUpTicket } from '@/api/sessionEnd';
import { clearPendingLogin } from '@/lib/pendingLogin';

/** Shared by every tab of the browser, so activity in one keeps the others signed in. */
export const DEADLINE_KEY = 'ergohub.session.deadline';
export const REPORTED_KEY = 'ergohub.session.reported';

/** Sent on `window` once the user is forgotten: `storage` events only reach the other tabs. */
export const SIGNED_OUT = 'ergohub.signed-out';

const USER_KEYS = ['token', 'username', DEADLINE_KEY, REPORTED_KEY];

/**
 * Removes everything the browser keeps about the person who is leaving, so the next one in this tab starts
 * clean. The theme and the dismissed assistant hint stay: they belong to the device.
 */
export function forgetUser(): void {
  try {
    USER_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // storage blocked: nothing was kept there either
  }
  clearPendingLogin();
  void dropSignUpTicket();
  window.dispatchEvent(new Event(SIGNED_OUT));
}
