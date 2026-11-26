import { useEffect, useSyncExternalStore } from 'react';
import { getConversations } from '@/api/app';
import type { Conversation } from '@/api/appTypes';

const POLL_MS = 30_000;

// Shared between the navigation and the messenger: the open messenger knows the counts first.
let total = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export function publishUnread(conversations: Conversation[]): void {
  total = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  listeners.forEach((fn) => fn());
}

/** Unread messages across all conversations. With `poll`, this caller also keeps the number fresh. */
export function useUnreadMessages(poll: boolean): number {
  useEffect(() => {
    if (!poll) return;
    const load = () => void getConversations().then(publishUnread, () => undefined);
    load();
    const id = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(id);
  }, [poll]);
  return useSyncExternalStore(subscribe, () => total);
}
