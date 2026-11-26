import axios, { AxiosError } from 'axios';
import { el } from '../i18n/el';
import { errorMessage } from '../i18n/errors';

export class ApiError extends Error {
  status: number | null;
  code: string | null;
  fields: Record<string, string> | null;

  constructor(
    message: string,
    status: number | null,
    code: string | null,
    fields: Record<string, string> | null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function defaultSessionExpired(): void {
  localStorage.removeItem('token');
  window.location.assign('/login?expired=1');
}

let onSessionExpired: () => void = defaultSessionExpired;

export function setSessionExpiredHandler(fn: () => void): void {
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
  const isPublic = (config.url ?? '').startsWith('/api/public');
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
  return new ApiError(errorMessage({ code, status }), status, code, fields);
}

api.interceptors.response.use(undefined, (error) => Promise.reject(toApiError(error)));
