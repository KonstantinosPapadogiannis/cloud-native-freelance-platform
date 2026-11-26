import { useLayoutEffect, useRef } from 'react';

const FIELDS = 'input:not([type=file]):not([type=checkbox]), select, textarea';

/**
 * Focuses the first field when a form opens and gives focus back when it closes.
 * Pass `openerId` when the opener is re-created (or replaced) while the form is open.
 */
export function useFormFocus(openerId?: string) {
  const ref = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    const form = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    form?.querySelector<HTMLElement>(FIELDS)?.focus({ preventScroll: true });
    return () => {
      // Wait for the commit to finish: the form leaves the page and the opener may come back.
      queueMicrotask(() => {
        const active = document.activeElement;
        // Still mounted, or the user already moved on (e.g. opened another form).
        if (form?.isConnected || (active && active !== document.body)) return;
        (openerId ? document.getElementById(openerId) : opener)?.focus();
      });
    };
  }, [openerId]);
  return ref;
}
