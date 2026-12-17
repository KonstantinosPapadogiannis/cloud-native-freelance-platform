import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import type { ChatBlock, ProjectStatus } from '@/api/appTypes';
import * as session from '@/lib/session';
import { useUnreadMessages } from '@/hooks/useUnreadMessages';
import { SIGNED_OUT } from '@/lib/forgetUser';
import { UnsentNotice } from '../UnsentNotice';

vi.unmock('react-router-dom');
vi.unmock('axios');

vi.mock('@/api/app', () => ({
  MESSAGE_PAGE_SIZE: 50,
  getConversation: vi.fn(),
  getConversations: vi.fn(),
  getMessages: vi.fn(),
  markChatRead: vi.fn(),
  sendMessage: vi.fn(),
  sendAttachment: vi.fn(),
  getAttachment: vi.fn(),
}));

import * as app from '@/api/app';
import { ApiError } from '@/api/ApiError';
import { Messenger } from '../Messenger';

const m = vi.mocked(app);

class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 1;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor() {
    FakeSocket.instances.push(this);
    queueMicrotask(() => this.onopen?.());
  }
  send(d: string) {
    this.sent.push(d);
  }
  close() {}
  emit(event: object) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
}

describe('Messenger', () => {
  const conversation = (
    projectStatus: ProjectStatus,
    sendBlock: ChatBlock | null = projectStatus === 'IN_PROGRESS' ? null : 'PROJECT_CLOSED',
    freelancerUsername = 'manolis',
  ) => ({
    projectId: 7,
    projectTitle: 'Site',
    projectStatus,
    freelancerUsername,
    counterpartUsername: freelancerUsername,
    lastMessage: 'Γεια' as string | null,
    lastMessageAt: null,
    lastMessageSender: freelancerUsername as string | null,
    unreadCount: 0,
    canSend: sendBlock === null,
    sendBlock,
  });
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: false, media: query }));
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    localStorage.setItem('token', 't');
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'kostas', role: 'CLIENT' });
    const first = { ...conversation('IN_PROGRESS'), unreadCount: 2 };
    m.getConversations.mockResolvedValue([first]);
    m.getConversation.mockResolvedValue(first);
    m.getMessages.mockResolvedValue({
      total: 2,
      messages: [
        { id: 1, content: 'Γεια', sender: 'manolis', timestamp: '2026-11-26T10:00:00Z', readAt: null },
        { id: 2, content: 'Καλησπέρα', sender: 'kostas', timestamp: '2026-11-26T10:01:00Z', readAt: null },
      ],
    });
    m.markChatRead.mockResolvedValue();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.dispatchEvent(new Event(SIGNED_OUT)); // what did not go out outlives a render
  });

  it('lets the keyboard reach the scrolling message list', async () => {
    render(
      <MemoryRouter initialEntries={['/client/messages?project=7']}>
        <Messenger />
      </MemoryRouter>,
    );
    await screen.findByText('Καλησπέρα');
    const box = screen.getByRole('group', { name: el.app.messenger.title });
    expect(box).toHaveAttribute('tabindex', '0');
    expect(box).toHaveTextContent('Καλησπέρα');
  });

  it('updates live: new message, typing, read ticks and presence', async () => {
    render(
      <MemoryRouter initialEntries={['/client/messages?project=7']}>
        <Messenger />
      </MemoryRouter>,
    );
    expect(await screen.findByLabelText('2 μη αναγνωσμένα μηνύματα')).toBeInTheDocument();
    await screen.findByText('Καλησπέρα');
    const ws = FakeSocket.instances[0];
    await vi.waitFor(() => expect(ws.sent[0]).toContain('"type":"auth"'));
    act(() => ws.emit({ type: 'ready', username: 'kostas' }));

    // The unread incoming message is reported as read over the socket.
    await vi.waitFor(() => expect(ws.sent.some((f) => f.includes('"type":"read"'))).toBe(true));

    act(() => ws.emit({ type: 'typing', projectId: 7, freelancer: 'manolis', username: 'manolis', typing: true }));
    expect(await screen.findByText('manolis: πληκτρολογεί…')).toBeInTheDocument();

    act(() =>
      ws.emit({
        type: 'message',
        projectId: 7,
        freelancer: 'manolis',
        message: { id: 3, content: 'Νέο live', sender: 'manolis', timestamp: '2026-11-26T10:03:00Z', readAt: null },
      }),
    );
    expect((await screen.findAllByText('Νέο live')).length).toBe(2); // thread bubble + conversation preview
    expect(screen.queryByText('manolis: πληκτρολογεί…')).not.toBeInTheDocument();

    act(() =>
      ws.emit({ type: 'read', projectId: 7, freelancer: 'manolis', reader: 'manolis', readAt: '2026-11-26T10:04:00Z' }),
    );
    expect(await screen.findByText(/Διαβάστηκε · /)).toBeInTheDocument();

    act(() => ws.emit({ type: 'presence', username: 'manolis', online: true }));
    expect(await screen.findByText('Συνδεδεμένος')).toBeInTheDocument();
  });

  it('reports every later incoming message as read while the thread stays open', async () => {
    render(
      <MemoryRouter initialEntries={['/client/messages?project=7']}>
        <Messenger />
      </MemoryRouter>,
    );
    await screen.findByText('Καλησπέρα');
    const ws = FakeSocket.instances[0];
    const readFrames = () => ws.sent.filter((f) => f.includes('"type":"read"')).length;
    act(() => ws.emit({ type: 'ready', username: 'kostas' }));
    await vi.waitFor(() => expect(readFrames()).toBe(1));

    for (const [id, content] of [
      [3, 'Πρώτο'],
      [4, 'Δεύτερο'],
    ] as const) {
      act(() =>
        ws.emit({
          type: 'message',
          projectId: 7,
          freelancer: 'manolis',
          message: { id, content, sender: 'manolis', timestamp: '2026-11-26T10:03:00Z', readAt: null },
        }),
      );
      await vi.waitFor(() => expect(readFrames()).toBe(id - 1));
    }
  });

  it('marks everything that arrived while the tab was hidden once it is visible again', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    render(
      <MemoryRouter initialEntries={['/client/messages?project=7']}>
        <Messenger />
      </MemoryRouter>,
    );
    await screen.findByText('Καλησπέρα');
    const ws = FakeSocket.instances[0];
    const readFrames = () => ws.sent.filter((f) => f.includes('"type":"read"')).length;
    act(() => ws.emit({ type: 'ready', username: 'kostas' }));
    const incoming = (id: number) =>
      act(() =>
        ws.emit({
          type: 'message',
          projectId: 7,
          freelancer: 'manolis',
          message: { id, content: `m${id}`, sender: 'manolis', timestamp: '2026-11-26T10:03:00Z', readAt: null },
        }),
      );
    incoming(3);
    expect(readFrames()).toBe(0);

    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(readFrames()).toBe(1);

    incoming(4);
    await vi.waitFor(() => expect(readFrames()).toBe(2));
    visibility.mockRestore();
  });

  const renderThread = () =>
    render(
      <MemoryRouter initialEntries={['/client/messages?project=7']}>
        <Messenger />
      </MemoryRouter>,
    );
  const closedNotice = 'Το project ολοκληρώθηκε. Η συζήτηση μένει διαθέσιμη μόνο για ανάγνωση.';

  it('makes the thread of a completed project read-only', async () => {
    m.getConversations.mockResolvedValue([conversation('COMPLETED')]);
    m.getConversation.mockResolvedValue(conversation('COMPLETED'));
    renderThread();
    expect(await screen.findByText(closedNotice)).toBeInTheDocument();
    expect(screen.getByLabelText('Μήνυμα')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Αποστολή' })).toBeDisabled();
  });

  it('closes the composer when a send is refused because the project was completed meanwhile', async () => {
    m.getConversations.mockResolvedValueOnce([conversation('IN_PROGRESS')]);
    m.getConversations.mockResolvedValue([conversation('COMPLETED')]);
    m.getConversation.mockResolvedValueOnce(conversation('IN_PROGRESS'));
    m.getConversation.mockResolvedValue(conversation('COMPLETED'));
    m.sendMessage.mockRejectedValue(new Error(el.errors.byCode.CHAT_UNAVAILABLE));
    renderThread();
    await screen.findByText('Καλησπέρα');
    expect(screen.queryByText(closedNotice)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'ακόμα εδώ;' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    await vi.waitFor(() => expect(screen.getByLabelText('Μήνυμα')).toBeDisabled());
    expect(screen.getAllByText(closedNotice)).toHaveLength(1);
  });

  it('shows times and days in Greek time wherever the browser is', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      m.getMessages.mockResolvedValue({
        total: 2,
        messages: [
          // 23:30 and 00:30 in Athens, the same afternoon in New York.
          { id: 1, content: 'Γεια', sender: 'manolis', timestamp: '2026-11-25T21:30:00Z', readAt: null },
          { id: 2, content: 'Καλησπέρα', sender: 'kostas', timestamp: '2026-11-25T22:30:00Z', readAt: null },
        ],
      });
      renderThread();
      await screen.findByText('Καλησπέρα');
      expect(screen.getByText(/^11:30\sμ\.μ\.$/)).toBeInTheDocument();
      expect(screen.getByText(/^12:30\sπ\.μ\.$/)).toBeInTheDocument();
      expect(screen.getByText(/25 Νοεμβρίου/)).toBeInTheDocument();
      expect(screen.getByText(/26 Νοεμβρίου/)).toBeInTheDocument();
    } finally {
      process.env.TZ = zone;
    }
  });

  it('sends on Enter and starts a new line on Shift+Enter', async () => {
    m.getConversations.mockResolvedValue([conversation('IN_PROGRESS')]);
    m.sendMessage.mockResolvedValue({
      id: 3,
      content: 'πρώτη\nδεύτερη',
      sender: 'kostas',
      timestamp: '2026-11-26T10:02:00Z',
      readAt: null,
    });
    renderThread();
    await screen.findByText('Καλησπέρα');
    const user = userEvent.setup();
    const box = screen.getByLabelText('Μήνυμα');
    await user.type(box, 'πρώτη{Shift>}{Enter}{/Shift}δεύτερη');
    expect(box).toHaveValue('πρώτη\nδεύτερη');
    expect(m.sendMessage).not.toHaveBeenCalled();
    await user.type(box, '{Enter}');
    expect(m.sendMessage).toHaveBeenCalledWith(7, 'manolis', 'πρώτη\nδεύτερη');
    expect(box).toHaveValue('');
  });

  const olderButton = 'Φόρτωση παλαιότερων μηνυμάτων';
  /** Message number n of a long thread; a higher number is newer. */
  const numbered = (n: number) => ({
    id: n,
    content: `μήνυμα ${n}`,
    sender: 'manolis',
    timestamp: new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString(),
    readAt: '2026-11-26T10:00:00Z',
  });
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => numbered(from + i));
  /** The server side of a thread with `total` messages, paged 50 at a time with page 0 the newest. */
  const serveThread = (total: () => number) =>
    m.getMessages.mockImplementation(async (_projectId, _freelancer, page = 0) => {
      const newest = total() - page * 50;
      return { total: total(), messages: range(Math.max(1, newest - 49), newest) };
    });
  /** Drops the socket and waits for the reconnect, which makes the thread fetch again. */
  const reconnect = async () => {
    const first = FakeSocket.instances[0];
    act(() => first.emit({ type: 'ready', username: 'kostas' }));
    act(() => first.onclose?.({ code: 1006 }));
    await vi.waitFor(() => expect(FakeSocket.instances).toHaveLength(2), { timeout: 3000 });
    act(() => FakeSocket.instances[1].emit({ type: 'ready', username: 'kostas' }));
  };
  const bubbles = () => screen.getAllByText(/^μήνυμα \d+$/).map((n) => n.firstChild?.textContent);

  it('does not show noMessages while loading', async () => {
    m.getMessages.mockReturnValue(new Promise(() => {}));
    renderThread();
    const thread = await screen.findByRole('region', { name: 'manolis' });
    expect(thread).toHaveTextContent(el.states.loading);
    expect(thread).not.toHaveTextContent(el.app.messenger.noMessages);
  });

  it('offers retry when history fails', async () => {
    m.getMessages.mockRejectedValueOnce(new ApiError(el.errors.network, null, null, null));
    renderThread();
    expect(await screen.findByRole('alert')).toHaveTextContent(el.errors.network);
    expect(screen.queryByText(el.app.messenger.noMessages)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: el.states.retry }));
    expect(await screen.findByText('Καλησπέρα')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps messages when a poll fails', async () => {
    renderThread();
    await screen.findByText('Καλησπέρα');
    m.getMessages.mockRejectedValue(new Error('down'));
    await reconnect();
    await vi.waitFor(() => expect(m.getMessages.mock.calls.length).toBeGreaterThan(1));
    await act(async () => {});
    expect(screen.getByText('Καλησπέρα')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('load older failure says so', async () => {
    serveThread(() => 120);
    renderThread();
    await screen.findByText('μήνυμα 120');
    m.getMessages.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    expect(await screen.findByRole('alert')).toHaveTextContent(el.app.messenger.olderFailed);
    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    await screen.findByText('μήνυμα 21');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('loads older pages on demand until the whole thread is shown', async () => {
    serveThread(() => 120);
    renderThread();
    await screen.findByText('μήνυμα 120');
    expect(screen.queryByText('μήνυμα 70')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    await screen.findByText('μήνυμα 21');
    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    await screen.findByText('μήνυμα 1');

    expect(bubbles()).toEqual(range(1, 120).map((x) => x.content));
    expect(screen.queryByRole('button', { name: olderButton })).not.toBeInTheDocument();
  });

  it('offers nothing older when the first page is the whole thread', async () => {
    renderThread();
    await screen.findByText('Καλησπέρα');
    expect(screen.queryByRole('button', { name: olderButton })).not.toBeInTheDocument();
  });

  it('keeps older pages and unsent bubbles when the thread reloads', async () => {
    let total = 60;
    serveThread(() => total);
    m.sendMessage.mockReturnValue(new Promise(() => undefined));
    renderThread();
    await screen.findByText('μήνυμα 60');
    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    await screen.findByText('μήνυμα 1');
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'ακόμα στέλνεται' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));

    total = 61;
    await reconnect();

    await screen.findByText('μήνυμα 61');
    expect(screen.getByText('μήνυμα 1')).toBeInTheDocument();
    expect(screen.getByText('ακόμα στέλνεται')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: olderButton })).not.toBeInTheDocument();
  });

  // Fading the bubble drops the time below 4.5:1; the clock icon already says the message is on its way.
  it('marks an unsent message with an icon, not by fading its text', async () => {
    m.sendMessage.mockReturnValue(new Promise(() => undefined));
    renderThread();
    await screen.findByText('Καλησπέρα');
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'στέλνεται τώρα' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));

    const bubble = (await screen.findByText('στέλνεται τώρα', { selector: 'li div' })) as HTMLElement;
    expect(bubble.className).not.toMatch(/(^|\s)opacity-/);
    expect(screen.getByLabelText(el.app.messenger.sending)).toBeInTheDocument();
  });

  it('leaves no hole when more than a page arrived while disconnected', async () => {
    let total = 60;
    serveThread(() => total);
    renderThread();
    await screen.findByText('μήνυμα 60');

    total = 200;
    await reconnect();
    await screen.findByText('μήνυμα 200');

    expect(bubbles()).toEqual(range(151, 200).map((x) => x.content));
    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    await screen.findByText('μήνυμα 101');
    expect(bubbles()).toEqual(range(101, 200).map((x) => x.content));
  });

  it('keeps the unread total of the navigation in step while open', async () => {
    function Total() {
      return <p data-testid="total">{useUnreadMessages(false)}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/client/messages']}>
        <Total />
        <Messenger />
      </MemoryRouter>,
    );
    await screen.findByLabelText('2 μη αναγνωσμένα μηνύματα'); // the list has arrived
    expect(screen.getByTestId('total')).toHaveTextContent('2');
    const ws = FakeSocket.instances[0];
    act(() => ws.emit({ type: 'unread', projectId: 7, freelancer: 'manolis', count: 5 }));
    expect(screen.getByTestId('total')).toHaveTextContent('5');
  });

  it('polls for messages while the socket is down and stops once it is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      m.getConversations.mockResolvedValue([conversation('IN_PROGRESS')]);
      renderThread();
      await screen.findByText('Καλησπέρα');
      const first = FakeSocket.instances[0];
      act(() => first.emit({ type: 'ready', username: 'kostas' }));
      act(() => first.onclose?.({ code: 1006 }));

      m.getMessages.mockResolvedValue({
        total: 1,
        messages: [
          { id: 9, content: 'Ήρθε με polling', sender: 'manolis', timestamp: '2026-11-26T11:00:00Z', readAt: null },
        ],
      });
      // The replacement socket never gets ready, so only polling can bring the message.
      await act(() => vi.advanceTimersByTimeAsync(8000));
      expect(await screen.findByText('Ήρθε με polling')).toBeInTheDocument();

      act(() => FakeSocket.instances[FakeSocket.instances.length - 1].emit({ type: 'ready', username: 'kostas' }));
      await act(() => vi.advanceTimersByTimeAsync(0));
      const calls = m.getMessages.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(24_000));
      expect(m.getMessages.mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });
  const announced = () => document.querySelector('[aria-live="polite"]')?.textContent;
  const incoming = (id: number, content: string, sender = 'manolis') =>
    act(() =>
      FakeSocket.instances[0].emit({
        type: 'message',
        projectId: 7,
        freelancer: 'manolis',
        message: { id, content, sender, timestamp: `2026-11-26T10:0${id}:00Z`, readAt: null },
      }),
    );

  it('announces only messages that arrive from the counterpart', async () => {
    renderThread();
    await screen.findByText('Καλησπέρα');
    expect(document.querySelector('ul[aria-live]')).toBeNull();
    expect(announced()).toBe('');
    incoming(3, 'Νέο live');
    expect(announced()).toBe('manolis: Νέο live');
    incoming(4, 'Δικό μου', 'kostas');
    expect(announced()).toBe('manolis: Νέο live');
  });

  it('announces the first message of an empty thread', async () => {
    m.getMessages.mockResolvedValue({ total: 0, messages: [] });
    renderThread();
    await screen.findByRole('region', { name: 'manolis' });
    await screen.findAllByText(el.app.messenger.noMessages);
    incoming(3, 'Πρώτο');
    expect(announced()).toBe('manolis: Πρώτο');
  });

  it('does not announce older pages', async () => {
    serveThread(() => 120);
    renderThread();
    await screen.findByText('μήνυμα 120');
    fireEvent.click(screen.getByRole('button', { name: olderButton }));
    await screen.findByText('μήνυμα 21');
    expect(announced()).toBe('');
  });

  it('keeps only list items in the message list', async () => {
    renderThread();
    const list = (await screen.findByText('Καλησπέρα')).closest('ul')!;
    expect([...list.children].every((c) => c.tagName === 'LI')).toBe(true);
  });

  // scrollIntoView would move the window too and push the message box off a phone screen.
  it('follows the newest message by scrolling the thread, not the window', async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(900);
    try {
      renderThread();
      const scroller = (await screen.findByText('Καλησπέρα')).closest('ul')!.parentElement!;
      scroller.scrollTop = 0;
      incoming(3, 'Νέο live');
      expect(scroller.scrollTop).toBe(900);
      expect(scrolled).toEqual([]);
    } finally {
      height.mockRestore();
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('stops the typing dots under reduced motion', async () => {
    renderThread();
    await screen.findByText('Καλησπέρα');
    act(() =>
      FakeSocket.instances[0].emit({
        type: 'typing',
        projectId: 7,
        freelancer: 'manolis',
        username: 'manolis',
        typing: true,
      }),
    );
    const dots = document.querySelectorAll('.animate-bounce');
    expect(dots).toHaveLength(3);
    dots.forEach((d) => expect(d).toHaveClass('motion-reduce:animate-none'));
  });

  const screenWidth = (narrow: boolean) => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({ matches: narrow, media: query }));
  };
  const row = () => screen.getByRole('button', { name: /Site/ });

  it('moves focus to the thread on a narrow screen and back to the conversation', async () => {
    screenWidth(true);
    render(
      <MemoryRouter initialEntries={['/client/messages']}>
        <Messenger />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Site/ }));
    expect(screen.getByRole('heading', { name: 'manolis' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: el.app.messenger.back }));
    expect(row()).toHaveFocus();
  });

  it('leaves focus on the conversation when both panes are visible', async () => {
    screenWidth(false);
    render(
      <MemoryRouter initialEntries={['/client/messages']}>
        <Messenger />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /Site/ }));
    await screen.findByText('Καλησπέρα');
    expect(row()).toHaveFocus();
  });

  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Messenger />
      </MemoryRouter>,
    );

  it('keeps two applicants of the same project apart', async () => {
    const eleni = { ...conversation('APPROVED', null, 'eleni'), lastMessage: 'Από Ελένη' };
    m.getConversations.mockResolvedValue([conversation('APPROVED', null), eleni]);
    m.getMessages.mockResolvedValue({
      total: 1,
      messages: [{ id: 5, content: 'Από Ελένη', sender: 'eleni', timestamp: '2026-11-26T10:00:00Z', readAt: null }],
    });
    renderAt('/client/messages?project=7&freelancer=eleni');
    await screen.findByRole('region', { name: 'eleni' });
    await vi.waitFor(() => expect(m.getMessages).toHaveBeenCalledWith(7, 'eleni', 0));
    const ws = FakeSocket.instances[0];
    act(() => ws.emit({ type: 'ready', username: 'kostas' }));
    await vi.waitFor(() =>
      expect(ws.sent.map((f) => JSON.parse(f))).toContainEqual({ type: 'read', projectId: 7, freelancer: 'eleni' }),
    );

    incoming(6, 'Μόνο για την άλλη συζήτηση');
    act(() => ws.emit({ type: 'typing', projectId: 7, freelancer: 'manolis', username: 'manolis', typing: true }));
    const thread = screen.getByRole('region', { name: 'eleni' });
    expect(thread).not.toHaveTextContent('Μόνο για την άλλη συζήτηση');
    expect(thread).not.toHaveTextContent(el.app.messenger.typingShort);
    expect(screen.getByRole('button', { name: /manolis/ })).toHaveTextContent('Μόνο για την άλλη συζήτηση');
    expect(screen.getByRole('button', { name: /eleni/ })).toHaveAttribute('aria-current', 'true');
    expect(m.getConversation).not.toHaveBeenCalled();
  });

  it('opens a conversation that has no messages yet', async () => {
    m.getConversations.mockResolvedValue([]);
    m.getConversation.mockResolvedValue({
      ...conversation('APPROVED', null, 'eleni'),
      lastMessage: null,
      lastMessageSender: null,
    });
    m.getMessages.mockResolvedValue({ total: 0, messages: [] });
    m.sendMessage.mockResolvedValue({
      id: 3,
      content: 'Γεια σου',
      sender: 'kostas',
      timestamp: '2026-11-26T10:02:00Z',
      readAt: null,
    });
    renderAt('/client/messages?project=7&freelancer=eleni');
    await screen.findByRole('region', { name: 'eleni' });
    expect(m.getConversation).toHaveBeenCalledWith(7, 'eleni');
    expect(screen.queryByText(el.app.messenger.empty)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'Γεια σου' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    expect(m.sendMessage).toHaveBeenCalledWith(7, 'eleni', 'Γεια σου');
  });

  const open = async () => {
    renderAt('/client/messages?project=7');
    await screen.findByText('Καλησπέρα');
  };
  const pick = (file: File) => fireEvent.change(screen.getByTestId('chat-file'), { target: { files: [file] } });

  it('does not accept a file of another type or over 5 MB', async () => {
    await open();
    pick(new File(['x'], 'run.exe'));
    expect(screen.getByRole('alert')).toHaveTextContent(el.app.messenger.fileType);
    const big = new File(['x'], 'big.pdf');
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 });
    pick(big);
    expect(screen.getByRole('alert')).toHaveTextContent(el.app.messenger.fileSize);
    expect(screen.queryByText('big.pdf')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Αποστολή' })).toBeDisabled();
  });

  it('sends a file on its own and shows the message that comes back', async () => {
    const file = new File(['%PDF-'], 'Τιμολόγιο.pdf', { type: 'application/pdf' });
    m.sendAttachment.mockResolvedValue({
      id: 3,
      content: '',
      sender: 'kostas',
      timestamp: '2026-11-26T10:02:00Z',
      readAt: null,
      attachment: { name: 'Τιμολόγιο.pdf', type: 'application/pdf', size: 5 },
    });
    await open();
    pick(file);
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    expect(m.sendAttachment).toHaveBeenCalledWith(7, 'manolis', file, '');
    expect(
      await screen.findByRole('button', { name: el.app.messenger.downloadFile('Τιμολόγιο.pdf') }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: el.app.messenger.removeFile('Τιμολόγιο.pdf') }),
    ).not.toBeInTheDocument();
  });

  it('keeps the file and the text when the send is refused', async () => {
    m.sendAttachment.mockRejectedValue(new ApiError('Δεν δέχεται νέα μηνύματα.', 409, 'CHAT_UNAVAILABLE', null));
    await open();
    pick(new File(['%PDF-'], 'Τιμολόγιο.pdf'));
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'Ορίστε.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Δεν δέχεται νέα μηνύματα.');
    expect(screen.getByLabelText('Μήνυμα')).toHaveValue('Ορίστε.');
    expect(screen.getByRole('button', { name: el.app.messenger.removeFile('Τιμολόγιο.pdf') })).toBeInTheDocument();
  });

  it('keeps what was typed meanwhile when a send fails', async () => {
    let refuse: (error: Error) => void = () => {};
    m.sendMessage.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    await open();
    const box = screen.getByLabelText('Μήνυμα');
    fireEvent.change(box, { target: { value: 'πρώτο' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    fireEvent.change(box, { target: { value: 'δεύτερο' } });
    await act(async () => refuse(new ApiError('Δοκίμασε ξανά.', 500, null, null)));
    expect(box).toHaveValue('πρώτο\nδεύτερο');
  });

  it('takes no second file while one is on its way, so a failed one comes back with its own caption', async () => {
    let refuse: (error: Error) => void = () => {};
    m.sendAttachment.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    await open();
    const attach = screen.getByRole('button', { name: el.app.messenger.attach });
    const box = screen.getByLabelText('Μήνυμα');
    pick(new File(['%PDF-'], 'Τιμολόγιο.pdf'));
    fireEvent.change(box, { target: { value: 'Ορίστε το τιμολόγιο.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    expect(attach).toBeDisabled();
    await act(async () => refuse(new ApiError('Δοκίμασε ξανά.', 500, null, null)));
    expect(attach).toBeEnabled();
    expect(screen.getByRole('button', { name: el.app.messenger.removeFile('Τιμολόγιο.pdf') })).toBeInTheDocument();
    expect(box).toHaveValue('Ορίστε το τιμολόγιο.');
  });

  /** A second conversation beside the first, to move away from it while something is on its way. */
  const openTwo = async () => {
    const other = { ...conversation('IN_PROGRESS', null, 'eleni'), projectId: 8, projectTitle: 'Logo' };
    m.getConversations.mockResolvedValue([{ ...conversation('IN_PROGRESS') }, other]);
    await open();
  };
  const show = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
  const attachButton = () => screen.getByRole('button', { name: el.app.messenger.attach });

  it('keeps a message that failed after the reader moved to another conversation', async () => {
    let refuse: (error: Error) => void = () => {};
    m.sendAttachment.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    await openTwo();
    pick(new File(['%PDF-'], 'Τιμολόγιο.pdf'));
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'Ορίστε το τιμολόγιο.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    show('eleni');
    await act(async () => refuse(new ApiError('Δοκίμασε ξανά.', 500, null, null)));
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent(el.app.messenger.unsent('manolis', 'Site'));
    expect(screen.getByLabelText('Μήνυμα')).toHaveValue('');

    fireEvent.click(within(notice).getByRole('button', { name: el.app.messenger.openChat }));
    await vi.waitFor(() => expect(screen.getByLabelText('Μήνυμα')).toHaveValue('Ορίστε το τιμολόγιο.'));
    expect(screen.getByRole('button', { name: el.app.messenger.removeFile('Τιμολόγιο.pdf') })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Δοκίμασε ξανά.');
    expect(screen.queryByText(el.app.messenger.unsent('manolis', 'Site'))).not.toBeInTheDocument();
  });

  it('still takes no second file after coming back to a conversation that is uploading', async () => {
    let finish: () => void = () => {};
    m.sendAttachment.mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve({ id: 3, content: '', sender: 'kostas', timestamp: '2026-11-26T10:05:00Z', readAt: null });
      }),
    );
    await openTwo();
    pick(new File(['%PDF-'], 'Τιμολόγιο.pdf'));
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    show('eleni');
    expect(attachButton()).toBeEnabled();
    show('manolis');
    await vi.waitFor(() => expect(attachButton()).toBeDisabled());
    await act(async () => finish());
    expect(attachButton()).toBeEnabled();
  });

  /** The messages page inside an app that has somewhere else to go. */
  const openInApp = async () => {
    const view = render(
      <MemoryRouter initialEntries={['/client/messages?project=7']}>
        <Link to="/client/dashboard">leave</Link>
        <Routes>
          <Route path="/client/messages" element={<Messenger />} />
          <Route path="/client/dashboard" element={<Link to="/client/messages?project=7">back</Link>} />
        </Routes>
        <UnsentNotice />
      </MemoryRouter>,
    );
    await screen.findByText('Καλησπέρα');
    return view;
  };
  const goTo = (link: 'leave' | 'back') => fireEvent.click(screen.getByRole('link', { name: link }));
  const send = (text: string) => {
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
  };
  const held = <T,>(mock: { mockReturnValue: (value: Promise<T>) => unknown }) => {
    const answer = {
      refuse: (() => {}) as (error: Error) => void,
      accept: (() => {}) as (value: T) => void,
    };
    mock.mockReturnValue(
      new Promise<T>((resolve, reject) => {
        answer.accept = resolve;
        answer.refuse = reject;
      }),
    );
    return answer;
  };
  const failure = () => new ApiError('Δοκίμασε ξανά.', 500, null, null);
  const saved = { id: 3, content: 'x', sender: 'kostas', timestamp: '2026-11-26T10:05:00Z', readAt: null };
  const notSent = () => el.app.messenger.unsent('manolis', 'Site');

  it('keeps a message that failed after the reader left the messages page, and says so there', async () => {
    const answer = held(m.sendAttachment);
    await openInApp();
    pick(new File(['%PDF-'], 'Τιμολόγιο.pdf'));
    send('Ορίστε το τιμολόγιο.');
    goTo('leave');
    await act(async () => answer.refuse(failure()));
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent(notSent());

    fireEvent.click(within(notice).getByRole('link', { name: el.app.messenger.openChat }));
    await vi.waitFor(() => expect(screen.getByLabelText('Μήνυμα')).toHaveValue('Ορίστε το τιμολόγιο.'));
    expect(screen.getByRole('button', { name: el.app.messenger.removeFile('Τιμολόγιο.pdf') })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Δοκίμασε ξανά.');
    expect(screen.queryByText(notSent(), { exact: false })).not.toBeInTheDocument();
  });

  it('keeps the paperclip locked after leaving the page while a file is on its way', async () => {
    const answer = held(m.sendAttachment);
    await openInApp();
    pick(new File(['%PDF-'], 'Τιμολόγιο.pdf'));
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    goTo('leave');
    goTo('back');
    await screen.findByText('Καλησπέρα');
    expect(attachButton()).toBeDisabled();
    await act(async () => answer.accept(saved));
    expect(attachButton()).toBeEnabled();
  });

  it('closes the floating notice and still gives the text back', async () => {
    const answer = held(m.sendMessage);
    await openInApp();
    send('πρώτο');
    goTo('leave');
    await act(async () => answer.refuse(failure()));
    fireEvent.click(screen.getByRole('button', { name: el.app.messenger.hideNotice }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    goTo('back');
    await vi.waitFor(() => expect(screen.getByLabelText('Μήνυμα')).toHaveValue('πρώτο'));
  });

  it('shows an unsent message only to the person who wrote it', async () => {
    const answer = held(m.sendMessage);
    await openInApp();
    send('ιδιωτικό');
    goTo('leave');
    await act(async () => answer.refuse(failure()));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    vi.mocked(session.getSession).mockReturnValue({ username: 'eleni', role: 'CLIENT' });
    goTo('back');
    await screen.findByText('Καλησπέρα');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Μήνυμα')).toHaveValue('');
  });

  it('asks before the tab is closed while a message is not out yet', async () => {
    const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    const answer = held(m.sendMessage);
    await openInApp();
    expect(asks()).toBe(false);
    send('πρώτο');
    expect(asks()).toBe(true);
    goTo('leave');
    await act(async () => answer.refuse(failure()));
    expect(asks()).toBe(true);
    // Signing out reloads the page and must not be held up.
    act(() => void window.dispatchEvent(new Event(SIGNED_OUT)));
    expect(asks()).toBe(false);
  });

  /** An image that arrives and finishes loading while the reader sits `fromBottom` px above the end. */
  const loadImage = async (fromBottom: number) => {
    URL.createObjectURL = vi.fn(() => 'blob:photo');
    URL.revokeObjectURL = vi.fn();
    let deliver: (data: Blob) => void = () => {};
    m.getAttachment.mockReturnValue(new Promise<Blob>((resolve) => (deliver = resolve)));
    await open();
    act(() =>
      FakeSocket.instances[0].emit({
        type: 'message',
        projectId: 7,
        freelancer: 'manolis',
        message: {
          id: 3,
          content: '',
          sender: 'manolis',
          timestamp: '2026-11-26T10:03:00Z',
          readAt: null,
          attachment: { name: 'photo.png', type: 'image/png', size: 10 },
        },
      }),
    );
    const box = screen.getByRole('group', { name: el.app.messenger.title });
    let height = 1000;
    Object.defineProperty(box, 'scrollHeight', { configurable: true, get: () => height });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 400 });
    box.scrollTop = 600 - fromBottom;
    fireEvent.scroll(box);
    await act(async () => deliver(new Blob(['x'])));
    height = 1144;
    fireEvent.load(await screen.findByRole('img', { name: 'photo.png' }));
    return box;
  };

  it('stays at the newest message when its image finishes loading', async () => {
    expect((await loadImage(0)).scrollTop).toBe(1144);
  });

  it('leaves a reader of older messages in place when an image loads', async () => {
    expect((await loadImage(300)).scrollTop).toBe(300);
  });

  it('names the file in the inbox and to screen readers when a message has no text', async () => {
    m.getAttachment.mockResolvedValue(new Blob(['x']));
    await open();
    const ws = FakeSocket.instances[0];
    act(() => ws.emit({ type: 'ready', username: 'kostas' }));
    act(() =>
      ws.emit({
        type: 'message',
        projectId: 7,
        freelancer: 'manolis',
        message: {
          id: 3,
          content: '',
          sender: 'manolis',
          timestamp: '2026-11-26T10:03:00Z',
          readAt: null,
          attachment: { name: 'brief.pdf', type: 'application/pdf', size: 10 },
        },
      }),
    );
    expect(screen.getByRole('button', { name: /manolis/ })).toHaveTextContent('brief.pdf');
    await vi.waitFor(() =>
      expect(document.querySelector('[aria-live="polite"].sr-only')).toHaveTextContent('manolis: brief.pdf'),
    );
  });

  it('says why a conversation cannot be opened', async () => {
    m.getConversations.mockResolvedValue([]);
    m.getConversation.mockRejectedValue(new ApiError('Δεν έχεις πρόσβαση.', 403, null, null));
    renderAt('/client/messages?project=7&freelancer=eleni');
    expect(await screen.findByRole('alert')).toHaveTextContent('Δεν έχεις πρόσβαση.');
  });

  it.each([
    ['APPROVED', 'APPLICATION_REJECTED', el.app.messenger.rejected],
    ['APPROVED', 'AWAITING_CLIENT', el.app.messenger.awaitingClient],
    ['EXPIRED', 'PROJECT_CLOSED', el.app.messenger.expired],
    ['COMPLETED', 'PROJECT_CLOSED', el.app.messenger.closed],
  ] as const)('explains why a %s / %s conversation is read-only', async (status, block, reason) => {
    m.getConversations.mockResolvedValue([conversation(status, block)]);
    m.getConversation.mockResolvedValue(conversation(status, block));
    renderThread();
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByLabelText('Μήνυμα')).toBeDisabled();
  });
});
