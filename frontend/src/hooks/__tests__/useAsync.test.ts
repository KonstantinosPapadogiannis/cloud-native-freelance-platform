import { act, renderHook, waitFor } from '@testing-library/react';
import { ApiError } from '../../api/client';
import { notifyDataChanged } from '../../lib/dataChanged';
import { useAsync } from '../useAsync';
import el from '../../i18n/el';

vi.unmock('axios');

test('loads data then exposes it', async () => {
  const { result } = renderHook(() => useAsync(() => Promise.resolve(42), []));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.data).toBe(42));
  expect(result.current.loading).toBe(false);
});

test('retry refetches after an error', async () => {
  const fn = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new ApiError('down', null, null, null))
    .mockResolvedValueOnce('ok');
  const { result } = renderHook(() => useAsync(fn, []));
  await waitFor(() => expect(result.current.error).not.toBeNull());
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.data).toBe('ok'));
  expect(result.current.error).toBeNull();
});

test('ignores a response that arrives after unmount', async () => {
  let resolve: (v: string) => void = () => {};
  const fn = () => new Promise<string>((r) => (resolve = r));
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { result, unmount } = renderHook(() => useAsync(fn, []));
  unmount();
  resolve('late');
  await Promise.resolve();
  expect(result.current.data).toBeNull();
  expect(spy).not.toHaveBeenCalled();
});

test('a stale response does not overwrite a newer one', async () => {
  const resolvers: Array<(v: string) => void> = [];
  const fn = vi.fn(() => new Promise<string>((r) => resolvers.push(r)));
  const { result, rerender } = renderHook(({ q }) => useAsync(fn, [q]), { initialProps: { q: 'a' } });
  rerender({ q: 'b' });
  await act(async () => {
    resolvers[1]('new');
    resolvers[0]('old');
  });
  expect(result.current.data).toBe('new');
});

test('refresh keeps the data on screen while reloading and sets updatedAt', async () => {
  const fn = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
  const { result } = renderHook(() => useAsync(fn, []));
  await waitFor(() => expect(result.current.data).toBe(1));
  expect(result.current.updatedAt).not.toBeNull();
  act(() => result.current.refresh());
  expect(result.current.loading).toBe(false);
  expect(result.current.data).toBe(1);
  await waitFor(() => expect(result.current.data).toBe(2));
});

test('a failed background refresh keeps the last good data', async () => {
  const fn = vi
    .fn<() => Promise<number>>()
    .mockResolvedValueOnce(1)
    .mockRejectedValueOnce(new ApiError('down', null, null, null));
  const { result } = renderHook(() => useAsync(fn, []));
  await waitFor(() => expect(result.current.data).toBe(1));
  act(() => result.current.refresh());
  await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
  expect(result.current.data).toBe(1);
  expect(result.current.error).toBeNull();
});

test('refreshes on an interval and when the tab becomes visible again', async () => {
  vi.useFakeTimers();
  try {
    const fn = vi.fn(() => Promise.resolve(1));
    renderHook(() => useAsync(fn, [], { refreshMs: 30_000 }));
    await act(async () => {});
    expect(fn).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(fn).toHaveBeenCalledTimes(2);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(fn).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

test('reloads in the background when data changes elsewhere in the app', async () => {
  const fn = vi.fn<() => Promise<string>>().mockResolvedValueOnce('old').mockResolvedValueOnce('new');
  const { result, unmount } = renderHook(() => useAsync(fn, []));
  await waitFor(() => expect(result.current.data).toBe('old'));
  act(() => notifyDataChanged());
  expect(result.current.loading).toBe(false);
  await waitFor(() => expect(result.current.data).toBe('new'));
  unmount();
  notifyDataChanged();
  expect(fn).toHaveBeenCalledTimes(2);
});

test('wraps an unexpected error in a Greek message', async () => {
  const { result } = renderHook(() => useAsync(() => Promise.reject(new TypeError('boom')), []));
  await waitFor(() => expect(result.current.error).not.toBeNull());
  expect(result.current.error?.message).toBe(el.states.errorText);
});
