import { api } from './client';

/** Always resolves for a well-formed address, whether or not an account exists. */
export async function requestPasswordReset(email: string): Promise<void> {
  await api.post('/api/password/forgot', { email });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await api.post('/api/password/reset', { token, password });
}
