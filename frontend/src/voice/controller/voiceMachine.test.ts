import { describe, expect, it } from 'vitest';
import {
  handlesEscape,
  suggestTextOnly,
  VOICE_OFF,
  voiceReducer,
  type VoiceEvent,
  type VoiceMode,
  type VoiceState,
} from './voiceMachine';

const run = (events: VoiceEvent[], from: VoiceState = VOICE_OFF) => events.reduce(voiceReducer, from);
const at = (mode: VoiceMode, extra: Partial<VoiceState> = {}): VoiceState => ({ ...VOICE_OFF, mode, ...extra });

describe('voiceReducer: the table of §8', () => {
  it.each<[VoiceMode, VoiceEvent, VoiceMode]>([
    ['off', { type: 'MIC' }, 'arming'],
    ['arming', { type: 'ARMED' }, 'listening'],
    ['arming', { type: 'LISTEN_ONLY' }, 'idle'],
    ['arming', { type: 'DECLINE' }, 'off'],
    ['arming', { type: 'CANCEL' }, 'idle'],
    ['arming', { type: 'FAIL', code: 'VOICE_UNAVAILABLE' }, 'error'],
    ['idle', { type: 'MIC' }, 'arming'],
    ['idle', { type: 'CLOSE' }, 'off'],
    ['listening', { type: 'END_SPEECH' }, 'finalizing'],
    ['listening', { type: 'CANCEL' }, 'idle'],
    ['listening', { type: 'FAIL', code: 'STT_CLOSED' }, 'error'],
    ['finalizing', { type: 'COMMITTED', verdict: 'send' }, 'idle'],
    ['finalizing', { type: 'COMMITTED', verdict: 'drop' }, 'idle'],
    ['finalizing', { type: 'COMMITTED', verdict: 'confirm-hint' }, 'idle'],
    ['finalizing', { type: 'COMMITTED', verdict: 'review' }, 'review'],
    ['finalizing', { type: 'FAIL', code: 'STT_TIMEOUT' }, 'error'],
    ['finalizing', { type: 'CANCEL' }, 'idle'],
    ['review', { type: 'REVIEWED' }, 'idle'],
    ['review', { type: 'MIC' }, 'arming'],
    ['error', { type: 'ERROR_SHOWN' }, 'idle'],
    ['error', { type: 'MIC' }, 'arming'],
  ])('%s + %o → %s', (from, event, to) => {
    expect(voiceReducer(at(from), event).mode).toBe(to);
  });

  it.each<[VoiceMode, VoiceEvent]>([
    ['off', { type: 'ARMED' }],
    ['off', { type: 'AUDIO_START' }],
    ['idle', { type: 'END_SPEECH' }],
    ['idle', { type: 'COMMITTED', verdict: 'send' }],
    ['idle', { type: 'FAIL', code: 'STT_CLOSED' }],
    ['listening', { type: 'MIC' }],
    ['listening', { type: 'AUDIO_START' }],
    ['finalizing', { type: 'END_SPEECH' }],
    ['review', { type: 'CANCEL' }],
  ])('ignores %o in %s', (mode, event) => {
    const state = at(mode);
    expect(voiceReducer(state, event)).toBe(state);
  });

  it('starts closed', () => {
    expect(VOICE_OFF).toEqual({ mode: 'off', audio: 'silent', listenOnly: false, sttFailures: 0 });
  });

  it('closes from any state and forgets everything', () => {
    const busy = at('listening', { audio: 'silent', listenOnly: false, sttFailures: 1 });
    expect(voiceReducer(busy, { type: 'CLOSE' })).toEqual(VOICE_OFF);
    expect(voiceReducer(at('idle', { audio: 'speaking', listenOnly: true }), { type: 'CLOSE' })).toEqual(VOICE_OFF);
  });
});

describe('voiceReducer: listen-only', () => {
  it('keeps voice on without the microphone when it is refused or not wanted', () => {
    const state = run([{ type: 'MIC' }, { type: 'LISTEN_ONLY' }]);
    expect(state).toMatchObject({ mode: 'idle', listenOnly: true });
    expect(voiceReducer(state, { type: 'AUDIO_START' }).audio).toBe('speaking');
  });

  it('asks again on the next tap of the microphone', () => {
    const state = run([{ type: 'MIC' }, { type: 'LISTEN_ONLY' }, { type: 'MIC' }, { type: 'ARMED' }]);
    expect(state).toMatchObject({ mode: 'listening', listenOnly: false });
  });
});

describe('voiceReducer: the assistant speaking', () => {
  it('stops the voice when the microphone is tapped (barge-in)', () => {
    const state = voiceReducer(at('idle', { audio: 'speaking' }), { type: 'MIC' });
    expect(state).toMatchObject({ mode: 'arming', audio: 'silent' });
  });

  it('does not speak over the user', () => {
    for (const mode of ['arming', 'listening', 'finalizing', 'off'] as const) {
      expect(voiceReducer(at(mode), { type: 'AUDIO_START' }).audio).toBe('silent');
    }
  });

  it('goes quiet when the audio ends', () => {
    expect(voiceReducer(at('idle', { audio: 'speaking' }), { type: 'AUDIO_END' }).audio).toBe('silent');
  });
});

describe('voiceReducer: failures', () => {
  it('suggests text only after two STT failures in a row, without closing the voice', () => {
    const once = run([{ type: 'MIC' }, { type: 'FAIL', code: 'STT_CLOSED' }, { type: 'ERROR_SHOWN' }]);
    expect(suggestTextOnly(once)).toBe(false);
    const twice = run([{ type: 'MIC' }, { type: 'ARMED' }, { type: 'FAIL', code: 'STT_CLOSED' }], once);
    expect(twice).toMatchObject({ mode: 'error', error: 'STT_CLOSED', sttFailures: 2 });
    expect(suggestTextOnly(twice)).toBe(true);
    expect(voiceReducer(twice, { type: 'ERROR_SHOWN' })).toMatchObject({ mode: 'idle', error: undefined });
  });

  it('counts again from zero after a transcript gets through', () => {
    const failed = run([{ type: 'MIC' }, { type: 'FAIL', code: 'STT_CLOSED' }, { type: 'ERROR_SHOWN' }]);
    const heard = run(
      [{ type: 'MIC' }, { type: 'ARMED' }, { type: 'END_SPEECH' }, { type: 'COMMITTED', verdict: 'send' }],
      failed,
    );
    expect(heard.sttFailures).toBe(0);
  });

  it('does not count «nothing heard» as a failure or a success', () => {
    const failed = run([{ type: 'MIC' }, { type: 'FAIL', code: 'STT_CLOSED' }, { type: 'ERROR_SHOWN' }]);
    const silent = run(
      [{ type: 'MIC' }, { type: 'ARMED' }, { type: 'END_SPEECH' }, { type: 'COMMITTED', verdict: 'drop' }],
      failed,
    );
    expect(silent.sttFailures).toBe(1);
  });
});

describe('Esc', () => {
  it('first stops the voice, then what the microphone does, then leaves the panel to close', () => {
    let state = at('error', { audio: 'speaking', error: 'STT_CLOSED' });
    expect(handlesEscape(state)).toBe(true);
    state = voiceReducer(state, { type: 'ESCAPE' });
    expect(state).toMatchObject({ mode: 'error', audio: 'silent' });
    expect(handlesEscape(state)).toBe(true);
    state = voiceReducer(state, { type: 'ESCAPE' });
    expect(state).toMatchObject({ mode: 'idle', error: undefined });
    expect(handlesEscape(state)).toBe(false);
  });

  it.each<VoiceMode>(['arming', 'listening', 'finalizing'])('cancels %s', (mode) => {
    expect(handlesEscape(at(mode))).toBe(true);
    expect(voiceReducer(at(mode), { type: 'ESCAPE' }).mode).toBe('idle');
  });

  it.each<VoiceMode>(['off', 'idle', 'review'])('is not taken in a quiet %s', (mode) => {
    expect(handlesEscape(at(mode))).toBe(false);
    expect(voiceReducer(at(mode), { type: 'ESCAPE' })).toEqual(at(mode));
  });
});

describe('voiceReducer: properties', () => {
  const EVENTS: VoiceEvent[] = [
    { type: 'MIC' },
    { type: 'ARMED' },
    { type: 'LISTEN_ONLY' },
    { type: 'DECLINE' },
    { type: 'END_SPEECH' },
    { type: 'CANCEL' },
    { type: 'COMMITTED', verdict: 'send' },
    { type: 'COMMITTED', verdict: 'review' },
    { type: 'COMMITTED', verdict: 'drop' },
    { type: 'FAIL', code: 'STT_CLOSED' },
    { type: 'ERROR_SHOWN' },
    { type: 'REVIEWED' },
    { type: 'AUDIO_START' },
    { type: 'AUDIO_END' },
    { type: 'ESCAPE' },
    { type: 'CLOSE' },
  ];

  it('keeps its invariants over random event sequences', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 500; round++) {
      let state = VOICE_OFF;
      for (let step = 0; step < 40; step++) {
        state = voiceReducer(state, EVENTS[Math.floor(next() * EVENTS.length)]);
        // The assistant never speaks while the microphone is being opened, listens or finishes.
        if (state.audio === 'speaking') expect(['idle', 'review', 'error']).toContain(state.mode);
        // An error code exists only in the error state.
        expect(state.error !== undefined).toBe(state.mode === 'error');
        // Closed means closed.
        if (state.mode === 'off') expect(state).toEqual(VOICE_OFF);
        expect(state.sttFailures).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
