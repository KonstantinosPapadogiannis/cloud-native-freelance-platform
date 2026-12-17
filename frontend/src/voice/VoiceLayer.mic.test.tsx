/** The microphone in the real panel (P5, §4, §6, §8): a spoken turn, barge-in, and every way it ends. */
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as memory from '@/api/assistantMemory';

vi.unmock('react-router-dom');
vi.mock('@/api/client', () => ({ api: {} }));
vi.mock('@/api/assistantMemory', async (orig) => ({
  ...(await orig<typeof import('@/api/assistantMemory')>()),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ getSession: () => ({ username: 'maria', role: 'CLIENT' }) }));
vi.mock('@/voice/flag', () => ({ VOICE_ENABLED: true, loadVoiceLayer: () => import('@/voice/VoiceLayer') }));

import { readPrefs } from './prefs';
import { ANNOUNCED, FAILURES, LINES, SPEECH, sttFailure, UI } from './strings';
import { FakeAudioContext } from './testing/fakeAudio';
import { fakeMicrophone } from './testing/fakeMic';
import { FakeWebSocket } from './testing/fakeSocket';
import {
  audible,
  button,
  composer,
  line,
  log,
  pass,
  press,
  renderPanel,
  setUpPanel,
  tearDownPanel,
} from './testing/voicePanel';

const QUESTION = 'Ποια έργα είναι ανοιχτά;';
const ANSWER = 'Βρήκα δύο ανοιχτά έργα στην κατηγορία σου. Το πρώτο είναι ένα ηλεκτρονικό κατάστημα.';

let net: ReturnType<typeof setUpPanel>['net'];
let mic: ReturnType<typeof fakeMicrophone>;

beforeEach(() => {
  ({ net } = setUpPanel());
  mic = fakeMicrophone();
  FakeWebSocket.reset();
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.mocked(memory.listConversations).mockResolvedValue([]);
});
afterEach(tearDownPanel);

const socket = () => FakeWebSocket.all.at(-1)!;
const status = () => document.querySelector('p[role="status"].sr-only')?.textContent;
const chats = () => net.to('/assistant/chat').map((r) => (r.body as { message: string }).message);
const asked = (name: string) => screen.queryByRole('button', { name });
/** 100 ms of sound at the context's 48 kHz. */
const speech = () => act(async () => mic.node()!.hear(new Float32Array(4800).fill(0.2)));
const server = (fn: () => void) => act(async () => fn());

/** From a closed voice, through the consent card with the microphone, to a session that listens. */
async function listening() {
  await renderPanel();
  await press(UI.open);
  await press(UI.microphone);
  await pass(1);
  await server(() => socket().start());
  await pass(400); // the start sound
  expect(line()).toBe(LINES.listening);
}

describe('a spoken turn', () => {
  it('opens the microphone from the consent card, with the start sound, and remembers the choice', async () => {
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    expect(mic.requests).toHaveLength(1);
    expect(net.to('/api/voice/stt-token')).toHaveLength(1);
    expect(readPrefs('maria').consent).toEqual({ version: 1, microphone: true });
    expect(FakeAudioContext.all.at(-1)!.oscillators.length).toBeGreaterThan(0);
    expect(button(UI.endSpeech)).toHaveAttribute('data-listening');
    await pass(300); // the screen reader hears a state once it has settled
    expect(status()).toBe(ANNOUNCED.listening);
  });

  it('sends no sound until the start sound is over', async () => {
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    await server(() => socket().start());
    await speech();
    expect(socket().chunks()).toEqual([]);
    await pass(400);
    await speech();
    expect(socket().chunks()).toHaveLength(1);
  });

  it('shows the words as they come, then asks the question as the keyboard would', async () => {
    await listening();
    await server(() => socket().partial('Ποια έργα'));
    await pass(100);
    expect(line()).toBe('Ποια έργα');
    await server(() => socket().committed(QUESTION));
    await pass(1);
    expect(chats()).toEqual([QUESTION]);
    expect(log().textContent).toContain(QUESTION);
    expect(mic.live()).toBe(false);
    expect(socket().closedByClient).toBe(true);
    expect(composer().value).toBe('');
  });

  it('shows at most ten partial texts a second', async () => {
    await listening();
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(line() ?? ''));
    watch.observe(document.querySelector('.voice-line')!, { childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 20; i++) {
      await server(() => socket().partial(`λέξη ${i}`));
      await pass(10);
    }
    await pass(100);
    watch.disconnect();
    expect(seen.length).toBeLessThanOrEqual(3);
    expect(line()).toBe('λέξη 19');
  });

  it('ends the turn with «Τέλος ομιλίας»: the microphone closes and the text is committed', async () => {
    await listening();
    await speech();
    await press(UI.endSpeech);
    expect(mic.live()).toBe(false);
    expect(socket().commits()).toHaveLength(1);
    expect(line()).toBe(LINES.transcribing);
    await pass(300);
    expect(status()).toBe(ANNOUNCED.transcribing);
    await server(() => socket().committed(QUESTION));
    await pass(1);
    expect(chats()).toEqual([QUESTION]);
  });

  it('shows the lime dot of the bar only while the microphone hears', async () => {
    const dot = () => document.querySelector('.voice-line .voice-dot');
    await listening();
    expect(dot()).not.toBeNull();
    await server(() => socket().partial('Ποια έργα'));
    await pass(100);
    expect(dot()).not.toBeNull();
    await speech();
    await press(UI.endSpeech);
    expect(dot()).toBeNull();
  });

  it.each([
    ['«Ακύρωση»', () => press(UI.cancel)],
    ['Escape', async () => void fireEvent.keyDown(composer(), { key: 'Escape' })],
  ])('drops the turn with %s and keeps the panel and voice open', async (_, cancel) => {
    await listening();
    await server(() => socket().partial('Ποια'));
    await cancel();
    await pass(1);
    expect(socket().closedByClient).toBe(true);
    expect(mic.live()).toBe(false);
    expect(chats()).toEqual([]);
    expect(line()).toBe(LINES.idle);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(button(UI.speak)).toBeInTheDocument();
  });

  it('puts a turn heard over a broken connection in the text box, for review', async () => {
    await listening();
    await speech();
    await server(() => socket().drop());
    await pass(1);
    await server(() => socket().start());
    await server(() => socket().committed(QUESTION));
    await pass(1);
    expect(chats()).toEqual([]);
    expect(composer().value).toBe(QUESTION);
    expect(composer()).toHaveFocus();
    expect(line()).toBe(SPEECH.unsure);
  });

  it('adds a turn for review after what was already written', async () => {
    await listening();
    fireEvent.change(composer(), { target: { value: 'Για το logo: ' } });
    await speech();
    await server(() => socket().drop());
    await pass(1);
    await server(() => socket().start());
    await server(() => socket().committed(QUESTION));
    await pass(1);
    expect(composer().value).toBe(`Για το logo: ${QUESTION}`);
    expect(chats()).toEqual([]);
  });

  it('says it heard nothing when no word came', async () => {
    await listening();
    await pass(8000);
    expect(chats()).toEqual([]);
    expect(line()).toBe(SPEECH.notHeard);
    expect(net.spoken()).toEqual([SPEECH.notHeard]);
  });

  it('opens the microphone straight away the next time', async () => {
    await listening();
    await server(() => socket().committed(QUESTION));
    await pass(1);
    await press(UI.speak);
    await pass(1);
    expect(mic.requests).toHaveLength(2);
    expect(FakeWebSocket.all).toHaveLength(2);
  });

  it('writes no token anywhere a log would keep it', async () => {
    const logged = vi.spyOn(console, 'log');
    const warned = vi.spyOn(console, 'warn');
    const errors = vi.spyOn(console, 'error');
    await listening();
    await server(() => socket().fail('auth_error'));
    await pass(1);
    const all = [...logged.mock.calls, ...warned.mock.calls, ...errors.mock.calls].flat().map(String).join(' ');
    expect(all).not.toContain('stt-secret');
  });
});

describe('a card waiting', () => {
  it('never sends a spoken yes: it points to the button of the card', async () => {
    await listening();
    await server(() => socket().committed('Στείλε πρόταση 600 ευρώ.'));
    await pass(1);
    await net.say('confirm', {
      id: 'a1',
      tool: 'submit_proposal',
      title: 'Υποβολή πρότασης',
      params: [{ label: 'Ποσό', value: '600 €' }],
      expires_at: '2099-01-01T00:00:00Z',
    });
    await net.say('done');
    await press(UI.speak);
    await pass(1);
    await server(() => socket().start());
    await pass(400);
    await server(() => socket().committed('Ναι, κάν’ το.'));
    await pass(1);
    expect(chats()).toEqual(['Στείλε πρόταση 600 ευρώ.']);
    expect(line()).toBe(SPEECH.confirmByButton);
    const card = screen.getByRole('region', { name: 'Υποβολή πρότασης' });
    // The card itself, not its first button: a second Enter or Space must not confirm.
    expect(card).toHaveFocus();
    expect(net.requests.map((r) => r.url)).not.toContain('/api/assistant/actions/a1/confirm');
  });
});

describe('barge-in', () => {
  it('silences the answer within 150 ms and listens', async () => {
    await listening();
    await server(() => socket().committed(QUESTION));
    await pass(1);
    await net.say('text', { delta: ANSWER });
    await net.say('done');
    await pass(300);
    expect(audible()).toBe(true);
    await press(UI.speak);
    await pass(150);
    expect(audible()).toBe(false);
    expect(mic.requests).toHaveLength(2);
  });

  it('stops an answer still coming before it asks the next question', async () => {
    await listening();
    await server(() => socket().committed(QUESTION));
    await pass(1);
    await net.say('text', { delta: 'Βρήκα δύο' });
    await press(UI.speak);
    await pass(1);
    await server(() => socket().start());
    await pass(400);
    await server(() => socket().committed('Και τα κλειστά;'));
    await pass(1);
    expect(chats()).toEqual([QUESTION, 'Και τα κλειστά;']);
  });
});

describe('when the microphone or the STT fails', () => {
  it('goes on as listening only when the microphone is refused', async () => {
    mic.refuse = 'NotAllowedError';
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    expect(line()).toBe(LINES.micDenied);
    expect(readPrefs('maria').consent).toEqual({ version: 1, microphone: false });
    expect(asked(UI.speak)).toBeNull();
    expect(net.to('/api/voice/stt-token')).toEqual([]);
    expect(composer()).toHaveFocus();
  });

  it('says so when there is no microphone, and offers another try', async () => {
    mic.refuse = 'NotFoundError';
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    expect(line()).toBe(sttFailure('MIC_UNAVAILABLE'));
    expect(button(UI.retry)).toBeInTheDocument();
  });

  it('suggests «Μόνο κείμενο» after two failed turns in a row, and leaves voice open', async () => {
    net.stt = { status: 429, code: 'VOICE_RATE_LIMITED' };
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    expect(line()).toBe(sttFailure('VOICE_RATE_LIMITED'));
    await press(UI.retry);
    await pass(1);
    expect(asked(UI.retry)).toBeNull();
    expect(button(UI.textOnly)).toHaveAttribute('data-main');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('rests the microphone for a minute after three failures', async () => {
    net.stt = { status: 503, code: 'VOICE_UNAVAILABLE' };
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    await press(UI.retry);
    await pass(1);
    await press(UI.speak);
    await pass(1);
    expect(net.to('/api/voice/stt-token')).toHaveLength(3);
    await press(UI.speak);
    await pass(1);
    expect(mic.requests).toHaveLength(3);
    await pass(60_000);
    await press(UI.speak);
    await pass(1);
    expect(mic.requests).toHaveLength(4);
  });
});

describe('the microphone closes', () => {
  it('when the tab is hidden', async () => {
    await listening();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(mic.live()).toBe(false);
    expect(socket().closedByClient).toBe(true);
  });

  it('with «Μόνο κείμενο»', async () => {
    await listening();
    await press(UI.textOnly);
    expect(mic.live()).toBe(false);
    expect(socket().closedByClient).toBe(true);
    expect(button(UI.open)).toBeInTheDocument();
  });

  it('with the panel', async () => {
    const view = await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    await view.show(false);
    await pass(1);
    expect(mic.live()).toBe(false);
  });

  it('when the panel goes away, even before the microphone arrived', async () => {
    mic.ask = true;
    const view = await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    view.unmount();
    mic.allow();
    await pass(1);
    expect(mic.tracks).toHaveLength(1);
    expect(mic.live()).toBe(false);
    expect(FakeWebSocket.all).toEqual([]);
  });
});

describe('from listening only', () => {
  const consent = () => screen.queryByRole('group', { name: UI.consentTitle });
  async function listeningOnly() {
    await renderPanel();
    await press(UI.open);
    await press(UI.listenOnly);
    await pass(1);
    expect(line()).toBe(LINES.idle);
    expect(asked(UI.speak)).toBeNull();
  }

  it('offers the microphone again, through the consent card', async () => {
    await listeningOnly();
    await press(UI.microphone);
    expect(consent()).toBeInTheDocument();
    expect(mic.live()).toBe(false);
    await press(UI.microphone);
    await pass(1);
    await server(() => socket().start());
    await pass(400);
    expect(line()).toBe(LINES.listening);
    expect(readPrefs('maria').consent).toEqual({ version: 1, microphone: true });
  });

  it.each([
    ['«Όχι τώρα»', () => press(UI.notNow)],
    ['Escape', async () => void fireEvent.keyDown(consent()!, { key: 'Escape' })],
  ])('goes back to listening only with %s', async (_, decline) => {
    await listeningOnly();
    await press(UI.microphone);
    await decline();
    await pass(1);
    expect(consent()).toBeNull();
    expect(line()).toBe(LINES.idle);
    expect(button(UI.microphone)).toHaveFocus();
    expect(readPrefs('maria').consent).toEqual({ version: 1, microphone: false });
  });
});

describe('the daily voice limit', () => {
  it('says the voice of the day is used up, and offers no other try', async () => {
    net.stt = { status: 429, code: 'VOICE_BUDGET' };
    await renderPanel();
    await press(UI.open);
    await press(UI.microphone);
    await pass(1);
    expect(line()).toBe(sttFailure('VOICE_BUDGET'));
    expect(line()).toBe(FAILURES.VOICE_BUDGET);
    expect(asked(UI.retry)).toBeNull();
    expect(button(UI.textOnly)).toBeInTheDocument();
  });
});
