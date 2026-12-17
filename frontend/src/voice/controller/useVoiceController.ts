/**
 * Runs voice mode inside the panel (§7, §8): opens and closes it, has new answers said and shown together, turns
 * a spoken turn into a question, and what is going on into the line of the bar. It reads the assistant and writes
 * to it only what the panel itself can: `send` with the same text the keyboard would give, and `stop`.
 */
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { getSession } from '@/lib/session';
import { cueFor } from '../earcons';
import { CONSENT_VERSION, readPrefs, savePrefs, type VoicePrefs } from '../prefs';
import { cardSpeech } from '../speech/cardSpeech';
import { renderSpeech } from '../speech/render';
import { MicError, type MicCapture } from '../stt/micCapture';
import type { SttSession } from '../stt/scribeClient';
import { gate, gateNotice, type Transcript } from '../stt/transcriptGate';
import { ANNOUNCED, FAILURES, LINES, sttFailure, UI } from '../strings';
import type { SpeakerErrorCode } from '../tts/answerSpeaker';
import type { VoiceLayerProps } from '../VoiceLayer';
import { createVoiceEngine } from './voiceEngine';
import { handlesEscape, suggestTextOnly, VOICE_OFF, voiceReducer } from './voiceMachine';

const PANEL = '[data-slot="assistant-panel"]';

type Assistant = VoiceLayerProps['assistant'];

/** How many elements MessageList puts after the text of an answer: its records, its sources, its cards. */
function trailOf(m: Assistant['messages'][number], pending: Assistant['pending']) {
  const records = m.tools.some((t) => (t.entities ?? []).length > 0) ? 1 : 0;
  const sources = m.citations?.length ? 1 : 0;
  return records + sources + pending.filter((p) => p.messageId === m.id).length;
}
/** Partial text reaches the bar at most ten times a second (§8). */
const PARTIAL_MS = 100;
/** §4: after three failed turns in a row, the microphone rests for a minute. */
const BREAKER_FAILURES = 3;
const BREAKER_MS = 60_000;

type Turn = { ctrl: AbortController; capture: MicCapture | null; session: SttSession | null; holdUntil: number };

const micSupported = () =>
  typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof AudioWorkletNode !== 'undefined';

type View = { line: string; announced: string };

export function useVoiceController({ assistant, composer, registerEscape, slots }: VoiceLayerProps) {
  const { messages, status, pending } = assistant;
  const [user] = useState(() => getSession()?.username ?? '');
  const [state, dispatch] = useReducer(voiceReducer, VOICE_OFF);
  const [prefs, setPrefs] = useState<VoicePrefs>(() => readPrefs(user));
  const [enabled, setEnabled] = useState(false);
  const [failure, setFailure] = useState<SpeakerErrorCode | null>(null);
  /** An answer is on its way to the speaker and nothing of it is heard yet. */
  const [preparing, setPreparing] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  /** The user scrolled away from the line being said. */
  const [detached, setDetached] = useState(false);
  const [engine] = useState(() =>
    createVoiceEngine({
      onStart() {
        setPreparing(false);
        dispatch({ type: 'AUDIO_START' });
      },
      onEnd: () => dispatch({ type: 'AUDIO_END' }),
      onError(code) {
        setPreparing(false);
        setFailure(code);
      },
      onDetach: setDetached,
    }),
  );

  /** The microphone is opening for a turn; the other way into `arming` is the consent card. */
  const [starting, setStarting] = useState(false);
  const [partial, setPartial] = useState('');
  /** A fixed phrase about the last turn (§6), shown until the next one. */
  const [notice, setNotice] = useState<string | null>(null);
  /** The consent card was asked for again from listening only: declining it goes back there. */
  const reasking = useRef(false);

  const asking = state.mode === 'arming' && !starting;
  const open = state.mode !== 'off' && !asking;
  const speaking = state.audio === 'speaking';
  const busy = status === 'thinking' || status === 'streaming';
  const capturing = starting || state.mode === 'listening' || state.mode === 'finalizing';
  const micOn = open && !state.listenOnly && prefs.consent?.microphone === true;

  /** What the callbacks of a turn read when it settles, renders later than they were made. */
  const live = useRef({ assistant, busy, prefs, pending });
  live.current = { assistant, busy, prefs, pending };

  useEffect(() => {
    let mounted = true;
    void engine.config().then((config) => mounted && setEnabled(config.enabled));
    return () => {
      mounted = false;
      engine.close(null);
    };
  }, [engine]);

  /* ---- answers ---- */

  /** Last answer that has been on the screen. Only answers that come after voice opened are spoken. */
  const seen = useRef<string | null>(null);
  /** The answer the speaker has. */
  const spoken = useRef<string | null>(null);

  const silence = useCallback(() => {
    spoken.current = null;
    engine.silence();
    setPreparing(false);
  }, [engine]);

  // Before paint, so the first words of an answer are not seen ahead of their voice.
  useLayoutEffect(() => {
    const index = messages.length - 1;
    const last = messages[index];
    if (last?.role === 'assistant' && last.id !== seen.current) {
      seen.current = last.id;
      if (busy && open) {
        silence();
        setInterrupted(false);
        setNotice(null);
        if (prefs.speaker && engine.speaker.available()) {
          spoken.current = last.id;
          setFailure(null);
          setPreparing(true);
          engine.speaker.begin();
          const log = slots.bar?.closest(PANEL)?.querySelector('[role="log"]');
          if (log) engine.reveal.follow({ log, index, progress: engine.speaker.progress });
        }
      }
    }
    if (!spoken.current) return;
    const message = messages.find((m) => m.id === spoken.current);
    if (!message) {
      silence(); // another conversation
      return;
    }
    const whole = status === 'idle';
    engine.reveal.source(message.content, trailOf(message, pending));
    engine.speaker.update({
      // After a failed answer the last sentence may be cut short: only whole sentences are said.
      ...renderSpeech(message.content, { citations: whole ? (message.citations?.length ?? 0) : 0, final: whole }),
      ...(whole ? null : { notices: [] }),
      cards: whole
        ? pending.filter((c) => c.messageId === message.id && c.status === 'PENDING').map(cardSpeech)
        : [],
      final: !busy,
    });
    if (!busy && engine.speaker.progress().rest) setPreparing(false); // nothing in it to say
  }, [messages, status, pending, busy, open, prefs.speaker, slots.bar, engine, silence]);

  /* ---- a spoken turn (§4, §6) ---- */

  const turn = useRef<Turn | null>(null);
  const shown = useRef({ at: 0, text: '', timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const breaker = useRef({ failures: 0, until: 0 });

  const showPartial = (text: string) => {
    const s = shown.current;
    s.text = text;
    if (s.timer) return;
    s.timer = setTimeout(
      () => {
        s.timer = undefined;
        s.at = performance.now();
        setPartial(s.text);
      },
      Math.max(0, s.at + PARTIAL_MS - performance.now()),
    );
  };

  /** Lets the microphone and the socket go. The caller tells the machine. */
  const endTurn = useCallback(() => {
    const t = turn.current;
    if (!t) return;
    turn.current = null;
    t.ctrl.abort();
    t.capture?.stop();
    t.session?.cancel();
    clearTimeout(shown.current.timer);
    shown.current.timer = undefined;
    setStarting(false);
    setPartial('');
  }, []);

  const cancelTurn = useCallback(() => {
    endTurn();
    dispatch({ type: 'CANCEL' });
  }, [endTurn]);

  /** A fixed phrase in the bar, and in the voice too when the speaker is on. */
  const tell = (text: string) => {
    setNotice(text);
    const { prefs: p } = live.current;
    if (!p.speaker || !engine.speaker.available()) return;
    engine.speaker.begin();
    engine.speaker.update({ segments: [], notices: [text], cards: [], final: true });
  };

  /** The same text the keyboard would send. An answer still coming is stopped first (§4, barge-in). */
  const outbox = useRef<string | null>(null);
  useEffect(() => {
    if (outbox.current === null || busy) return;
    const text = outbox.current;
    outbox.current = null;
    assistant.send(text);
  });
  const deliver = (text: string) => {
    const { assistant: a, busy: b } = live.current;
    if (!b) {
      a.send(text);
      return;
    }
    outbox.current = text;
    a.stop();
  };

  const settled = (t: Turn, result: Transcript | null) => {
    if (turn.current !== t) return;
    endTurn();
    if (!result) {
      dispatch({ type: 'CANCEL' });
      return;
    }
    const { prefs: p, pending: cards } = live.current;
    const waiting = cards.some((c) => c.status === 'PENDING');
    let verdict = gate(result, { pending: waiting });
    const note = gateNotice(verdict);
    if (verdict === 'send' && p.alwaysReview) verdict = 'review';
    breaker.current.failures = 0;
    dispatch({ type: 'END_SPEECH' });
    dispatch({ type: 'COMMITTED', verdict });
    if (verdict === 'send') deliver(result.text);
    else if (verdict === 'review') {
      composer.appendText(result.text);
      focusNext.current = 'composer';
    } else if (verdict === 'confirm-hint') focusNext.current = 'card';
    if (note) tell(note);
  };

  const failed = (t: Turn, code: string) => {
    if (turn.current !== t) return;
    endTurn();
    const b = breaker.current;
    if (++b.failures >= BREAKER_FAILURES) b.until = Date.now() + BREAKER_MS;
    dispatch({ type: 'FAIL', code });
  };

  /** Inside the press: the sound, the pulse and the AudioContext are allowed only there. */
  const startTurn = () => {
    setNotice(null);
    setInterrupted(false);
    setFailure(null);
    if (Date.now() < breaker.current.until) {
      setNotice(sttFailure('VOICE_UNAVAILABLE'));
      return;
    }
    silence(); // barge-in: the assistant's voice stops first
    engine.unlock();
    engine.haptics.pulse('start');
    dispatch({ type: 'MIC' });
    setStarting(true);
    const t: Turn = { ctrl: new AbortController(), capture: null, session: null, holdUntil: Infinity };
    turn.current = t;
    engine
      .mic((frame) => {
        if (performance.now() >= t.holdUntil) t.session?.push(frame);
      }, t.ctrl.signal)
      .then(
        (capture) => {
          if (turn.current !== t) {
            capture.stop();
            return;
          }
          t.capture = capture;
          t.session = engine.stt(showPartial);
          t.session.done.then(
            (result) => settled(t, result),
            (error: unknown) => failed(t, error instanceof Error && 'code' in error ? String(error.code) : 'VOICE_UNAVAILABLE'),
          );
          setStarting(false);
          dispatch({ type: 'ARMED' });
          // Microphone audio leaves only once the start sound is over, so the STT does not hear it.
          const { prefs: p } = live.current;
          const wait = engine.cue(cueFor({ event: 'mic-open', speaker: p.speaker, speaking: false, listenOnly: false }));
          t.holdUntil = performance.now() + wait * 1000;
        },
        (error: unknown) => {
          if (turn.current !== t) return;
          if (error instanceof MicError && error.reason === 'denied') {
            endTurn();
            const { prefs: p } = live.current;
            save({ ...p, consent: { version: CONSENT_VERSION, microphone: false } });
            dispatch({ type: 'LISTEN_ONLY' });
            setNotice(LINES.micDenied);
            focusNext.current = 'writing';
          } else failed(t, 'MIC_UNAVAILABLE');
        },
      );
  };

  const endSpeech = () => {
    const t = turn.current;
    if (!t?.session) return;
    t.capture?.stop(); // the microphone closes as soon as the user is done
    t.session.finish();
    dispatch({ type: 'END_SPEECH' });
  };

  // The history list takes the place of the bar: without «Διακοπή» on the screen nothing may speak or listen.
  useEffect(() => {
    if (slots.bar) return;
    silence();
    cancelTurn();
  }, [slots.bar, silence, cancelTurn]);

  // A hidden tab or a closed screen takes the microphone away (§8).
  useEffect(() => {
    const away = () => document.visibilityState === 'hidden' && cancelTurn();
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, [cancelTurn]);

  useEffect(() => () => endTurn(), [endTurn]);

  /* ---- opening and closing ---- */

  /** Where focus goes once the next render is on the screen. */
  const focusNext = useRef<'voice' | 'writing' | 'composer' | 'card' | null>(null);
  const voiceButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === 'voice') voiceButton.current?.focus({ preventScroll: true });
    else if (target === 'composer') composer.focus();
    else if (target === 'card') {
      const cards = slots.bar?.closest(PANEL)?.querySelectorAll('[role="log"] section');
      // The card, not one of its buttons: a second Enter or Space must not decide it.
      const card = cards?.[cards.length - 1] as HTMLElement | undefined;
      if (card) card.tabIndex = -1;
      card?.focus();
    }
    // On a touch screen the text box would raise the keyboard; the speaker is the control just turned on.
    else if (window.matchMedia('(pointer: coarse)').matches) {
      slots.bar?.querySelector<HTMLElement>('[aria-pressed]')?.focus({ preventScroll: true });
    } else composer.focus();
  });

  const save = (next: VoicePrefs) => {
    setPrefs(next);
    savePrefs(user, next);
  };

  const listen = () => {
    reasking.current = false;
    engine.unlock();
    dispatch({ type: 'LISTEN_ONLY' });
    focusNext.current = 'writing';
  };

  const decline = () => {
    if (reasking.current) {
      reasking.current = false;
      dispatch({ type: 'LISTEN_ONLY' });
      focusNext.current = 'voice';
      return;
    }
    dispatch({ type: 'DECLINE' });
    focusNext.current = 'voice';
  };

  const onVoice = () => {
    if (asking) decline();
    else if (state.mode === 'listening') endSpeech();
    else if (capturing) cancelTurn();
    else if (open && state.listenOnly) {
      silence();
      reasking.current = true;
      dispatch({ type: 'MIC' });
    } else if (open || prefs.consent?.microphone) startTurn();
    else {
      dispatch({ type: 'MIC' });
      if (prefs.consent) listen();
    }
  };

  const onMicrophone = () => {
    reasking.current = false;
    save({ ...prefs, consent: { version: CONSENT_VERSION, microphone: true }, speaker: true });
    startTurn();
  };

  const onListenOnly = () => {
    save({ ...prefs, consent: { version: CONSENT_VERSION, microphone: false }, speaker: true });
    listen();
  };

  const close = useCallback(() => {
    reasking.current = false;
    endTurn();
    silence();
    if (open) engine.haptics.pulse('stop');
    engine.close(
      open
        ? cueFor({
            event: 'voice-closed',
            speaker: prefs.speaker,
            speaking: false, // it was just stopped
            listenOnly: state.listenOnly,
          })
        : null,
    );
    setFailure(null);
    setInterrupted(false);
    setNotice(null);
    dispatch({ type: 'CLOSE' });
  }, [engine, endTurn, silence, open, prefs.speaker, state.listenOnly]);

  const onTextOnly = () => {
    close();
    focusNext.current = 'voice';
  };

  // The panel stays mounted when it closes, so its state is what tells. The bar is gone while the history shows.
  const panel = useRef<Element | null>(null);
  useEffect(() => {
    if (slots.bar) panel.current = slots.bar.closest(PANEL);
  }, [slots.bar]);
  useEffect(() => {
    const element = panel.current;
    if (!element || state.mode === 'off') return;
    const observer = new MutationObserver(() => {
      if (element.getAttribute('data-state') === 'closed') close();
    });
    observer.observe(element, { attributes: true, attributeFilter: ['data-state'] });
    return () => observer.disconnect();
  }, [state.mode, close]);

  /* ---- while open ---- */

  const onSpeaker = () => {
    if (prefs.speaker) silence();
    else engine.unlock();
    save({ ...prefs, speaker: !prefs.speaker });
  };

  const interrupt = () => {
    silence();
    setInterrupted(true);
  };

  const onInterrupt = () => {
    // Nothing written yet: there is no text to keep, so the question itself is dropped.
    if (status === 'thinking') assistant.stop();
    interrupt();
  };

  const onRetry = () => {
    engine.unlock();
    setFailure(null);
  };

  useEffect(() =>
    registerEscape(() => {
      if (asking) {
        decline();
        return true;
      }
      if (!handlesEscape(state) && !capturing) return false;
      if (capturing) endTurn();
      else interrupt();
      dispatch({ type: 'ESCAPE' });
      return true;
    }),
  );

  /* ---- what the bar says, most urgent first (§8) ---- */

  const tool = busy ? messages[messages.length - 1]?.tools.find((t) => t.status === 'running') : undefined;
  const sttError = state.mode === 'error' ? sttFailure(state.error ?? '') : null;
  /** The bar says that the microphone hears: only then does its dot show. */
  const hearing = !sttError && !failure && !starting && state.mode === 'listening';
  let view: View = { line: interrupted ? LINES.interrupted : LINES.idle, announced: '' };
  if (sttError) view = { line: sttError, announced: sttError };
  else if (failure) view = { line: FAILURES[failure], announced: FAILURES[failure] };
  else if (starting) view = { line: LINES.arming, announced: '' };
  else if (hearing) view = { line: partial || LINES.listening, announced: ANNOUNCED.listening };
  else if (state.mode === 'finalizing') view = { line: partial || LINES.transcribing, announced: ANNOUNCED.transcribing };
  else if (notice) view = { line: notice, announced: notice };
  else if (speaking) view = { line: LINES.speaking, announced: ANNOUNCED.speaking };
  else if (pending.some((c) => c.status === 'PENDING')) view = { line: LINES.card, announced: ANNOUNCED.card };
  else if (tool) view = { line: tool.title, announced: tool.title };
  else if (busy || preparing) view = { line: LINES.thinking, announced: ANNOUNCED.thinking };
  else if (!prefs.speaker) view = { line: LINES.muted, announced: ANNOUNCED.muted };

  /** Listening only, on a device that has a microphone: the button asks for it again. */
  const reask = open && state.listenOnly && micSupported();

  return {
    enabled,
    asking,
    open,
    voiceButton,
    /** The microphone of the composer, while voice is closed or can listen. */
    mic:
      !open || micOn || reask
        ? {
            label: !open ? UI.open : reask ? UI.microphone : state.mode === 'listening' ? UI.endSpeech : capturing ? UI.cancel : UI.speak,
            listening: state.mode === 'listening',
          }
        : null,
    onVoice,
    onMicrophone: micSupported() ? onMicrophone : undefined,
    onListenOnly,
    onDecline: decline,
    announced: view.announced,
    bar: {
      line: view.line,
      listening: hearing,
      onFollow: detached ? engine.attach : undefined,
      failed: sttError !== null || failure !== null,
      speaker: prefs.speaker,
      onSpeaker,
      onInterrupt: !capturing && (speaking || preparing || status === 'thinking') ? onInterrupt : undefined,
      onCancel: capturing ? cancelTurn : undefined,
      onRetry: sttError
        ? suggestTextOnly(state) || state.error === 'VOICE_BUDGET'
          ? undefined
          : startTurn : failure === 'VOICE_BLOCKED' ? onRetry : undefined,
      onTextOnly,
    },
  };
}
