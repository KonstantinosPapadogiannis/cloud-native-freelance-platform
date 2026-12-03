import { vi } from 'vitest';
import { forgetDeadSession } from '../signedIn';

const answer = (status: number) => vi.fn().mockResolvedValue({ status });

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
