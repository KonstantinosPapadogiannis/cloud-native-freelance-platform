/** The parts of the voice layer that live outside React, joined once for as long as the panel is mounted. */
import { createVoiceApi } from '../api/voiceApi';
import { createEarcons, type Cue } from '../earcons';
import { createHaptics } from '../haptics';
import { MicError, openMic } from '../stt/micCapture';
import { openSttSession } from '../stt/scribeClient';
import { createScrollFollow } from '../sync/scrollFollow';
import { createTextReveal } from '../sync/textReveal';
import { createAnswerSpeaker, type AnswerSpeaker, type SpeakerErrorCode } from '../tts/answerSpeaker';
import { createAudioQueue } from '../tts/audioQueue';

/** The closing sound and its room, before the AudioContext goes. */
const CLOSING_MS = 1200;

export type VoiceEngine = ReturnType<typeof createVoiceEngine>;

export function createVoiceEngine(events: {
  onStart(): void;
  onEnd(): void;
  onError(code: SpeakerErrorCode): void;
  /** The user scrolled away from the line being said, or is back on it. */
  onDetach(detached: boolean): void;
}) {
  const api = createVoiceApi();
  const queue = createAudioQueue({ onBlocked: () => speaker.blocked() });
  const speaker: AnswerSpeaker = createAnswerSpeaker({
    api,
    queue,
    onStart: events.onStart,
    onEnd: events.onEnd,
    // A voice that failed leaves nothing waiting: all of the answer shows at once (§8).
    onError(code) {
      reveal.showAll();
      events.onError(code);
    },
  });
  const earcons = createEarcons(() => queue.context());
  const haptics = createHaptics();
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scroll = createScrollFollow({ reducedMotion, onDetach: events.onDetach });
  const reveal = createTextReveal({ reducedMotion, follower: scroll });

  /** Stops the voice, and with it the waiting of the text. */
  function silence() {
    speaker.stop();
    reveal.showAll();
  }

  return {
    config: () => api.config(),
    /** Only inside a press: browsers start sound nowhere else. */
    unlock: () => void queue.unlock(),
    speaker,
    reveal,
    /** Takes the screen back to the line being said. */
    attach: () => scroll.attach(),
    silence,
    haptics,
    /** Plays a sound and returns the seconds microphone audio has to wait for it. */
    cue: (cue: Cue | null) => (cue ? earcons.play(cue) : 0),
    /** In the context `unlock` made: call it in the same press. */
    mic(onFrame: (frame: Int16Array) => void, signal: AbortSignal) {
      const context = queue.context();
      return context ? openMic({ context, onFrame, signal }) : Promise.reject(new MicError('unavailable'));
    },
    stt: (onPartial: (text: string) => void) => openSttSession({ api, onPartial }),
    close(cue: Cue | null) {
      silence();
      scroll.dispose();
      if (cue) earcons.play(cue);
      haptics.dispose();
      queue.close(cue ? CLOSING_MS : undefined);
    },
  };
}
