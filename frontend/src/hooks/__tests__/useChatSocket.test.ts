import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('axios');

import { setSessionExpiredHandler } from '@/api/client';
import { useChatSocket } from '../useChatSocket';

class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 1;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor() {
    FakeSocket.instances.push(this);
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
  }
  emit(event: object) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
}

const expired = vi.fn();

describe('useChatSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    localStorage.setItem('token', 't');
    setSessionExpiredHandler(expired);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  /** Mounts the hook and completes the handshake of its first socket. */
  const open = () => {
    const hook = renderHook(() => useChatSocket(vi.fn()));
    const ws = FakeSocket.instances[0];
    act(() => {
      ws.onopen?.();
      ws.emit({ type: 'ready' });
    });
    return { hook, ws };
  };

  it('ends the session when the server rejects the token, without retrying', () => {
    const { ws } = open();
    act(() => ws.onclose?.({ code: 4401 }));
    expect(expired).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it('reconnects instead when a newer token has replaced the rejected one', () => {
    const { ws } = open();
    localStorage.setItem('token', 'newer');
    act(() => ws.onclose?.({ code: 4401 }));
    expect(expired).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  const pings = (ws: FakeSocket) => ws.sent.filter((f) => f.includes('"type":"ping"')).length;

  it('replaces a connection whose pong never arrives, even if closing it reports nothing', () => {
    const { hook, ws } = open();
    act(() => void vi.advanceTimersByTime(25_000));
    expect(pings(ws)).toBe(1);

    act(() => void vi.advanceTimersByTime(10_000));
    expect(ws.closed).toBe(true);
    expect(hook.result.current.status).toBe('closed');

    act(() => void vi.advanceTimersByTime(1000));
    expect(FakeSocket.instances).toHaveLength(2);
    // A late close of the dead socket must not start a second reconnect.
    act(() => ws.onclose?.({ code: 1006 }));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(FakeSocket.instances).toHaveLength(2);
  });

  it('keeps a connection that answers every ping', () => {
    const { ws } = open();
    for (let i = 0; i < 3; i++) {
      act(() => void vi.advanceTimersByTime(25_000));
      act(() => ws.emit({ type: 'pong' }));
    }
    expect(pings(ws)).toBe(3);
    expect(ws.closed).toBe(false);
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
