import axios, { AxiosError } from 'axios';
import { el } from '../i18n/el';
import { errorMessage } from '../i18n/errors';
import { ApiError } from './ApiError';

export { ApiError };

/** Why the token stopped working: it expired, or the account lost its approval. */
export type SessionEnd = 'expired' | 'pending';

function defaultSessionExpired(reason: SessionEnd = 'expired'): void {
  localStorage.removeItem('token');
  window.location.assign(`/login?${reason}=1`);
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
  const url = config.url ?? '';
  const isPublic = url.startsWith('/api/public') || url.startsWith('/api/password');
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
    onSessionExpired();
    return new ApiError(el.errors.sessionExpired, status, code, fields);
  }
  // An admin can revoke approval while the token is still valid.
  if (code === 'ACCOUNT_PENDING' && authenticated && !isLogin) onSessionExpired('pending');
  return new ApiError(errorMessage({ code, status }), status, code, fields);
}

api.interceptors.response.use(undefined, (error) => Promise.reject(toApiError(error)));
