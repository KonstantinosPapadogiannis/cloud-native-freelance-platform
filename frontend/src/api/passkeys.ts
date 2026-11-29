import type { CredentialJson, PublicKeyJson } from '@/lib/webauthn';
import { api } from './client';

/** What the browser needs to run a ceremony; the ticket works once. */
export interface Ceremony {
  ticket: string;
  publicKey: PublicKeyJson;
}

export interface PasskeyView {
  id: number;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function signInOptions(): Promise<Ceremony> {
  const { data } = await api.post<Ceremony>('/api/public/passkeys/options');
  return data;
}

export async function signIn(
  ticket: string,
  credential: CredentialJson,
): Promise<{ token: string; role: string; isVerified: boolean }> {
  const { data } = await api.post('/api/public/passkeys/session', { ticket, credential });
  return data;
}

export async function registrationOptions(): Promise<Ceremony> {
  const { data } = await api.post<Ceremony>('/api/account/passkeys/options');
  return data;
}

export async function register(ticket: string, name: string, credential: CredentialJson): Promise<PasskeyView> {
  const { data } = await api.post<PasskeyView>('/api/account/passkeys', { ticket, name, credential });
  return data;
}

export async function rename(id: number, name: string): Promise<void> {
  await api.put(`/api/account/passkeys/${id}`, { name });
}

export async function remove(id: number): Promise<void> {
  await api.delete(`/api/account/passkeys/${id}`);
}
