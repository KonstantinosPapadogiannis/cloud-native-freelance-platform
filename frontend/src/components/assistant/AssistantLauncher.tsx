import { AnimatePresence, motion } from 'framer-motion';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import el from '@/i18n/el';
import { getSession } from '@/lib/session';
import { AuroraOrb, usePrefersReducedMotion } from './AuroraOrb';

// Lazy on purpose: the panel (markdown, SSE client, chat state) stays out of the initial bundle.
const AssistantPanel = lazy(() => import('./AssistantPanel'));

/**
 * Closed state of the «Ρώτα το ErgoHub» widget. `card` is the v2 homepage widget; `pill` is the compact
 * version for dashboards, where a 380px card would cover content. Opens the lazy panel on click or Ctrl/⌘+K
 * and returns focus here when it closes.
 *
 * `data-ui="v2"` + `data-slot` matter: the legacy index.css zeroes padding/margin on everything outside a
 * v2 root, which would silently strip the Tailwind utilities from a fixed element rendered next to the layout.
 */
export function AssistantLauncher({ variant = 'card' }: { variant?: 'card' | 'pill' }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const reduced = usePrefersReducedMotion();

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const pill = variant === 'pill';
  return (
    <>
      <AnimatePresence initial={false}>
        {open && (
          <Suspense fallback={null}>
            <AssistantPanel key="panel" role={getSession()?.role ?? null} onClose={close} />
          </Suspense>
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {!open && (
          <motion.aside
            key="launcher"
            data-ui="v2"
            data-slot="assistant-launcher"
            initial={reduced ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: reduced ? 0 : 0.12 } }}
            transition={reduced ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1], delay: 0.12 }}
            style={{ transformOrigin: 'bottom right' }}
            className={
              pill
                ? 'fixed bottom-4 right-4 z-40 md:bottom-8 md:right-8'
                : 'fixed bottom-4 right-4 z-40 w-[380px] max-w-[calc(100vw-32px)] rounded-[22px] bg-night p-[18px] text-white shadow-panel md:bottom-10 md:right-10'
            }
          >
            {pill ? (
              <button
                ref={button}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={false}
                aria-label={el.assistant.open}
                onClick={() => setOpen(true)}
                className="group flex items-center gap-3 rounded-full bg-night py-3 pl-3.5 pr-5 text-sm font-semibold text-white shadow-panel outline-none transition-transform duration-200 hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-lime/60 active:translate-y-0 active:scale-[0.98]"
              >
                <AuroraOrb state="idle" size={20} />
                {el.assistant.title}
              </button>
            ) : (
              <button
                ref={button}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={false}
                aria-label={el.assistant.open}
                onClick={() => setOpen(true)}
                className="block w-full rounded-lg bg-transparent p-0 text-left text-white outline-none focus-visible:ring-[3px] focus-visible:ring-lime/60"
              >
                <span className="flex items-center gap-2.5 font-semibold">
                  <AuroraOrb state="idle" size={12} />
                  {el.assistant.title}
                </span>
                <span className="my-3 hidden text-sm leading-normal text-night-ink md:block">{el.assistant.intro}</span>
                <span className="hidden rounded-[14px] bg-night-2 px-3.5 py-3 text-sm text-night-ink-2 md:block">{el.assistant.placeholder}</span>
              </button>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
