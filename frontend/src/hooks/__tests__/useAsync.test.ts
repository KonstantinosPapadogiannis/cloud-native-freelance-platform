import { act, renderHook, waitFor } from '@testing-library/react';
import { ApiError } from '../../api/client';
import { useAsync } from '../useAsync';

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
