import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import el from '../i18n/el';
import { onDataChanged } from '../lib/dataChanged';

export interface AsyncState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  /** Reloads with the loading state (use after an error). */
  retry: () => void;
  /** Reloads in the background: keeps the current data on screen and ignores failures. */
  refresh: () => void;
  /** Epoch ms of the last successful load, or null before the first one. */
  updatedAt: number | null;
}

export interface AsyncOptions {
  /** When set, data is refreshed in the background at this interval and when the tab becomes visible again. */
  refreshMs?: number;
}

/**
 * Runs `fn` on mount and whenever `deps` change. A response that arrives after unmount
 * or after a newer request started is ignored.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: readonly unknown[], options: AsyncOptions = {}): AsyncState<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const mine = ++seq.current;
    setState((s) => ({ ...s, error: null, loading: true }));
    fn().then(
      (data) => {
        if (!alive.current || mine !== seq.current) return;
        setState({ data, error: null, loading: false });
        setUpdatedAt(Date.now());
      },
      (e: unknown) => {
        if (!alive.current || mine !== seq.current) return;
        setState({
          data: null,
          error: e instanceof ApiError ? e : new ApiError(el.states.errorText, null, null, null),
          loading: false,
        });
      },
    );
    // The caller's deps decide when to reload; `fn` is read through the latest render, so it is not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const refresh = useCallback(() => {
    const mine = ++seq.current;
    fnRef.current().then(
      (data) => {
        if (!alive.current || mine !== seq.current) return;
        setState({ data, error: null, loading: false });
        setUpdatedAt(Date.now());
      },
      () => undefined,
    );
  }, []);

  // e.g. the assistant posted a project: lists already on screen pick it up without a reload
  useEffect(() => onDataChanged(refresh), [refresh]);

  const { refreshMs } = options;
  useEffect(() => {
    if (!refreshMs) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') refresh();
    }, refreshMs);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshMs, refresh]);

  return { ...state, retry, refresh, updatedAt };
}
