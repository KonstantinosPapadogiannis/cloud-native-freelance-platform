import { vi } from 'vitest';
import { forgetDeadSession, ownEmail } from '../signedIn';

const answer = (status: number, body: unknown = {}) =>
  vi.fn().mockResolvedValue({ status, ok: status < 300, json: async () => body });

beforeEach(() => localStorage.setItem('token', 'abc'));
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

test.each([
  [401, null],
  [200, 'abc'],
  [503, 'abc'],
])('after a password reset a %s keeps token %s', async (status, kept) => {
  vi.stubGlobal('fetch', answer(status));
  await forgetDeadSession();
  expect(localStorage.getItem('token')).toBe(kept);
});

test('gives the own email, and nothing when signed out or refused', async () => {
  vi.stubGlobal('fetch', answer(200, { email: 'anna@example.com' }));
  expect(await ownEmail()).toBe('anna@example.com');
  vi.stubGlobal('fetch', answer(401));
  expect(await ownEmail()).toBeNull();
  localStorage.clear();
  const fetch = answer(200);
  vi.stubGlobal('fetch', fetch);
  expect(await ownEmail()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
