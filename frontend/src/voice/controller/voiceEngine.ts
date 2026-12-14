/** The parts of the voice layer that live outside React, joined once for as long as the panel is mounted. */
import { createVoiceApi } from '../api/voiceApi';
import { createEarcons, type Cue } from '../earcons';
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
}) {
  const api = createVoiceApi();
  const queue = createAudioQueue({ onBlocked: () => speaker.blocked() });
  const speaker: AnswerSpeaker = createAnswerSpeaker({ api, queue, ...events });
  const earcons = createEarcons(() => queue.context());
  const reveal = createTextReveal({
    reducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });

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
    silence,
    close(cue: Cue | null) {
      silence();
      if (cue) earcons.play(cue);
      queue.close(cue ? CLOSING_MS : undefined);
    },
  };
}
