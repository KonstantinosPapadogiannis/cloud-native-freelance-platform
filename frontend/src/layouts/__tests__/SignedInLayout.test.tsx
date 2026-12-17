/**
 * The assistant above the routes: one widget for the whole signed-in visit. Runs the real App, so the route table
 * is under test too. The pages are stubs; the widget, the panel, the chat hook and the session code are real.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

const page = vi.hoisted(() => (name: string) => () => ({
  default: () => (
    <main id="main" tabIndex={-1}>
      {name}
    </main>
  ),
}));
vi.mock('@/pages/public/Landing', page('landing'));
vi.mock('@/pages/public/Talent', page('talent'));
vi.mock('@/pages/public/FreelancerProfile', page('freelancer'));
vi.mock('@/pages/public/Jobs', page('jobs'));
vi.mock('@/pages/public/JobListing', page('job'));
vi.mock('@/pages/public/HowItWorks', page('how it works'));
vi.mock('@/pages/public/SignInHelp', page('sign-in help'));
vi.mock('@/pages/policies/PoliciesIndex', page('policies'));
vi.mock('@/pages/policies/PolicyPage', page('policy'));
vi.mock('@/pages/PendingApproval', page('pending'));
vi.mock('@/pages/OAuthComplete', page('oauth'));
vi.mock('@/pages/NotFound', page('not found'));
vi.mock('@/pages/Login', () => ({ Login: () => <main id="main">login</main> }));
vi.mock('@/pages/Register', () => ({ Register: () => <main id="main">register</main> }));
vi.mock('@/pages/admin/AdminRoutes', page('admin'));
vi.mock('@/pages/client/ClientRoutes', page('client'));
vi.mock('@/pages/freelancer/FreelancerRoutes', page('freelancer area'));
vi.mock('@/pages/account/AccountRoutes', page('account'));

import type { Role } from '@/api/appTypes';
import App from '@/App';
import el from '@/i18n/el';
import { forgetUser } from '@/lib/forgetUser';

const ROLES = ['CLIENT', 'FREELANCER', 'ADMIN'] as const;
const PUBLIC = [
  '/talent',
  '/freelancers/nikos',
  '/jobs',
  '/jobs/7',
  '/policies',
  '/policies/privacy',
  '/policies/privacy/v/2',
  '/how-it-works',
  '/help/sign-in',
];
const CITATION = { slug: 'privacy', version: 2, clauseId: 'PRIV-7.1', title: 'Πολιτική απορρήτου', url: '' };

const tokenOf = (sub: string, role: Role, isVerified = true) =>
  `h.${btoa(JSON.stringify({ sub, role, isVerified }))}.signature-of-${sub}-${role}`;
const signIn = (sub = 'maria', role: Role = 'CLIENT', isVerified = true) =>
  localStorage.setItem('token', tokenOf(sub, role, isVerified));

/** What the browser does in this tab when another tab changes the token. */
function otherTab(token: string | null) {
  const oldValue = localStorage.getItem('token');
  if (token) localStorage.setItem('token', token);
  else localStorage.removeItem('token');
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'token', oldValue, newValue: token })));
}

const chat = { signal: null as AbortSignal | null, stream: null as ReadableStreamDefaultController<Uint8Array> | null };
const say = (event: string, data: unknown) =>
  act(async () => {
    chat.stream?.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    await new Promise((done) => setTimeout(done, 0));
  });

const narrow = (matches: boolean) =>
  vi
    .mocked(window.matchMedia)
    .mockImplementation(
      (media) =>
        ({
          matches: matches && media.includes('max-width'),
          media,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as never,
    );

const visit = (path: string) => {
  window.history.pushState({}, '', path);
  return render(<App />);
};
const go = (path: string) =>
  act(() => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

const launchers = () => document.querySelectorAll('[data-slot="assistant-launcher"]:not([data-variant="handle"])');
const opener = () => screen.getByRole('button', { name: el.assistant.open });
const panel = () => document.querySelector('[data-slot="assistant-panel"]');

/** An open panel with an answer that is still being written. */
async function answering(path = '/client/projects') {
  const user = userEvent.setup();
  visit(path);
  await user.click(opener());
  await user.type(await screen.findByLabelText(el.assistant.inputLabel), 'Πώς βάζω passkey;{Enter}');
  await waitFor(() => expect(chat.stream).not.toBeNull());
  await say('text', { delta: 'Άνοιξε την' });
  expect(await screen.findByText('Άνοιξε την')).toBeInTheDocument();
  return user;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  chat.signal = null;
  chat.stream = null;
  narrow(false);
  window.scrollTo = vi.fn();
  vi.mocked(memory.listConversations).mockResolvedValue([]);
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url !== '/assistant/chat') return Promise.resolve(new Response(null, { status: 204 }));
    const signal = init!.signal!;
    chat.signal = signal;
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        chat.stream = stream;
        signal.addEventListener('abort', () => stream.error(new DOMException('Aborted', 'AbortError')));
      },
    });
    return Promise.resolve(new Response(body, { status: 200 }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('where the assistant is', () => {
  it.each([
    ['CLIENT', '/client/dashboard'],
    ['FREELANCER', '/freelancer/projects/3'],
    ['ADMIN', '/admin/users'],
    ...ROLES.map((role) => [role, '/account/security'] as const),
    ...PUBLIC.map((path) => ['CLIENT', path] as const),
  ] as [Role, string][])('gives the signed-in %s one widget at %s', (role, path) => {
    signIn('u', role);
    visit(path);
    expect(launchers()).toHaveLength(1);
    expect(launchers()[0]).toHaveAttribute('data-variant', 'pill');
  });

  it.each(PUBLIC)('gives a visitor none at %s', (path) => {
    visit(path);
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(launchers()).toHaveLength(0);
  });

  // The homepage brings its own widget; the rest are steps of signing in or pages that do not exist.
  it.each(['/', '/login', '/register', '/pending', '/oauth/complete', '/no-such-page'])('adds none at %s', (path) => {
    signIn();
    visit(path);
    expect(launchers()).toHaveLength(0);
  });

  it.each(['/client/dashboard', '/account/security', '/policies'])('gives an unapproved account none at %s', (path) => {
    signIn('maria', 'CLIENT', false);
    visit(path);
    expect(launchers()).toHaveLength(0);
  });

  it('gives none when the token cannot be read', () => {
    localStorage.setItem('token', 'not-a-token');
    visit('/policies');
    expect(launchers()).toHaveLength(0);
  });
});

describe('who the assistant talks to', () => {
  it.each(ROLES)('shows the %s suggestions and badge from the session', async (role) => {
    signIn('u', role);
    visit('/account/security');
    await userEvent.click(opener());
    expect(await screen.findByText(el.assistant.signedInAs(el.app.roles[role]))).toBeInTheDocument();
    for (const s of el.assistant.suggestions[role]) expect(await screen.findByText(s)).toBeInTheDocument();
    for (const other of ROLES.filter((r) => r !== role)) {
      expect(screen.queryByText(el.assistant.suggestions[other][0])).toBeNull();
    }
  });
});

describe('moving between pages', () => {
  beforeEach(() => signIn());

  it('keeps the same panel and the same answer from one group of routes to another', async () => {
    await answering();
    const before = panel();
    go('/account/security');
    expect(screen.getByText('account')).toBeInTheDocument();
    expect(panel()).toBe(before);
    expect(panel()).toHaveAttribute('data-state', 'open');
    expect(chat.signal?.aborted).toBe(false);
    await say('text', { delta: ' Ασφάλεια.' });
    expect(await screen.findByText('Άνοιξε την Ασφάλεια.')).toBeInTheDocument();
    go('/client/dashboard');
    expect(panel()).toBe(before);
  });

  it('opens a source next to the answer that cites it', async () => {
    const user = await answering();
    await say('citations', { items: [CITATION], dropped: 0, uncited: false });
    const before = panel();
    await user.click(await screen.findByRole('link', { name: /Πολιτική απορρήτου/ }));
    expect(window.location.pathname).toBe('/policies/privacy/v/2');
    expect(screen.getByText('policy')).toBeInTheDocument();
    expect(panel()).toBe(before);
    expect(panel()).toHaveAttribute('data-state', 'open');
    expect(chat.signal?.aborted).toBe(false);
  });

  it('keeps an answer going behind a closed panel', async () => {
    const user = await answering();
    await user.keyboard('{Escape}');
    go('/jobs');
    expect(chat.signal?.aborted).toBe(false);
    await say('text', { delta: ' Ασφάλεια.' });
    await user.click(opener());
    expect(await screen.findByText('Άνοιξε την Ασφάλεια.')).toBeInTheDocument();
  });

  it('stops everything on the way to the sign-in page', async () => {
    await answering();
    go('/login');
    expect(panel()).toBeNull();
    expect(chat.signal?.aborted).toBe(true);
  });
});

describe('on a phone, where the panel covers the page', () => {
  beforeEach(() => {
    signIn();
    narrow(true);
  });

  it('steps aside for the page a link opens, and the answer goes on', async () => {
    const user = await answering();
    await say('citations', { items: [CITATION], dropped: 0, uncited: false });
    await user.click(await screen.findByRole('link', { name: /Πολιτική απορρήτου/ }));
    expect(panel()).toHaveAttribute('data-state', 'closed');
    // The reader goes to the page that was asked for, not back to the button of the widget.
    expect(screen.getByRole('main')).toHaveFocus();
    expect(chat.signal?.aborted).toBe(false);
  });

  it('stays for a link that opens another tab', async () => {
    const user = await answering();
    await say('citations', { items: [CITATION], dropped: 0, uncited: false });
    await user.keyboard('{Control>}');
    await user.click(await screen.findByRole('link', { name: /Πολιτική απορρήτου/ }));
    await user.keyboard('{/Control}');
    expect(panel()).toHaveAttribute('data-state', 'open');
  });
});

describe('the end of a session', () => {
  beforeEach(() => signIn());

  it.each(['/client/projects', '/policies'])('signing out at %s stops the answer at once', async (path) => {
    await answering(path);
    act(() => forgetUser()); // the page leaves for /login only after the server has answered
    expect(panel()).toBeNull();
    expect(launchers()).toHaveLength(0);
    expect(chat.signal?.aborted).toBe(true);
  });

  it('signing out in another tab does the same', async () => {
    await answering('/policies');
    otherTab(null);
    expect(panel()).toBeNull();
    expect(chat.signal?.aborted).toBe(true);
  });

  it.each([
    ['another user', tokenOf('nikos', 'CLIENT')],
    ['another role', tokenOf('maria', 'FREELANCER')],
  ])('%s starts with a new, closed widget', async (_, token) => {
    const user = await answering('/policies');
    const before = panel();
    otherTab(token);
    expect(chat.signal?.aborted).toBe(true);
    expect(panel()).toBeNull();
    expect(launchers()).toHaveLength(1);
    await user.click(opener());
    await waitFor(() => expect(panel()).not.toBeNull());
    expect(panel()).not.toBe(before);
    expect(screen.queryByText('Άνοιξε την')).toBeNull();
  });

  it('approval and sign-in in this tab are seen on the next page', () => {
    localStorage.clear();
    visit('/jobs');
    expect(launchers()).toHaveLength(0);
    signIn();
    go('/talent');
    expect(launchers()).toHaveLength(1);
  });
});
