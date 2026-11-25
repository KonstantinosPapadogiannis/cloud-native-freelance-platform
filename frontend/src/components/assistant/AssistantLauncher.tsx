import { useState } from 'react';
import el from '@/i18n/el';

/** Initial state: open on wide screens (as in the v2 mock-up), collapsed on small ones so it never covers content. */
function startsOpen(): boolean {
  try {
    return window.matchMedia('(min-width: 1024px)').matches;
  } catch {
    return false;
  }
}

/**
 * Visual shell of the «Ρώτα το ErgoHub» widget. The real assistant arrives in its own phase,
 * so the input is disabled and says so instead of pretending to answer.
 */
export function AssistantLauncher() {
  const [open, setOpen] = useState(startsOpen);
  return (
    <aside
      aria-label={el.assistant.title}
      className="fixed bottom-4 right-4 z-40 w-[380px] max-w-[calc(100vw-32px)] rounded-[22px] bg-night p-[18px] text-white shadow-panel md:bottom-10 md:right-10"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? el.assistant.close : el.assistant.open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 rounded-lg bg-transparent p-0 text-left font-semibold text-white outline-none focus-visible:ring-[3px] focus-visible:ring-lime/60"
      >
        <span aria-hidden="true" className="size-2.5 rounded-full bg-lime" />
        {el.assistant.title}
      </button>
      {open && (
        <>
          <p className="my-3 text-sm leading-normal text-night-ink">{el.assistant.intro}</p>
          <label className="sr-only" htmlFor="assistant-input">
            {el.assistant.inputLabel}
          </label>
          <input
            id="assistant-input"
            disabled
            placeholder={el.assistant.placeholder}
            className="w-full rounded-[14px] bg-night-2 px-3.5 py-3 text-sm text-night-ink placeholder:text-night-ink-2"
          />
          <p className="mt-2 text-xs text-night-ink-2">{el.assistant.soon}</p>
        </>
      )}
    </aside>
  );
}
