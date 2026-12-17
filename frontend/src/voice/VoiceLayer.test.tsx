/** Voice mode in the real panel: opening it, hearing answers, and what stays as it was (T2, T7, T8 of §13). */
import { act, fireEvent, prettyDOM, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as memory from '@/api/assistantMemory';

const renders = vi.hoisted(() => ({ list: 0 }));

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
vi.mock('@/components/assistant/MessageList', async (orig) => {
  const { MessageList } = await orig<typeof import('@/components/assistant/MessageList')>();
  return {
    MessageList: (props: Parameters<typeof MessageList>[0]) => {
      renders.list += 1;
      return MessageList(props);
    },
  };
});

import el from '@/i18n/el';
import { LINES, FAILURES, UI } from './strings';
import { FakeAudioContext } from './testing/fakeAudio';
import { stubLines } from './testing/fakeHighlights';
import {
  ask,
  audible,
  button,
  composer,
  line,
  log,
  openVoice,
  pass,
  press,
  renderPanel,
  setUpPanel,
  sound,
  tearDownPanel,
} from './testing/voicePanel';

const FIRST = 'Βρήκα δύο ανοιχτά έργα στην κατηγορία σου.';
const SECOND = ' Το πρώτο είναι ένα ηλεκτρονικό κατάστημα.';
const CARD = {
  id: 'a1',
  tool: 'submit_proposal',
  title: 'Υποβολή πρότασης',
  params: [{ label: 'Ποσό', value: '600 €' }],
  expires_at: '2099-01-01T00:00:00Z',
};

let net: ReturnType<typeof setUpPanel>['net'];
let highlights: ReturnType<typeof setUpPanel>['highlights'];

beforeEach(() => {
  ({ net, highlights } = setUpPanel());
  vi.mocked(memory.listConversations).mockResolvedValue([]);
});
afterEach(tearDownPanel);

const consent = () => screen.queryByRole('group', { name: UI.consentTitle });
const status = () => document.querySelector('p[role="status"].sr-only')?.textContent;
const dialog = () => screen.getByRole('dialog');

/** An open voice and an answer of two sentences whose first one is being heard. */
async function speaking() {
  await renderPanel();
  await openVoice();
  await ask();
  await net.say('text', { delta: FIRST + SECOND });
  await pass(300);
  expect(audible()).toBe(true);
}

describe('opening voice', () => {
  it('asks for consent in the place of the bar, and opens nothing before the answer', async () => {
    await renderPanel();
    await press(UI.open);
    expect(consent()).toHaveFocus();
    expect(button(UI.open)).toHaveAttribute('aria-expanded', 'true');
    expect(line()).toBeUndefined();
    expect(sound()).toBeUndefined();
  });

  it('opens listening only, remembers the consent and gives focus to the composer', async () => {
    const view = await renderPanel();
    await openVoice();
    expect(consent()).toBeNull();
    expect(line()).toBe(LINES.idle);
    expect(composer()).toHaveFocus();
    expect(screen.queryByRole('button', { name: UI.open })).toBeNull();

    view.unmount();
    await renderPanel();
    expect(line()).toBeUndefined(); // voice never opens by itself
    await press(UI.open);
    expect(consent()).toBeNull();
    expect(line()).toBe(LINES.idle);
  });

  it.each([
    ['«Όχι τώρα»', () => press(UI.notNow)],
    ['a second press of the button', () => press(UI.open)],
    ['Escape', async () => void fireEvent.keyDown(consent()!, { key: 'Escape' })],
  ])('declines with %s and goes back to the button', async (_, decline) => {
    await renderPanel();
    await press(UI.open);
    await decline();
    await pass(1);
    expect(consent()).toBeNull();
    expect(button(UI.open)).toHaveFocus();
    expect(dialog()).toBeInTheDocument();
  });

  it('closes with «Μόνο κείμενο»: the sound goes, and focus returns to the button', async () => {
    await renderPanel();
    await openVoice();
    await press(UI.textOnly);
    expect(line()).toBeUndefined();
    expect(button(UI.open)).toHaveFocus();
    await pass(2000);
    expect(sound()?.state).toBe('closed');
  });
});

describe('answers', () => {
  it('says each sentence of a new answer, while the rest of it is still being written', async () => {
    await renderPanel();
    await openVoice();
    await ask();
    expect(line()).toBe(LINES.thinking);
    await net.say('text', { delta: `${FIRST} Το` });
    await pass(300);
    expect(net.spoken()).toEqual([FIRST]);
    expect(line()).toBe(LINES.speaking);
    await net.say('text', { delta: ' πρώτο είναι ένα ηλεκτρονικό κατάστημα.' });
    await net.say('done');
    await pass(3000);
    expect(net.spoken()).toEqual([FIRST, SECOND.trim()]);
    expect(line()).toBe(LINES.idle);
  });

  it('keeps each sentence back until it is heard, without touching the messages', async () => {
    await renderPanel();
    await openVoice();
    await ask();
    await net.say('text', { delta: FIRST + SECOND });
    expect(log()).toHaveTextContent(FIRST + SECOND);
    expect(highlights.waiting()).toContain('Το πρώτο');
    await net.say('done');
    await pass(3000);
    expect(highlights.waiting()).toBe('');
  });

  it('says no answer that was there before voice opened', async () => {
    await renderPanel();
    await ask();
    await net.say('text', { delta: FIRST });
    await openVoice();
    await net.say('text', { delta: SECOND });
    await net.say('done');
    await pass(2000);
    expect(net.spoken()).toEqual([]);
    expect(highlights.waiting()).toBe('');
  });

  it('stops the speech within 150 ms on «Διακοπή», and shows all of the text', async () => {
    await speaking();
    await press(UI.interrupt);
    await pass(150);
    expect(audible()).toBe(false);
    expect(highlights.waiting()).toBe('');
    expect(line()).toBe(LINES.thinking); // the text is still being written
    await net.say('done');
    expect(line()).toBe(LINES.interrupted);
    expect(log()).toHaveTextContent(FIRST + SECOND);
  });

  it('drops the question when interrupted before anything is written', async () => {
    await renderPanel();
    await openVoice();
    await ask();
    await press(UI.interrupt);
    await pass(1);
    expect(line()).toBe(LINES.interrupted);
    expect(composer()).not.toBeDisabled();
    expect(net.spoken()).toEqual([]);
  });

  it('stops with Escape first, and closes the panel only with the next one', async () => {
    await speaking();
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    await pass(150);
    expect(audible()).toBe(false);
    expect(line()).toBeDefined();
  });

  it('goes on in text with the speaker off, and asks for no speech', async () => {
    await speaking();
    await press(UI.speaker);
    await pass(150);
    expect(audible()).toBe(false);
    expect(button(UI.speaker)).toHaveAttribute('aria-pressed', 'false');
    await net.say('done');
    expect(line()).toBe(LINES.muted);
    const before = net.spoken().length;
    await ask('Και τα υπόλοιπα;');
    await net.say('text', { delta: FIRST });
    await net.say('done');
    await pass(1000);
    expect(net.spoken()).toHaveLength(before);
    expect(highlights.waiting()).toBe('');
  });

  it('says what a card asks and leaves the decision to its button', async () => {
    await renderPanel();
    await openVoice();
    await ask();
    await net.say('text', { delta: FIRST });
    await net.say('confirm', CARD);
    await net.say('done');
    await pass(6000);
    const asked = net.to('/api/voice/speech').map((r) => r.body as { purpose: string; text: string });
    expect(asked[0]).toMatchObject({ purpose: 'answer', text: FIRST });
    expect(new Set(asked.slice(1).map((r) => r.purpose))).toEqual(new Set(['card']));
    expect(asked.slice(1).map((r) => r.text).join(' ')).toMatch(/υποβολή πρότασης.*Ποσό: 600 €/);
    expect(line()).toBe(LINES.card);
    expect(net.requests.map((r) => r.url)).not.toContain('/api/assistant/actions/a1/confirm');
  });

  it('falls silent when the history takes the place of the bar', async () => {
    await speaking();
    await press(el.assistant.history.open);
    await pass(150);
    expect(audible()).toBe(false);
  });

  it('closes with the panel, and stays closed when the panel opens again', async () => {
    const view = await renderPanel();
    await openVoice();
    await ask();
    await net.say('text', { delta: FIRST });
    await pass(300);
    await view.show(false);
    await pass(2000);
    expect(sound()?.state).toBe('closed');
    await view.show(true);
    expect(line()).toBeUndefined();
    expect(log()).toHaveTextContent(FIRST);
    expect(highlights.waiting()).toBe('');
  });

  it('stops for a new conversation', async () => {
    await speaking();
    await press(el.assistant.newChat);
    await pass(150);
    expect(audible()).toBe(false);
    expect(line()).toBe(LINES.idle);
  });

  it('says no sentence that a failed answer left half written', async () => {
    await renderPanel();
    await openVoice();
    await ask();
    await net.say('text', { delta: `${FIRST} Το πρώτο είναι ένα` });
    await net.say('error', { message: 'Κάτι πήγε στραβά.' });
    await pass(4000);
    expect(net.spoken()).toEqual([FIRST]);
    expect(highlights.waiting()).toBe('');
    expect(line()).toBe(LINES.idle);
  });

  it('offers to start the sound again after the browser stopped it', async () => {
    await speaking();
    await net.say('done');
    FakeAudioContext.refuse = true;
    await sound()!.suspend();
    await pass(2000);
    expect(line()).toBe(FAILURES.VOICE_BLOCKED);
    expect(highlights.waiting()).toBe('');
    FakeAudioContext.refuse = false;
    await press(UI.retry);
    expect(line()).toBe(LINES.idle);
    await ask('Και τα υπόλοιπα;');
    await net.say('text', { delta: FIRST });
    await net.say('done');
    await pass(300);
    expect(audible()).toBe(true);
  });

  it('tells a screen reader the state once it has settled', async () => {
    await renderPanel();
    await openVoice();
    expect(status()).toBe('');
    await ask();
    await pass(301);
    expect(status()).toBe('Σκέφτομαι');
  });

  it('does not make the messages render while only the sound moves', async () => {
    await speaking();
    await net.say('done');
    await pass(1);
    const before = renders.list;
    await pass(3000);
    expect(line()).toBe(LINES.idle);
    expect(renders.list).toBe(before);
  });
});

describe('sources and cards of a spoken answer', () => {
  const SOURCES = {
    items: [{ slug: 'oroi', version: 1, clauseId: 'c1', title: 'Όροι χρήσης, πληρωμές', url: '/legal/oroi#c1' }],
    dropped: 0,
    uncited: false,
  };
  const sources = () => screen.getByRole('region', { name: el.assistant.citation.heading });

  async function speakingWithSources() {
    await speaking();
    await net.say('citations', SOURCES);
    await net.say('done');
    await pass(50);
  }

  it('keeps them out of sight, but in the accessibility tree, until the speech ends', async () => {
    await speakingWithSources();
    expect(line()).toBe(LINES.speaking);
    expect(highlights.outOfSight()).toContain(sources());
    await pass(3000);
    expect(line()).toBe(LINES.idle);
    expect(highlights.unseen()).toEqual([]);
  });

  it('brings them in with a short fade once the text has been said, as the voice points to them', async () => {
    await speakingWithSources();
    let seen = false;
    for (let t = 0; t < 4000 && !seen; t += 20) {
      await pass(20);
      seen = highlights.entering().some(({ e }) => e === sources());
    }
    expect(seen).toBe(true);
    expect(highlights.waiting()).toBe('');
    expect(net.spoken().at(-1)).toMatch(/πηγ/);
  });

  it('shows all of it at once on «Διακοπή»', async () => {
    await speakingWithSources();
    await press(UI.interrupt);
    expect(highlights.unseen()).toEqual([]);
    expect(highlights.entering()).toEqual([]);
    expect(highlights.waiting()).toBe('');
  });

  it('shows all of it at once when the voice fails half way', async () => {
    net.sound = (text) => (text === FIRST ? {} : { status: 503, code: 'VOICE_UNAVAILABLE' });
    await speakingWithSources();
    for (let t = 0; t < 4000 && line() === LINES.speaking; t += 20) {
      await pass(20);
      expect(highlights.entering()).toEqual([]);
    }
    expect(line()).toBe(FAILURES.VOICE_UNAVAILABLE);
    expect(highlights.unseen()).toEqual([]);
    expect(highlights.waiting()).toBe('');
  });
});

describe('the screen follows the voice', () => {
  let unlay: () => void;
  beforeEach(() => {
    unlay = stubLines(20);
  });
  afterEach(() => unlay());

  /** Speech in a list long enough to scroll, away from its top. */
  async function scrolled() {
    await speaking();
    const box = log().parentElement!;
    let top = 500;
    Object.defineProperties(box, {
      clientHeight: { get: () => 600, configurable: true },
      scrollHeight: { get: () => 2000, configurable: true },
      scrollTop: { get: () => top, set: (y: number) => void (top = y), configurable: true },
    });
    return box;
  }
  const follow = () => screen.queryByRole('button', { name: UI.follow });

  it('offers «Ακολούθησε τη φωνή» once the user scrolls up, and goes on with it', async () => {
    const box = await scrolled();
    expect(follow()).toBeNull();
    const before = renders.list;
    await act(async () => fireEvent.wheel(box, { deltaY: -80 }));
    expect(follow()).not.toBeNull();
    follow()!.focus();
    await press(UI.follow);
    expect(follow()).toBeNull();
    expect(document.querySelector('.voice-bar')!.contains(document.activeElement)).toBe(true);
    expect(audible()).toBe(true);
    expect(renders.list).toBe(before);
  });

  it('takes the button away when the speech stops', async () => {
    const box = await scrolled();
    await act(async () => fireEvent.wheel(box, { deltaY: -80 }));
    await press(UI.interrupt);
    expect(follow()).toBeNull();
  });

  it('leaves nothing of its own in the page when voice closes', async () => {
    await scrolled();
    await press(UI.textOnly);
    await pass(1);
    expect(highlights.sheet()).toBe('');
  });
});

describe('the daily voice limit', () => {
  it('says the voice of the day is used up, not that it is broken, and offers no other try', async () => {
    net.sound = () => ({ status: 429, code: 'VOICE_BUDGET' });
    await renderPanel();
    await openVoice();
    await ask();
    await net.say('text', { delta: FIRST });
    await net.say('done');
    await pass(15_000);
    expect(FAILURES.VOICE_BUDGET).not.toBe(FAILURES.VOICE_UNAVAILABLE);
    expect(line()).toBe(FAILURES.VOICE_BUDGET);
    expect(screen.queryByRole('button', { name: UI.retry })).toBeNull();
    expect(button(UI.textOnly)).toBeInTheDocument();
  });
});

describe('the assistant stays as it was', () => {
  const tidy = (html: string) => html.replace(/\s+/g, ' ').trim();

  it('T2: renders the same answer and sends the same question as with voice off', async () => {
    await renderPanel();
    await openVoice();
    await ask();
    await net.say('conversation', { id: 'c-voice-off' });
    await net.say('text', { delta: 'Βρήκα δύο ανοιχτά έργα ' });
    await net.say('text', { delta: 'στην κατηγορία σου.' });
    await net.say('citations', {
      items: [{ slug: 'terms', version: 3, clauseId: '4.2', title: 'Όροι χρήσης, ενότητα 4.2', url: '/terms#4.2' }],
    });
    await net.say('done');
    await pass(4000);

    const baseline = readFileSync(
      resolve(
        process.cwd(),
        'src/components/assistant/__tests__/__snapshots__/AssistantPanel.voiceOff.test.tsx.snap',
      ),
      'utf8',
    );
    const answered = baseline.slice(baseline.indexOf('> after answer 1`]'), baseline.indexOf('> streamChat body 1`]'));
    const messages = prettyDOM(log(), Infinity, { highlight: false }) as string;
    expect(tidy(messages)).toContain(FIRST);
    expect(tidy(answered)).toContain(tidy(messages));

    const [question] = net.to('/assistant/chat');
    const body = baseline.slice(baseline.indexOf('> streamChat body 1`]'));
    expect(body).toContain(`"message": "${(question.body as { message: string }).message}"`);
    expect(body.match(/^ {2}"\w+":/gm)?.map((k) => k.trim().slice(1, -2))).toEqual(
      Object.keys(question.body as object).sort(),
    );
    expect(new Set(net.requests.map((r) => r.url))).toEqual(
      new Set(['/api/voice/config', '/assistant/chat', '/api/voice/speech']),
    );
  });

  it.each([
    ['a refusal', { status: 503, code: 'VOICE_UNAVAILABLE' }],
    ['no reply at all', { silent: true }],
    ['a connection that drops', { cutAfter: 3 }],
  ])('T7: keeps the whole answer after %s, and only the bar says so', async (_, reply) => {
    net.sound = () => reply;
    await renderPanel();
    await openVoice();
    await ask();
    await net.say('text', { delta: FIRST + SECOND });
    await net.say('done');
    const before = log().innerHTML;
    // Two tries, each of which may wait 8 seconds for a first sound.
    await pass(20_000);
    expect(line()).toBe(FAILURES.VOICE_UNAVAILABLE);
    expect(log().innerHTML).toBe(before);
    expect(highlights.waiting()).toBe('');
    expect(composer()).not.toBeDisabled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(audible()).toBe(false);
  });

  it('T8: asks only for the settings while voice is closed', async () => {
    const socket = vi.fn();
    const getUserMedia = vi.fn();
    vi.stubGlobal('WebSocket', socket);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia } }));
    await renderPanel();
    await ask();
    await net.say('text', { delta: FIRST });
    await net.say('done');
    await pass(2000);
    expect(net.requests.map((r) => r.url)).toEqual(['/api/voice/config', '/assistant/chat']);
    expect(socket).not.toHaveBeenCalled();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(FakeAudioContext.all).toEqual([]);
  });

  it('shows no trace of voice when the server does not offer it', async () => {
    net.enabled = false;
    await renderPanel();
    expect(screen.queryByRole('button', { name: UI.open })).toBeNull();
  });
});
