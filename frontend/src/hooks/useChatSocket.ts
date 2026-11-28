import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@/api/appTypes';
import { expireSession } from '@/api/client';

export type ChatEvent =
  | { type: 'message'; projectId: number; freelancer: string; message: ChatMessage }
  | { type: 'unread'; projectId: number; freelancer: string; count: number }
  | { type: 'read'; projectId: number; freelancer: string; reader: string; readAt: string }
  | { type: 'typing'; projectId: number; freelancer: string; username: string; typing: boolean }
  | { type: 'presence'; username: string; online: boolean };

export type SocketStatus = 'connecting' | 'open' | 'closed';

const HEARTBEAT_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];
const UNAUTHORIZED = 4401;

function socketUrl(): string {
  const base = import.meta.env.VITE_API_URL as string | undefined;
  const origin = base ? new URL(base, window.location.href) : window.location;
  const scheme = origin.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${origin.host}/api/ws/chat`;
}

/**
 * One authenticated chat WebSocket with heartbeat and automatic reconnect. `onEvent` receives every server event;
 * `onReconnect` fires after a reconnect so the caller can re-fetch what it missed while offline.
 */
export function useChatSocket(onEvent: (e: ChatEvent) => void, onReconnect?: () => void) {
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const socket = useRef<WebSocket | null>(null);
  const handler = useRef(onEvent);
  const reconnectHandler = useRef(onReconnect);
  handler.current = onEvent;
  reconnectHandler.current = onReconnect;

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let everOpened = false;
    let heartbeat: number | undefined;
    let retry: number | undefined;
    let pongDue: number | undefined;
    const stopHeartbeat = () => {
      window.clearInterval(heartbeat);
      window.clearTimeout(pongDue);
    };

    const connect = () => {
      const token = localStorage.getItem('token');
      if (!token || stopped) return;
      setStatus('connecting');
      const ws = new WebSocket(socketUrl());
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }));
      ws.onmessage = (ev) => {
        let data: { type?: string } & Record<string, unknown>;
        try {
          data = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (data.type === 'ready') {
          attempt = 0;
          setStatus('open');
          stopHeartbeat();
          heartbeat = window.setInterval(() => {
            if (ws.readyState !== WebSocket.OPEN) return;
            ws.send('{"type":"ping"}');
            pongDue = window.setTimeout(abandon, PONG_TIMEOUT_MS);
          }, HEARTBEAT_MS);
          if (everOpened) reconnectHandler.current?.();
          everOpened = true;
        } else if (data.type === 'presence') {
          const { username, online: isOnline } = data as unknown as {
            username: string;
            online: boolean;
          };
          setOnline((prev) => {
            const next = new Set(prev);
            if (isOnline) next.add(username);
            else next.delete(username);
            return next;
          });
          handler.current(data as unknown as ChatEvent);
        } else if (data.type === 'pong') {
          window.clearTimeout(pongDue);
        } else if (data.type) {
          handler.current(data as unknown as ChatEvent);
        }
      };
      const closed = (code?: number) => {
        stopHeartbeat();
        setStatus('closed');
        setOnline(new Set());
        if (stopped) return;
        // A different token means the user signed in again meanwhile (another tab): just reconnect with it.
        if (code === UNAUTHORIZED && localStorage.getItem('token') === token) return expireSession();
        retry = window.setTimeout(connect, BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)]);
      };
      ws.onclose = (ev) => closed(ev.code);
      // A half-open connection may take minutes to report the close, so stop listening and move on now.
      const abandon = () => {
        ws.onmessage = null;
        ws.onclose = null;
        ws.close();
        closed();
      };
    };

    connect();
    return () => {
      stopped = true;
      stopHeartbeat();
      window.clearTimeout(retry);
      socket.current?.close();
    };
  }, []);

  /** Sends a frame if the socket is open. Returns false otherwise so the caller can fall back to REST. */
  const send = useCallback((frame: Record<string, unknown>): boolean => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(frame));
    return true;
  }, []);

  return { status, online, send };
}
