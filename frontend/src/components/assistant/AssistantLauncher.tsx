import { X } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from 'react';
import { useLocation } from 'react-router-dom';
import el from '@/i18n/el';
import { ErrorBoundary } from '@/components/app/ErrorBoundary';
import { getSession } from '@/lib/session';
import { AuroraOrb } from './AuroraOrb';
import { useScrolledAway } from './useScrolledAway';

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

/** Remembered across reloads: a widget the visitor put away does not come back on its own. */
const DISMISSED_KEY = 'ergohub.assistant.dismissed';

function readDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(dismissed: boolean) {
  try {
    if (dismissed) localStorage.setItem(DISMISSED_KEY, '1');
    else localStorage.removeItem(DISMISSED_KEY);
  } catch {
    // Storage can be blocked; the choice then lasts until the page is left.
  }
}

const DISMISS =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-full text-night-ink-2 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-[3px] focus-visible:ring-lime';

/** Shown while the panel code downloads. */
function PanelLoading() {
  return (
    // data-slot keeps the page-root rule (min-height: 100dvh) off this note.
    <p
      data-ui="v2"
      data-slot="assistant-loading"
      role="status"
      className="fixed bottom-4 right-4 z-50 rounded-full bg-night px-5 py-3 text-sm font-semibold text-white shadow-panel md:bottom-8 md:right-8"
    >
      {el.states.loading}
    </p>
  );
}

/**
 * The «Ρώτα το ErgoHub» widget. `card` is the v2 homepage widget; `pill` is the compact version for dashboards,
 * where a 380px card would cover content. The closed widget slides aside while the visitor scrolls down and comes
 * back on the way up. Dismissing it leaves a handle at the screen edge, and that choice survives a reload.
 * Opens the lazy panel on click or Ctrl/⌘+K and returns focus here when it closes.
 *
 * All parts stay mounted and change state through attributes, so every transition (app.css) can reverse halfway.
 * `inert` plus `visibility` take the parts that are not on screen away from the keyboard and screen readers.
 *
 * `data-ui="v2"` + `data-slot` matter: the fixed element is rendered next to the layout, so it needs its own v2
 * root for fonts and resets, and `data-slot` keeps it from getting the page-root background and height.
 */
export function AssistantLauncher({ variant = 'card' }: { variant?: 'card' | 'pill' }) {
  const [open, setOpen] = useState(false);
  // Once opened, the panel stays mounted: reopening is instant and a running answer is not cut off.
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [away, reveal] = useScrolledAway(useLocation().pathname);
  const button = useRef<HTMLButtonElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const moveFocus = useRef(false);
  const followed = useRef(false);
  const pill = variant === 'pill';

  const show = useCallback(() => {
    setMounted(true);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  /** On a phone the panel covers the page its link has just opened, so it makes room. The answer goes on behind. */
  const follow = useCallback(() => {
    if (!window.matchMedia?.('(max-width: 767.98px)')?.matches) return;
    followed.current = true;
    setOpen(false);
  }, []);
  /** A panel that crashed is thrown away, so the next opening starts clean. */
  const discard = useCallback(() => {
    setOpen(false);
    setMounted(false);
  }, []);

  const dismiss = (value: boolean) => {
    moveFocus.current = true;
    writeDismissed(value);
    reveal();
    setDismissed(value);
  };

  const state = open ? 'open' : dismissed ? 'dismissed' : away ? 'tucked' : 'shown';
  const offScreen = open || dismissed;
  const handleShown = dismissed && !open;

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
    if (wasOpen.current && !open) {
      reveal();
      // After a link, focus belongs to the new page (RouteFocus).
      if (!followed.current) (dismissed ? handle : button).current?.focus({ preventScroll: true });
      followed.current = false;
    }
    wasOpen.current = open;
  }, [open, dismissed, reveal]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (dismissed ? handle : button).current?.focus({ preventScroll: true });
  }, [dismissed]);

  return (
    <>
      {mounted && (
        <ErrorBoundary className="fixed bottom-4 right-4 z-50 w-[380px] max-w-[calc(100vw-32px)]" onClose={discard}>
          <Suspense fallback={<PanelLoading />}>
            <Panel role={getSession()?.role ?? null} open={open} onClose={close} onFollowLink={follow} />
          </Suspense>
        </ErrorBoundary>
      )}
      <aside
        data-ui="v2"
        data-slot="assistant-launcher"
        data-variant={variant}
        data-state={state}
        data-tucked={state === 'tucked'}
        inert={offScreen}
        style={{ visibility: offScreen ? 'hidden' : undefined }}
        // A tucked widget stays reachable by keyboard: focus brings it back on screen.
        onFocus={reveal}
        className={
          pill
            ? 'assistant-dock fixed bottom-4 right-4 z-40 md:bottom-8 md:right-8'
            : 'assistant-dock fixed bottom-4 right-4 z-40 w-[380px] max-w-[calc(100vw-32px)] md:bottom-10 md:right-10'
        }
      >
        <div className="assistant-dock-body">
          {pill ? (
            <div className="flex items-center rounded-full bg-night pr-1.5 text-white shadow-panel ring-1 ring-white/10 transition-transform duration-200 hover:-translate-y-0.5">
              <button
                ref={button}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={open}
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
            <div className="relative rounded-[22px] bg-night p-[18px] text-white shadow-panel">
              <button
                ref={button}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label={el.assistant.open}
                onClick={show}
                className="block w-full rounded-lg bg-transparent p-0 text-left text-white outline-none focus-visible:ring-[3px] focus-visible:ring-lime"
              >
                <span className="flex items-center gap-2.5 font-semibold">
                  <AuroraOrb state="idle" size={12} />
                  {el.assistant.title}
                </span>
                <span className="my-3 hidden text-sm leading-normal text-night-ink md:block">
                  {el.assistant.intro[getSession()?.role ?? 'CLIENT']}
                </span>
                <span className="hidden rounded-[14px] bg-night-2 px-3.5 py-3 text-sm text-night-ink-2 md:block">
                  {el.assistant.placeholder[getSession()?.role ?? 'CLIENT']}
                </span>
              </button>
              <button
                type="button"
                aria-label={el.assistant.dismiss}
                onClick={() => dismiss(true)}
                className={`absolute right-2.5 top-2.5 ${DISMISS}`}
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          )}
        </div>
      </aside>
      <aside
        data-ui="v2"
        data-slot="assistant-launcher"
        data-variant="handle"
        data-state={handleShown ? 'shown' : 'hidden'}
        inert={!handleShown}
        style={{ visibility: handleShown ? undefined : 'hidden' }}
        className="assistant-handle fixed bottom-6 right-0 z-40 md:bottom-10"
      >
        <button
          ref={handle}
          type="button"
          aria-label={el.assistant.restore}
          title={el.assistant.restore}
          onClick={() => dismiss(false)}
          className="flex items-center rounded-l-full bg-night py-3 pl-3 pr-2 text-white shadow-panel outline-none ring-1 ring-white/10 transition-[padding] duration-200 hover:pl-4 hover:pr-3 focus-visible:ring-[3px] focus-visible:ring-lime"
        >
          <AuroraOrb state="idle" size={20} />
        </button>
      </aside>
    </>
  );
}
