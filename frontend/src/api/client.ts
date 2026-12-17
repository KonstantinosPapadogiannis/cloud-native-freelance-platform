import axios, { AxiosError } from 'axios';
import { el } from '../i18n/el';
import { errorMessage } from '../i18n/errors';
import { forgetUser } from '../lib/forgetUser';
import { rememberReturnPath } from '../lib/returnPath';
import { subjectOf } from '../lib/session';
import { ApiError } from './ApiError';

export { ApiError };

/** Why the token stopped working: it expired, the account lost its approval, or the session went idle. */
export type SessionEnd = 'expired' | 'pending' | 'idle';

let idleTimeoutSeconds = 30 * 60;

/** The idle limit the server reported, so the sign-in page can say how long the inactivity was. */
export function setIdleTimeout(seconds: number): void {
  if (Number.isFinite(seconds) && seconds > 0) idleTimeoutSeconds = seconds;
}

function defaultSessionExpired(reason: SessionEnd = 'expired'): void {
  const username = subjectOf(localStorage.getItem('token'));
  const { pathname, search, hash } = window.location;
  if (username) rememberReturnPath(pathname + search + hash, username);
  forgetUser();
  const query = reason === 'idle' ? `idle=${Math.max(1, Math.round(idleTimeoutSeconds / 60))}` : `${reason}=1`;
  window.location.assign(`/login?${query}`);
}

let onSessionExpired: (reason?: SessionEnd) => void = defaultSessionExpired;

export function setSessionExpiredHandler(fn: (reason?: SessionEnd) => void): void {
  onSessionExpired = fn;
}

/** For channels outside axios, such as the chat socket, that learn the token is no longer accepted. */
export function expireSession(): void {
  onSessionExpired();
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  // Public endpoints ignore identity, so they must never trigger the session-expired handler.
  // The exception is the policy reads: the token adds the policies of the caller's role.
  const url = config.url ?? '';
  const isPublic =
    !url.startsWith('/api/public/policies') &&
    ['/api/public', '/api/password', '/api/oauth'].some((prefix) => url.startsWith(prefix));
  const token = isPublic ? null : localStorage.getItem('token');
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toApiError(error: unknown): ApiError {
  if (!(error instanceof AxiosError) || !error.response) {
    return new ApiError(errorMessage({ network: true }), null, null, null);
  }
  const { status, data, config } = error.response;
  const body = isRecord(data) ? data : null;
  const code = typeof body?.code === 'string' ? body.code : null;
  const fields = isRecord(body?.errors) ? (body.errors as Record<string, string>) : null;

  const authenticated = Boolean(config?.headers?.Authorization);
  const isLogin = (config?.url ?? '').endsWith('/api/login');
  if (status === 401 && authenticated && !isLogin) {
    // A request still in flight when the user signed out says nothing about the current session.
    if (config?.headers?.Authorization === `Bearer ${localStorage.getItem('token')}`) {
      if (code === 'SESSION_IDLE') onSessionExpired('idle');
      else onSessionExpired();
    }
    return new ApiError(el.errors.sessionExpired, status, code, fields);
  }
  // An admin can revoke approval while the token is still valid.
  if (code === 'ACCOUNT_PENDING' && authenticated && !isLogin) onSessionExpired('pending');
  return new ApiError(errorMessage({ code, status }), status, code, fields);
}

/** A download asks for a Blob, so the server's error body arrives as one; it is read before the mapping. */
async function readBlobBody(error: unknown): Promise<void> {
  if (!(error instanceof AxiosError) || !(error.response?.data instanceof Blob)) return;
  try {
    error.response.data = JSON.parse(await error.response.data.text());
  } catch {
    // not JSON, such as a proxy's error page: the status alone decides the message
  }
}

api.interceptors.response.use(undefined, async (error) => {
  await readBlobBody(error);
  throw toApiError(error);
});
