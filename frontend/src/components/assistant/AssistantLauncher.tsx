import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';
import el from '@/i18n/el';
import { ErrorBoundary } from '@/components/app/ErrorBoundary';
import { getSession } from '@/lib/session';
import { AuroraOrb, usePrefersReducedMotion } from './AuroraOrb';

type PanelType = ComponentType<ComponentProps<typeof import('./AssistantPanel').default>>;

// Loaded apart on purpose: the panel (markdown, SSE client, chat state) stays out of the initial bundle.
let fetched: PanelType | undefined;
const fetchPanel = () => import('./AssistantPanel').then((m) => ({ default: (fetched = m.default) }));
const LazyPanel = lazy(fetchPanel);

/**
 * React.lazy shows its fallback on first use even when the code has already arrived, which cuts into the opening
 * animation. The fetched component is rendered directly instead. The choice is made once per mount, because
 * switching component types would remount the panel.
 */
function Panel(props: ComponentProps<PanelType>) {
  const [Component] = useState<PanelType>(() => fetched ?? LazyPanel);
  return <Component {...props} />;
}

const EASE = [0.22, 1, 0.36, 1] as const;
// Sideways travel: gentle start and stop, so the card is seen leaving instead of vanishing.
const SLIDE = { duration: 0.9, ease: [0.65, 0, 0.35, 1] as const };

const DISMISS =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-full text-night-ink-2 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-[3px] focus-visible:ring-lime';

/** True while the site footer is on screen, so the card can move out of its way. */
function useFooterVisible(enabled: boolean) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const footer = document.querySelector('[data-site-footer]');
    if (!enabled || !footer || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(footer);
    return () => observer.disconnect();
  }, [enabled]);
  return visible;
}

/** True once a long page is scrolled to its end. A short page never counts: the button could not come back. */
function useAtPageEnd(enabled: boolean) {
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      setAtEnd(room > 160 && window.scrollY >= room - 24);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    // Data that arrives later changes the height without a scroll.
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(check);
    sizes?.observe(document.body);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      sizes?.disconnect();
    };
  }, [enabled]);
  return atEnd;
}

/** Shown while the panel code downloads. */
function PanelLoading() {
  return (
    <p
      data-ui="v2"
      role="status"
      className="fixed bottom-4 right-4 z-50 rounded-full bg-night px-5 py-3 text-sm font-semibold text-white shadow-panel md:bottom-8 md:right-8"
    >
      {el.states.loading}
    </p>
  );
}

/**
 * Closed state of the «Ρώτα το ErgoHub» widget. `card` is the v2 homepage widget; `pill` is the compact
 * version for dashboards, where a 380px card would cover content. Both slide aside (the card while the footer
 * is visible, the pill at the end of a long page) and both can be dismissed until the next page load; the pill
 * leaves a handle at the screen edge that brings it back. Only the closed widget moves: the open panel stays
 * until the user closes it. Opens the lazy panel on click or Ctrl/⌘+K and returns focus here when it closes.
 *
 * `data-ui="v2"` + `data-slot` matter: the fixed element is rendered next to the layout, so it needs its own v2
 * root for fonts and resets, and `data-slot` keeps it from getting the page-root background and height.
 */
export function AssistantLauncher({ variant = 'card' }: { variant?: 'card' | 'pill' }) {
  const [open, setOpen] = useState(false);
  // Once opened, the panel stays mounted: reopening is instant and a running answer is not cut off.
  const [mounted, setMounted] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const reduced = usePrefersReducedMotion();

  const show = useCallback(() => {
    setMounted(true);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  /** A panel that crashed is thrown away, so the next opening starts clean. */
  const discard = useCallback(() => {
    setOpen(false);
    setMounted(false);
  }, []);

  const pill = variant === 'pill';
  const [dismissed, setDismissed] = useState(false);
  const [returned, setReturned] = useState(false);
  const [focused, setFocused] = useState(false);
  const handle = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const footerVisible = useFooterVisible(!pill && !dismissed);
  const atPageEnd = useAtPageEnd(pill && !dismissed);
  // The pill stays reachable by keyboard: focus brings it back on screen.
  const tucked = pill ? atPageEnd && !focused : footerVisible;
  const dismiss = (value: boolean) => {
    moveFocus.current = pill;
    setFocused(false);
    setReturned(!value);
    setDismissed(value);
  };

  // `custom` tells the leaving card whether it was dismissed (slides out) or opened (shrinks into the panel).
  const variants: Variants = {
    // After a restore it slides back in from the edge it left by.
    hidden: returned ? { opacity: 1, x: '120%' } : { opacity: 0, scale: 0.9 },
    shown: {
      opacity: 1,
      scale: 1,
      x: 0,
      transition: reduced ? { duration: 0 } : { duration: 0.22, ease: EASE, delay: 0.12, x: SLIDE },
    },
    // No fade here: 120% already carries the card past the screen edge.
    tucked: { opacity: 1, scale: 1, x: '120%', transition: reduced ? { duration: 0 } : SLIDE },
    exit: (byDismiss: boolean) =>
      byDismiss
        ? { opacity: 0, x: '120%', transition: reduced ? { duration: 0 } : { ...SLIDE, duration: 0.6 } }
        : { opacity: 0, scale: 0.9, transition: { duration: reduced ? 0 : 0.12 } },
  };

  // Fetched ahead of the first click. A failure is left to that click, where the error boundary reports it.
  useEffect(() => {
    fetchPanel().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMounted(true);
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (wasOpen.current && !open) (button.current ?? handle.current)?.focus();
    if (open) setReturned(false);
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (dismissed ? handle : button).current?.focus();
  }, [dismissed]);

  return (
    <>
      {mounted && (
        <ErrorBoundary className="fixed bottom-4 right-4 z-50 w-[380px] max-w-[calc(100vw-32px)]" onClose={discard}>
          <Suspense fallback={<PanelLoading />}>
            <Panel role={getSession()?.role ?? null} open={open} onClose={close} />
          </Suspense>
        </ErrorBoundary>
      )}
      <AnimatePresence initial={false} custom={dismissed}>
        {!open && !dismissed && (
          <motion.aside
            key="launcher"
            data-ui="v2"
            data-slot="assistant-launcher"
            data-variant={variant}
            variants={variants}
            custom={dismissed}
            initial={reduced ? false : 'hidden'}
            animate={tucked ? 'tucked' : 'shown'}
            exit="exit"
            inert={!pill && tucked}
            data-tucked={tucked}
            onFocus={() => setFocused(true)}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
            style={{ transformOrigin: 'bottom right' }}
            className={
              pill
                ? 'fixed bottom-4 right-4 z-40 md:bottom-8 md:right-8'
                : 'fixed bottom-4 right-4 z-40 w-[380px] max-w-[calc(100vw-32px)] rounded-[22px] bg-night p-[18px] text-white shadow-panel md:bottom-10 md:right-10'
            }
          >
            {pill ? (
              <div className="flex items-center rounded-full bg-night pr-1.5 text-white shadow-panel ring-1 ring-white/10 transition-transform duration-200 hover:-translate-y-0.5">
                <button
                  ref={button}
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={false}
                  aria-label={el.assistant.open}
                  onClick={show}
                  className="flex items-center gap-3 rounded-full py-3 pl-3.5 pr-2.5 text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-lime active:scale-[0.98]"
                >
                  <AuroraOrb state="idle" size={20} />
                  {el.assistant.title}
                </button>
                <button type="button" aria-label={el.assistant.dismiss} onClick={() => dismiss(true)} className={DISMISS}>
                  <X aria-hidden="true" className="size-4" />
                </button>
              </div>
            ) : (
              <>
                <button
                  ref={button}
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={false}
                  aria-label={el.assistant.open}
                  onClick={show}
                  className="block w-full rounded-lg bg-transparent p-0 text-left text-white outline-none focus-visible:ring-[3px] focus-visible:ring-lime"
                >
                  <span className="flex items-center gap-2.5 font-semibold">
                    <AuroraOrb state="idle" size={12} />
                    {el.assistant.title}
                  </span>
                  <span className="my-3 hidden text-sm leading-normal text-night-ink md:block">{el.assistant.intro}</span>
                  <span className="hidden rounded-[14px] bg-night-2 px-3.5 py-3 text-sm text-night-ink-2 md:block">{el.assistant.placeholder}</span>
                </button>
                <button type="button" aria-label={el.assistant.dismiss} onClick={() => dismiss(true)} className={`absolute right-2.5 top-2.5 ${DISMISS}`}>
                  <X aria-hidden="true" className="size-4" />
                </button>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {pill && !open && dismissed && (
          <motion.aside
            key="handle"
            data-ui="v2"
            data-slot="assistant-launcher"
            data-variant="handle"
            initial={reduced ? false : { x: '100%' }}
            animate={{ x: 0, transition: reduced ? { duration: 0 } : { ...SLIDE, duration: 0.5, delay: 0.35 } }}
            exit={{ x: '100%', transition: { duration: reduced ? 0 : 0.2 } }}
            className="fixed bottom-6 right-0 z-40 md:bottom-10"
          >
            <button
              ref={handle}
              type="button"
              aria-label={el.assistant.restore}
              title={el.assistant.restore}
              onClick={() => dismiss(false)}
              className="group flex items-center rounded-l-full bg-night py-3 pl-3 pr-2 text-white shadow-panel outline-none ring-1 ring-white/10 transition-[padding] duration-200 hover:pl-4 hover:pr-3 focus-visible:ring-[3px] focus-visible:ring-lime"
            >
              <AuroraOrb state="idle" size={20} />
            </button>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
