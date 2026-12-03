import { api } from './client';
import type { PasskeyView } from './passkeys';

export type ProviderId = 'google' | 'github' | 'microsoft';

export interface Provider {
  id: ProviderId;
  name: string;
}

export type OAuthSession =
  | { status: 'SIGNED_IN'; token: string; role: string; isVerified: boolean }
  | { status: 'REGISTRATION_REQUIRED'; provider: ProviderId; email: string | null; emailLocked: boolean };

export interface Identity {
  provider: ProviderId;
  email: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface SecurityOverview {
  email: string;
  hasPassword: boolean;
  canLinkProviders: boolean;
  recentSignIn: boolean;
  identities: Identity[];
  passkeys: PasskeyView[];
}

export interface ProviderSignUp {
  username: string;
  role: 'CLIENT' | 'FREELANCER';
  email: string;
}

/** A full page navigation, not a request: the backend redirects to the provider. */
export const startUrl = (id: ProviderId): string => `${import.meta.env.VITE_API_URL ?? ''}/api/oauth/${id}/start`;

export async function getProviders(): Promise<Provider[]> {
  const { data } = await api.get<Provider[]>('/api/public/auth/providers');
  return data;
}

/** Reads the one-time HttpOnly ticket; a sign-in ticket works only once. */
export async function exchangeSession(): Promise<OAuthSession> {
  const { data } = await api.post<OAuthSession>('/api/oauth/session');
  return data;
}

export async function registerWithProvider(form: ProviderSignUp): Promise<void> {
  await api.post('/api/oauth/register', form);
}

export async function getSecurity(): Promise<SecurityOverview> {
  const { data } = await api.get<SecurityOverview>('/api/account/security');
  return data;
}

export async function startLink(id: ProviderId): Promise<string> {
  const { data } = await api.post<{ authorizationUrl: string }>(`/api/account/identities/${id}`);
  return data.authorizationUrl;
}

export async function unlink(id: ProviderId): Promise<void> {
  await api.delete(`/api/account/identities/${id}`);
}
