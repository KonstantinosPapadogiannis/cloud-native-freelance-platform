/**
 * App-wide signal that server data changed outside the current page (e.g. the assistant ran a
 * confirmed action). Every mounted `useAsync` reloads in the background when it fires.
 */
export const DATA_CHANGED = 'ergohub:data-changed';

export function notifyDataChanged(): void {
  window.dispatchEvent(new Event(DATA_CHANGED));
}

/** Subscribes to the signal and returns the unsubscribe function. */
export function onDataChanged(listener: () => void): () => void {
  window.addEventListener(DATA_CHANGED, listener);
  return () => window.removeEventListener(DATA_CHANGED, listener);
}
