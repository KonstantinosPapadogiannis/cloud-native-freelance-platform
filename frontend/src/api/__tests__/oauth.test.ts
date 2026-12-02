import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { api } from '../client';
import { exchangeSession, startLink, startUrl } from '../oauth';

vi.unmock('axios');

const sent: InternalAxiosRequestConfig[] = [];
const answer =
  (data: unknown): AxiosAdapter =>
  async (config) => {
    sent.push(config);
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };

beforeEach(() => {
  sent.length = 0;
  localStorage.setItem('token', 'old-token');
});
afterEach(() => localStorage.clear());

test('the ticket exchange never sends a stored token', async () => {
  api.defaults.adapter = answer({ status: 'SIGNED_IN', token: 't', role: 'CLIENT', isVerified: true });
  await exchangeSession();
  expect(sent[0].url).toBe('/api/oauth/session');
  expect(sent[0].headers.Authorization).toBeUndefined();
});

test('linking is authenticated and returns the provider address', async () => {
  api.defaults.adapter = answer({ authorizationUrl: 'https://provider.example/auth' });
  await expect(startLink('github')).resolves.toBe('https://provider.example/auth');
  expect(sent[0].url).toBe('/api/account/identities/github');
  expect(sent[0].headers.Authorization).toBe('Bearer old-token');
  expect(startUrl('github')).toBe('/api/oauth/github/start');
});
