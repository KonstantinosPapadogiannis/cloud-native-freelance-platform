/**
 * Messages that are on their way or did not go out. They live outside the pages: the reader may be anywhere in
 * the app when the server refuses one, and a File cannot be written to storage, so this stays in memory.
 */
import { useSyncExternalStore } from 'react';
import { SIGNED_OUT } from '@/lib/forgetUser';
import { getSession } from '@/lib/session';

/** A message that did not go out: what the composer gets back, and where it belongs. */
export interface Unsent {
  /** Who wrote it. Someone else signing in on the same tab never sees it. */
  owner: string;
  content: string;
  file: File | null;
  error: string;
  projectId: number;
  freelancer: string;
  name: string;
  projectTitle: string;
  /** Its floating notice was closed; the text still waits for its conversation. */
  hidden?: boolean;
}

interface Sending {
  owner: string;
  conversation: string;
  withFile: boolean;
}

interface Outbox {
  unsent: Readonly<Record<string, Unsent>>;
  sending: readonly Sending[];
}

const EMPTY: Outbox = { unsent: {}, sending: [] };
let outbox = EMPTY;
const listeners = new Set<() => void>();

const slot = (owner: string, conversation: string) => `${owner}/${conversation}`;
export const conversationOf = (m: Unsent) => `${m.projectId}/${m.freelancer}`;

/** Closing or reloading the tab loses what is held here, so the browser asks first. */
function warn(event: BeforeUnloadEvent) {
  const me = getSession()?.username;
  const { unsent, sending } = outbox;
  if (![...sending, ...Object.values(unsent)].some((m) => m.owner === me)) return;
  event.preventDefault();
  event.returnValue = ''; // for browsers that predate preventDefault here
}

function set(next: Outbox) {
  outbox = next;
  // Listened to only while there is something to lose: a standing listener keeps pages out of the back cache.
  if (next.sending.length || Object.keys(next.unsent).length) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
  listeners.forEach((listener) => listener());
}

// Signing out reloads the page; nothing of the one who leaves may hold that up.
window.addEventListener(SIGNED_OUT, () => set(EMPTY));

/** Records a message on its way. Call the result once the server has answered. */
export function startSend(owner: string, conversation: string, withFile: boolean): () => void {
  const entry = { owner, conversation, withFile };
  set({ ...outbox, sending: [...outbox.sending, entry] });
  return () => set({ ...outbox, sending: outbox.sending.filter((s) => s !== entry) });
}

export function keepUnsent(message: Unsent) {
  const key = slot(message.owner, conversationOf(message));
  const earlier = outbox.unsent[key];
  const kept = earlier
    ? {
        ...message,
        content: [message.content, earlier.content].filter(Boolean).join('\n'),
        file: earlier.file ?? message.file,
      }
    : message;
  set({ ...outbox, unsent: { ...outbox.unsent, [key]: kept } });
}

export function dropUnsent(owner: string, conversation: string) {
  const rest = { ...outbox.unsent };
  delete rest[slot(owner, conversation)];
  set({ ...outbox, unsent: rest });
}

export function hideUnsent(message: Unsent) {
  const key = slot(message.owner, conversationOf(message));
  set({ ...outbox, unsent: { ...outbox.unsent, [key]: { ...message, hidden: true } } });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What one user has waiting: unsent messages, and whether a conversation has a file on its way. */
export function useOutbox(owner: string | undefined) {
  const { unsent, sending } = useSyncExternalStore(subscribe, () => outbox);
  return {
    unsent: Object.values(unsent).filter((m) => m.owner === owner),
    uploading: (conversation: string) =>
      sending.some((s) => s.owner === owner && s.conversation === conversation && s.withFile),
  };
}
