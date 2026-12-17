/**
 * The voice state machine of §8, as a pure reducer: no audio, microphone or network here. The controller
 * runs the side effects and reports what happened as events. An event that does not fit the current state
 * changes nothing.
 */
import type { GateVerdict } from '../stt/transcriptGate';

export type VoiceMode = 'off' | 'arming' | 'idle' | 'listening' | 'finalizing' | 'review' | 'error';

export type VoiceState = {
  mode: VoiceMode;
  /** The assistant's voice, which runs beside the microphone states. */
  audio: 'silent' | 'speaking';
  /** The microphone was refused, or the user chose to only hear answers. */
  listenOnly: boolean;
  /** STT failures in a row; two suggest «Μόνο κείμενο» (§8). */
  sttFailures: number;
  error?: string;
};

export type VoiceEvent =
  | { type: 'MIC' }
  | { type: 'ARMED' }
  | { type: 'LISTEN_ONLY' }
  | { type: 'DECLINE' }
  | { type: 'END_SPEECH' }
  | { type: 'CANCEL' }
  | { type: 'COMMITTED'; verdict: GateVerdict }
  | { type: 'FAIL'; code: string }
  | { type: 'ERROR_SHOWN' }
  | { type: 'REVIEWED' }
  | { type: 'AUDIO_START' }
  | { type: 'AUDIO_END' }
  | { type: 'ESCAPE' }
  | { type: 'CLOSE' };

/** Voice mode always starts closed. */
export const VOICE_OFF: VoiceState = { mode: 'off', audio: 'silent', listenOnly: false, sttFailures: 0 };

const CAN_ARM: readonly VoiceMode[] = ['off', 'idle', 'review', 'error'];
const CAPTURING: readonly VoiceMode[] = ['arming', 'listening', 'finalizing'];
const CAN_SPEAK: readonly VoiceMode[] = ['idle', 'review', 'error'];

const settle = (state: VoiceState, mode: VoiceMode): VoiceState => ({ ...state, mode, error: undefined });

export function voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState {
  const { mode } = state;
  switch (event.type) {
    case 'MIC':
      // Barge-in: the microphone stops the assistant's voice first.
      return CAN_ARM.includes(mode) ? { ...settle(state, 'arming'), audio: 'silent' } : state;
    case 'ARMED':
      return mode === 'arming' ? { ...state, mode: 'listening', listenOnly: false } : state;
    case 'LISTEN_ONLY':
      return mode === 'arming' ? { ...state, mode: 'idle', listenOnly: true } : state;
    case 'DECLINE':
      return mode === 'arming' ? VOICE_OFF : state;
    case 'END_SPEECH':
      return mode === 'listening' ? { ...state, mode: 'finalizing' } : state;
    case 'CANCEL':
      return CAPTURING.includes(mode) ? settle(state, 'idle') : state;
    case 'COMMITTED': {
      if (mode !== 'finalizing') return state;
      const next = settle(state, event.verdict === 'review' ? 'review' : 'idle');
      return event.verdict === 'drop' ? next : { ...next, sttFailures: 0 };
    }
    case 'FAIL':
      return CAPTURING.includes(mode)
        ? { ...state, mode: 'error', error: event.code, sttFailures: state.sttFailures + 1 }
        : state;
    case 'ERROR_SHOWN':
      return mode === 'error' ? settle(state, 'idle') : state;
    case 'REVIEWED':
      return mode === 'review' ? { ...state, mode: 'idle' } : state;
    case 'AUDIO_START':
      return CAN_SPEAK.includes(mode) ? { ...state, audio: 'speaking' } : state;
    case 'AUDIO_END':
      return state.audio === 'speaking' ? { ...state, audio: 'silent' } : state;
    case 'ESCAPE':
      if (state.audio === 'speaking') return { ...state, audio: 'silent' };
      return CAPTURING.includes(mode) || mode === 'error' ? settle(state, 'idle') : state;
    case 'CLOSE':
      return VOICE_OFF;
  }
}

/** Whether the first Esc belongs to the voice. When it does not, Esc closes the panel as before. */
export function handlesEscape(state: VoiceState): boolean {
  return state.audio === 'speaking' || CAPTURING.includes(state.mode) || state.mode === 'error';
}

export function suggestTextOnly(state: VoiceState): boolean {
  return state.sttFailures >= 2;
}
