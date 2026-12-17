/** Voice across pages, in the real App on fake sound: it outlives a change of page and ends with the session. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as memory from '@/api/assistantMemory';

vi.unmock('react-router-dom');
vi.unmock('jwt-decode');
vi.mock('@/api/client', () => ({ api: {} }));
vi.mock('@/api/assistantMemory', async (orig) => ({
  ...(await orig<typeof import('@/api/assistantMemory')>()),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  deleteConversation: vi.fn(),
}));
vi.mock('@/voice/flag', () => ({ VOICE_ENABLED: true, loadVoiceLayer: () => import('@/voice/VoiceLayer') }));

const page = vi.hoisted(() => (name: string) => () => ({ default: () => <main>{name}</main> }));
vi.mock('@/pages/public/Landing', page('landing'));
vi.mock('@/pages/policies/PolicyPage', page('policy'));
vi.mock('@/pages/client/ClientRoutes', page('client'));
vi.mock('@/pages/account/AccountRoutes', page('account'));
vi.mock('@/pages/Login', () => ({ Login: () => <main>login</main> }));

import App from '@/App';
import el from '@/i18n/el';
import { forgetUser } from '@/lib/forgetUser';
import { ask, audible, line, openVoice, pass, press, setUpPanel, settle, tearDownPanel } from './testing/voicePanel';

const ANSWER = 'Άνοιξε τη σελίδα Ασφάλεια και πάτησε το κουμπί για νέο κλειδί.';
const CITATION = { slug: 'privacy', version: 2, clauseId: 'PRIV-7.1', title: 'Πολιτική απορρήτου', url: '' };
const tokenOf = (sub: string) => `h.${btoa(JSON.stringify({ sub, role: 'CLIENT', isVerified: true }))}.s-${sub}`;

const go = (path: string) =>
  act(async () => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

/** An answer of one long sentence that is being heard, at /client/projects. */
async function speaking() {
  const { net } = setUpPanel();
  localStorage.setItem('token', tokenOf('maria'));
  window.scrollTo = vi.fn();
  vi.mocked(memory.listConversations).mockResolvedValue([]);
  net.sound = () => ({ seconds: 6 });
  window.history.pushState({}, '', '/client/projects');
  render(<App />);
  await settle();
  await press(el.assistant.open);
  await settle();
  await openVoice();
  await ask();
  await net.say('text', { delta: ANSWER });
  await net.say('citations', { items: [CITATION], dropped: 0, uncited: false });
  await net.say('done');
  await pass(1000);
  expect(audible()).toBe(true);
  return net;
}

beforeEach(() => void vi.clearAllMocks());
afterEach(tearDownPanel);

describe('voice across pages', () => {
  it('goes on speaking from one group of routes to another', async () => {
    const net = await speaking();
    const heard = net.spoken().length;
    await go('/account/security');
    await pass(1000);
    expect(screen.getByText('account')).toBeInTheDocument();
    expect(audible()).toBe(true);
    expect(line()).toBeDefined();
    // Nothing is fetched, or paid for, a second time.
    expect(net.spoken().slice(0, heard)).toEqual([...new Set(net.spoken().slice(0, heard))]);
    expect(net.spoken().filter((text) => text === net.spoken()[0])).toHaveLength(1);
  });

  it.each([false, true])('goes on speaking next to the source that was opened (phone: %s)', async (phone) => {
    await speaking();
    vi.mocked(window.matchMedia).mockImplementation(
      (media) => ({ matches: phone && media.includes('max-width'), media }) as never,
    );
    await act(async () => fireEvent.click(screen.getByRole('link', { name: /Πολιτική απορρήτου/, hidden: true })));
    await pass(1000);
    expect(screen.getByText('policy')).toBeInTheDocument();
    expect(audible()).toBe(true);
  });

  it.each([
    ['signing out', () => forgetUser()],
    [
      'another user in another tab',
      () => {
        localStorage.setItem('token', tokenOf('nikos'));
        window.dispatchEvent(new StorageEvent('storage', { key: 'token', oldValue: 'x', newValue: tokenOf('nikos') }));
      },
    ],
  ])('%s ends it at once', async (_, end) => {
    const net = await speaking();
    await act(async () => end());
    await pass(100);
    expect(audible()).toBe(false);
    expect(line()).toBeUndefined();
    const spoken = net.spoken().length;
    await pass(5000);
    expect(net.spoken()).toHaveLength(spoken);
    expect(audible()).toBe(false);
  });

  it('leaving for the sign-in page ends it', async () => {
    await speaking();
    await go('/login');
    await pass(100);
    expect(audible()).toBe(false);
  });
});
