import { apiOrigin } from '../config';

afterEach(() => vi.unstubAllEnvs());

test('apiOrigin uses VITE_API_URL when set', () => {
  vi.stubEnv('VITE_API_URL', 'https://api.ergohub.test');
  expect(apiOrigin()).toBe('https://api.ergohub.test');
});

test('apiOrigin falls back to the page origin', () => {
  vi.stubEnv('VITE_API_URL', '');
  expect(apiOrigin()).toBe(window.location.origin);
});
