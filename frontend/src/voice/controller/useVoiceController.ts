/**
 * Runs voice mode inside the panel (§7, §8): opens and closes it, has new answers said and shown together, and
 * turns what is going on into the line of the bar. It reads the assistant and never writes to it, except for the
 * `stop` the panel itself has.
 */
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { getSession } from '@/lib/session';
import { cueFor } from '../earcons';
import { CONSENT_VERSION, readPrefs, savePrefs, type VoicePrefs } from '../prefs';
import { cardSpeech } from '../speech/cardSpeech';
import { renderSpeech } from '../speech/render';
import { ANNOUNCED, FAILURES, LINES } from '../strings';
import type { SpeakerErrorCode } from '../tts/answerSpeaker';
import type { VoiceLayerProps } from '../VoiceLayer';
import { createVoiceEngine } from './voiceEngine';
import { handlesEscape, VOICE_OFF, voiceReducer } from './voiceMachine';

const PANEL = '[data-slot="assistant-panel"]';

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
    }),
  );

  const asking = state.mode === 'arming';
  const open = state.mode !== 'off' && !asking;
  const speaking = state.audio === 'speaking';
  const busy = status === 'thinking' || status === 'streaming';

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
    engine.reveal.source(message.content);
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

  // The history list takes the place of the bar: without «Διακοπή» on the screen nothing may speak.
  useEffect(() => {
    if (!slots.bar) silence();
  }, [slots.bar, silence]);

  /* ---- opening and closing ---- */

  /** Where focus goes once the next render is on the screen. */
  const focusNext = useRef<'voice' | 'writing' | null>(null);
  const voiceButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === 'voice') voiceButton.current?.focus({ preventScroll: true });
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
    engine.unlock();
    dispatch({ type: 'LISTEN_ONLY' });
    focusNext.current = 'writing';
  };

  const decline = () => {
    dispatch({ type: 'DECLINE' });
    focusNext.current = 'voice';
  };

  const onVoice = () => {
    if (asking) {
      decline();
      return;
    }
    dispatch({ type: 'MIC' });
    // The microphone arrives in P5; until then a consent already given opens listening only.
    if (prefs.consent) listen();
  };

  const onListenOnly = () => {
    save({ ...prefs, consent: { version: CONSENT_VERSION, microphone: false }, speaker: true });
    listen();
  };

  const close = useCallback(() => {
    silence();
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
    dispatch({ type: 'CLOSE' });
  }, [engine, silence, open, prefs.speaker, state.listenOnly]);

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
      if (!handlesEscape(state)) return false;
      interrupt();
      dispatch({ type: 'ESCAPE' });
      return true;
    }),
  );

  /* ---- what the bar says, most urgent first (§8) ---- */

  const tool = busy ? messages[messages.length - 1]?.tools.find((t) => t.status === 'running') : undefined;
  let view: View = { line: interrupted ? LINES.interrupted : LINES.idle, announced: '' };
  if (failure) view = { line: FAILURES[failure], announced: FAILURES[failure] };
  else if (speaking) view = { line: LINES.speaking, announced: ANNOUNCED.speaking };
  else if (pending.some((c) => c.status === 'PENDING')) view = { line: LINES.card, announced: ANNOUNCED.card };
  else if (tool) view = { line: tool.title, announced: tool.title };
  else if (busy || preparing) view = { line: LINES.thinking, announced: ANNOUNCED.thinking };
  else if (!prefs.speaker) view = { line: LINES.muted, announced: ANNOUNCED.muted };

  return {
    enabled,
    asking,
    open,
    voiceButton,
    onVoice,
    onListenOnly,
    onDecline: decline,
    announced: view.announced,
    bar: {
      line: view.line,
      failed: failure !== null,
      speaker: prefs.speaker,
      onSpeaker,
      onInterrupt: speaking || preparing || status === 'thinking' ? onInterrupt : undefined,
      onRetry: failure === 'VOICE_BLOCKED' ? onRetry : undefined,
      onTextOnly,
    },
  };
}
