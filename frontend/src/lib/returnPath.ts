/**
 * The page someone was on their way to when they were asked to sign in, such as the conversation an email links
 * to. It is kept per tab, so it survives the full page load after an expired session and the trip to a provider,
 * and it never comes from the sign-in URL, which anyone could write.
 */
const KEY = 'ergohub.return-to';

/** `username` is set when a session ended on the page: only that account is sent back to it. */
type Kept = { path: string; username: string | null };

const SIGNED_IN_PAGES = ['/client/', '/freelancer/', '/admin/', '/account/'];

function read(): Kept | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null;
  } catch {
    return null;
  }
}

export function rememberReturnPath(path: string, username: string | null = null): void {
  if (!SIGNED_IN_PAGES.some((prefix) => path.startsWith(prefix))) return;
  // The route guard redirects too once a session ends; it does not know whose it was and must not forget that.
  if (read()?.path === path) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ path, username }));
  } catch {
    // storage blocked: signing in leads to the role's home, as before
  }
}

export function forgetReturnPath(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing was kept there either
  }
}

/** The page to open after signing in, once; null when there is none or this account may not have it. */
export function takeReturnPath(role: string, username: string | null): string | null {
  const kept = read();
  forgetReturnPath();
  if (!kept || (kept.username && kept.username !== username)) return null;
  const own = kept.path.startsWith(`/${role.toLowerCase()}/`) || kept.path.startsWith('/account/');
  return own ? kept.path : null;
}
