import { motion } from 'framer-motion';
import { ArrowLeft, ArrowUp, History, RotateCcw, Square, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Role } from '@/api/appTypes';
import { LoadingStatus } from '@/components/app/LoadingStatus';
import { useAssistant } from '@/hooks/useAssistant';
import el from '@/i18n/el';
import { loadVoiceLayer, VOICE_ENABLED } from '@/voice/flag';
import { ConversationList } from './ConversationList';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { AuroraOrb, type OrbState } from './AuroraOrb';
import { MessageList } from './MessageList';
import { Suggestions } from './Suggestions';

const iconBtn =
  'inline-flex size-9 items-center justify-center rounded-full bg-transparent text-night-ink outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-[3px] focus-visible:ring-lime';

/** Staggered entrance for the empty state: one orchestrated moment when the panel opens. */
function Rise({
  i,
  reduced,
  children,
  className,
}: {
  i: number;
  reduced: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: 0.14 + i * 0.07 }}
    >
      {children}
    </motion.div>
  );
}

// Null when the build flag is off; the voice chunk is then never emitted.
const VoiceLayer = loadVoiceLayer ? lazy(loadVoiceLayer) : null;

const TABBABLE =
  'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Wraps Tab around the panel: focus that left it would sit hidden behind it, out of reach of Esc. */
function keepTabInside(e: KeyboardEvent<HTMLElement>) {
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>(TABBABLE)];
  const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
  // The dialog itself holds focus on touch screens.
  if (document.activeElement !== edge && document.activeElement !== e.currentTarget) return;
  e.preventDefault();
  (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
}

/**
 * The chat panel. Loaded lazily by the launcher, so none of it ships in the initial bundle. After the first
 * opening it stays mounted and `open` only shows or hides it. The motion is a CSS transition (app.css), which keeps
 * running while the history renders.
 */
export default function AssistantPanel({
  role,
  open = true,
  onClose,
  onFollowLink,
}: {
  role: Role | null;
  open?: boolean;
  onClose: () => void;
  /** A link of the panel opened a page in this tab. Not called while voice is open: it lives in the panel. */
  onFollowLink?: () => void;
}) {
  const a = useAssistant();
  const reduced = usePrefersReducedMotion();
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const signIn = useRef<HTMLAnchorElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'chat' | 'list'>('chat');
  const listing = view === 'list' && !!role;
  const busy = a.status === 'thinking' || a.status === 'streaming';
  // Voice slots and the Escape hook; unused while the build flag is off.
  const [voiceBar, setVoiceBar] = useState<HTMLElement | null>(null);
  const [voiceMic, setVoiceMic] = useState<HTMLElement | null>(null);
  const voiceEscape = useRef<(() => boolean) | null>(null);

  useEffect(() => {
    if (!open) return;
    // On a touch screen a focused text box raises the keyboard, which resizes the panel while it is opening.
    const touch = window.matchMedia?.('(pointer: coarse)')?.matches;
    // Guests have no message box; focus must still land inside the panel so Esc reaches it.
    const target = touch ? dialog.current : (input.current ?? signIn.current ?? dialog.current);
    target?.focus({ preventScroll: true });
  }, [open, role]);

  const orb: OrbState =
    a.status === 'error'
      ? 'error'
      : a.status === 'thinking'
        ? 'thinking'
        : a.status === 'streaming'
          ? 'typing'
          : 'idle';

  const submit = () => {
    if (!text.trim() || busy) return;
    a.send(text);
    setText('');
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const empty = a.messages.length === 0;
  const openList = () => {
    setView('list');
    void a.refreshConversations();
  };
  const backToChat = () => {
    setView('chat');
    input.current?.focus();
  };
  return (
    <div
      ref={dialog}
      data-ui="v2"
      data-slot="assistant-panel"
      data-state={open ? 'open' : 'closed'}
      inert={!open}
      style={{ visibility: open ? undefined : 'hidden' }}
      tabIndex={-1}
      role="dialog"
      aria-label={el.assistant.title}
      onClick={(e) => {
        // The router prevents the default only when it navigates itself: not for new tabs or external links.
        if (!e.defaultPrevented || !(e.target as Element).closest('a[href]')) return;
        if (VOICE_ENABLED && voiceBar?.childElementCount) return;
        onFollowLink?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Tab') keepTabInside(e);
        if (e.key === 'Escape') {
          e.stopPropagation();
          // Voice goes first: Esc stops speech or cancels a recording before it closes anything.
          if (VOICE_ENABLED && voiceEscape.current?.()) return;
          if (listing) backToChat();
          else onClose();
        }
      }}
      className="assistant-panel outline-none fixed inset-x-3 bottom-3 z-40 flex h-[min(620px,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-[22px] bg-night text-white shadow-panel ring-1 ring-white/10 [color-scheme:dark] md:inset-x-auto md:bottom-8 md:right-8 md:h-[min(620px,calc(100dvh-4rem))] md:w-[400px]"
    >
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-white/10 pl-5 pr-3">
        <AuroraOrb state={orb} size={30} />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 className="truncate font-display text-[15px] font-bold">{el.assistant.title}</h2>
          {role && (
            <p className="mt-0.5 text-xs leading-tight text-night-ink-2">
              {el.assistant.signedInAs(el.app.roles[role])}
            </p>
          )}
        </div>
        {role && (
          <button
            type="button"
            onClick={listing ? backToChat : openList}
            aria-label={listing ? el.assistant.history.back : el.assistant.history.open}
            title={listing ? el.assistant.history.back : el.assistant.history.open}
            className={iconBtn}
          >
            {listing ? (
              <ArrowLeft aria-hidden="true" className="size-4" />
            ) : (
              <History aria-hidden="true" className="size-4" />
            )}
          </button>
        )}
        {!empty && !listing && (
          <button
            type="button"
            onClick={a.newConversation}
            aria-label={el.assistant.newChat}
            title={el.assistant.newChat}
            className={iconBtn}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
          </button>
        )}
        <button type="button" onClick={onClose} aria-label={el.assistant.close} className={iconBtn}>
          <X aria-hidden="true" className="size-[18px]" />
        </button>
      </header>

      {/* A long answer has nothing focusable in it, so the scroll area takes focus itself for keyboard scrolling. */}
      <div
        tabIndex={role && !listing && !empty ? 0 : undefined}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-5 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-lime"
      >
        {listing ? (
          <>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">{el.assistant.history.title}</h3>
              <button
                type="button"
                onClick={() => {
                  a.newConversation();
                  backToChat();
                }}
                className="rounded-full bg-lime px-3 py-1.5 text-xs font-semibold text-on-lime outline-none focus-visible:ring-[3px] focus-visible:ring-lime"
              >
                {el.assistant.history.new}
              </button>
            </div>
            <ConversationList
              conversations={a.conversations}
              loading={a.loadingHistory}
              activeId={a.conversationId}
              onOpen={(id) => {
                void a.openConversation(id);
                backToChat();
              }}
              onDelete={a.removeConversation}
            />
          </>
        ) : !role ? (
          <div className="my-auto">
            <Rise i={0} reduced={reduced}>
              <AuroraOrb state="idle" size={44} />
            </Rise>
            <Rise i={1} reduced={reduced} className="mt-5">
              <p className="max-w-[28ch] font-display text-xl font-bold leading-snug">{el.assistant.login.text}</p>
            </Rise>
            <Rise i={2} reduced={reduced} className="mt-5">
              <Link
                ref={signIn}
                to="/login"
                className="inline-flex items-center rounded-full bg-lime px-5 py-2.5 text-sm font-semibold text-on-lime outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-lime active:scale-[0.98]"
              >
                {el.assistant.login.cta}
              </Link>
            </Rise>
          </div>
        ) : empty && a.loadingHistory ? (
          // Nothing visible: the introduction would only flash before the conversation replaces it.
          <LoadingStatus>{null}</LoadingStatus>
        ) : empty ? (
          <div className="flex min-h-full flex-col justify-between gap-6">
            <div>
              <Rise i={0} reduced={reduced}>
                <AuroraOrb state="idle" size={44} />
              </Rise>
              <Rise i={1} reduced={reduced} className="mt-5">
                <p className="max-w-[30ch] font-display text-xl font-bold leading-snug">{el.assistant.intro[role]}</p>
              </Rise>
            </div>
            <Rise i={2} reduced={reduced}>
              <Suggestions role={role} onPick={a.send} />
            </Rise>
          </div>
        ) : (
          <MessageList
            messages={a.messages}
            pending={a.pending}
            thinking={busy}
            role={role}
            onDecide={a.confirm}
            reduced={reduced}
          />
        )}
        {a.error && (
          <div
            role="alert"
            className="mt-4 rounded-[14px] bg-night-2 p-3.5 text-sm leading-normal text-night-ink ring-1 ring-brand/40"
          >
            <p>{a.error.message}</p>
            {a.error.kind === 'session' ? (
              <Link to="/login" className="mt-2 inline-block font-semibold text-lime underline underline-offset-2">
                {el.assistant.login.cta}
              </Link>
            ) : (
              a.canRetry && (
                <button
                  type="button"
                  onClick={a.retry}
                  className="mt-2 rounded bg-transparent p-0 font-semibold text-lime underline underline-offset-2 outline-none focus-visible:ring-[3px] focus-visible:ring-lime"
                >
                  {el.assistant.retry}
                </button>
              )
            )}
          </div>
        )}
      </div>

      {VOICE_ENABLED && role && !listing && <div ref={setVoiceBar} data-voice-slot="bar" />}
      {role && !listing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="shrink-0 border-t border-white/10 px-4 pb-3 pt-3"
        >
          <div className="flex items-end gap-2 rounded-[16px] bg-night-2 py-1.5 pl-4 pr-1.5 ring-1 ring-transparent transition-shadow focus-within:ring-lime">
            <label className="sr-only" htmlFor="assistant-input">
              {el.assistant.inputLabel}
            </label>
            <textarea
              id="assistant-input"
              ref={input}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={el.assistant.placeholder[role ?? 'CLIENT']}
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm leading-normal text-white outline-none [field-sizing:content] placeholder:text-night-ink-2"
            />
            {VOICE_ENABLED && <span ref={setVoiceMic} data-voice-slot="mic" />}
            {busy ? (
              <button
                type="button"
                onClick={a.stop}
                aria-label={el.assistant.stop}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white outline-none transition-transform focus-visible:ring-[3px] focus-visible:ring-lime active:scale-95"
              >
                <Square aria-hidden="true" className="size-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!text.trim()}
                aria-label={el.assistant.send}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-lime text-on-lime outline-none transition-[background-color,color,box-shadow,scale] focus-visible:ring-[3px] focus-visible:ring-lime enabled:hover:scale-105 enabled:active:scale-95 disabled:bg-white/10 disabled:text-night-ink-2"
              >
                <ArrowUp aria-hidden="true" className="size-[18px]" strokeWidth={2.5} />
              </button>
            )}
          </div>
          <p className="mt-2 text-center text-xs text-night-ink-2">{el.assistant.keyHint}</p>
        </form>
      )}
      {VOICE_ENABLED && VoiceLayer && role && (
        <Suspense fallback={null}>
          <VoiceLayer
            assistant={Object.freeze({
              messages: a.messages,
              status: a.status,
              pending: a.pending,
              send: a.send,
              stop: a.stop,
            })}
            composer={{
              appendText: (more) => setText((typed) => [typed.trimEnd(), more].filter(Boolean).join(' ')),
              focus: () => input.current?.focus(),
            }}
            registerEscape={(fn) => {
              voiceEscape.current = fn;
            }}
            slots={{ bar: voiceBar, mic: voiceMic }}
          />
        </Suspense>
      )}
    </div>
  );
}
