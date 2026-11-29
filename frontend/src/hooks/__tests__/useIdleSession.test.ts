import { act, renderHook } from '@testing-library/react';
import * as api from '@/api/session';
import { setIdleTimeout } from '@/api/client';
import { logout } from '@/lib/session';
import { useIdleSession } from '../useIdleSession';

vi.unmock('jwt-decode'); // the global stub gives every token the same subject
vi.mock('@/api/session', () => ({ getSessionStatus: vi.fn(), reportActivity: vi.fn() }));
vi.mock('@/api/client', () => ({ setIdleTimeout: vi.fn() }));
vi.mock('@/lib/session', async (original) => ({ ...(await original()), logout: vi.fn() }));

const m = vi.mocked(api);
const status = (expiresInSeconds = 1800) => ({ idleTimeoutSeconds: 1800, expiresInSeconds });
const assign = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-29T10:00:00Z'));
  localStorage.clear();
  m.getSessionStatus.mockReset().mockResolvedValue(status());
  m.reportActivity.mockReset().mockResolvedValue(status());
  assign.mockReset();
  vi.stubGlobal('location', { ...window.location, assign });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount() {
  const hook = renderHook(() => useIdleSession());
  await act(async () => {});
  return hook;
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function fire(event: Event) {
  act(() => {
    window.dispatchEvent(event);
  });
}

test('warnsTwoMinutesBeforeTheDeadline', async () => {
  const { result } = await mount();
  expect(setIdleTimeout).toHaveBeenCalledWith(1800);

  await advance(1_679_000);
  expect(result.current.warning).toBe(false);
  await advance(1_000);
  expect(result.current.warning).toBe(true);
  expect(result.current.secondsLeft).toBe(120);
  await advance(30_000);
  expect(result.current.secondsLeft).toBe(90);
});

test('reportsActivityAtMostOncePerMinute', async () => {
  const { result } = await mount();

  for (let i = 0; i < 50; i++) {
    fire(new Event('pointermove'));
    await advance(1_180);
  }
  expect(m.reportActivity).toHaveBeenCalledTimes(1);

  await advance(2_000);
  fire(new KeyboardEvent('keydown', { key: 'a' }));
  await act(async () => {});
  expect(m.reportActivity).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem('ergohub.session.reported')).toBe(String(Date.now()));

  // The answer moved the deadline: 28 minutes after mount is no longer two minutes before it.
  await advance(1_680_000 - 61_000);
  expect(result.current.warning).toBe(false);
});

test('ignoresActivityWhileWarning', async () => {
  const { result } = await mount();
  await advance(1_680_000);
  expect(result.current.warning).toBe(true);

  fire(new KeyboardEvent('keydown', { key: 'a' }));
  expect(m.reportActivity).not.toHaveBeenCalled();

  await act(() => result.current.stay());
  expect(m.reportActivity).toHaveBeenCalledTimes(1);
  expect(result.current.warning).toBe(false);
});

test('asksTheServerBeforeSigningOut', async () => {
  const { result } = await mount();
  m.getSessionStatus.mockResolvedValue(status(600));

  await advance(1_800_000);

  expect(m.getSessionStatus).toHaveBeenCalledTimes(2);
  expect(result.current.warning).toBe(false);
  expect(assign).not.toHaveBeenCalled();
});

test('retriesTenSecondsAfterANetworkFailure', async () => {
  await mount();
  m.getSessionStatus.mockRejectedValueOnce(new Error('offline'));

  await advance(1_800_000);
  expect(m.getSessionStatus).toHaveBeenCalledTimes(2);
  await advance(5_000);
  expect(m.getSessionStatus).toHaveBeenCalledTimes(2);
  await advance(5_000);
  expect(m.getSessionStatus).toHaveBeenCalledTimes(3);
});

test('followsAnotherTab', async () => {
  const { result } = await mount();
  await advance(1_680_000);
  expect(result.current.warning).toBe(true);

  fire(new StorageEvent('storage', { key: 'ergohub.session.deadline', newValue: String(Date.now() + 1_800_000) }));
  expect(result.current.warning).toBe(false);

  fire(new StorageEvent('storage', { key: 'token', newValue: null }));
  expect(assign).toHaveBeenCalledWith('/login');
});

test('checksAtOnceAfterSleep', async () => {
  await mount();
  await advance(1_000);
  expect(m.getSessionStatus).toHaveBeenCalledTimes(1);

  vi.setSystemTime(Date.now() + 600_000);
  await advance(1_000);

  expect(m.getSessionStatus).toHaveBeenCalledTimes(2);
});

test('signOutEndsTheSession', async () => {
  const { result } = await mount();
  act(() => result.current.signOut());
  expect(logout).toHaveBeenCalledTimes(1);
});

test('reloadsWhenAnotherTabSignsInAsSomeoneElse', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign, reload });
  await mount();
  const token = (sub: string, n = 1) => `e30.${btoa(JSON.stringify({ sub, n }))}.x`;
  const change = (oldValue: string, newValue: string) =>
    fire(new StorageEvent('storage', { key: 'token', oldValue, newValue }));

  change(token('maria'), token('maria', 2));
  expect(reload).not.toHaveBeenCalled();
  change(token('maria', 2), token('nikos'));
  expect(reload).toHaveBeenCalledTimes(1);
});
