import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import el from '@/i18n/el';
import * as session from '@/lib/session';

vi.unmock('react-router-dom');
vi.unmock('axios');

vi.mock('@/api/app', () => ({
  getConversations: vi.fn(),
  getMessages: vi.fn(),
  markChatRead: vi.fn(),
  sendMessage: vi.fn(),
}));

import * as app from '@/api/app';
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
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    localStorage.setItem('token', 't');
    vi.spyOn(session, 'getSession').mockReturnValue({ username: 'kostas', role: 'CLIENT' });
    m.getConversations.mockResolvedValue([
      {
        projectId: 7,
        projectTitle: 'Site',
        projectStatus: 'IN_PROGRESS',
        counterpartUsername: 'manolis',
        lastMessage: 'Γεια',
        lastMessageAt: null,
        lastMessageSender: 'manolis',
        unreadCount: 2,
      },
    ]);
    m.getMessages.mockResolvedValue([
      { id: 1, content: 'Γεια', sender: 'manolis', timestamp: '2026-11-26T10:00:00Z', readAt: null },
      { id: 2, content: 'Καλησπέρα', sender: 'kostas', timestamp: '2026-11-26T10:01:00Z', readAt: null },
    ]);
    m.markChatRead.mockResolvedValue();
  });
  afterEach(() => vi.unstubAllGlobals());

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

    act(() => ws.emit({ type: 'typing', projectId: 7, username: 'manolis', typing: true }));
    expect(await screen.findByText('Ο/Η manolis πληκτρολογεί…')).toBeInTheDocument();

    act(() =>
      ws.emit({
        type: 'message',
        projectId: 7,
        message: { id: 3, content: 'Νέο live', sender: 'manolis', timestamp: '2026-11-26T10:03:00Z', readAt: null },
      }),
    );
    expect((await screen.findAllByText('Νέο live')).length).toBe(2); // thread bubble + conversation preview
    expect(screen.queryByText('Ο/Η manolis πληκτρολογεί…')).not.toBeInTheDocument();

    act(() => ws.emit({ type: 'read', projectId: 7, reader: 'manolis', readAt: '2026-11-26T10:04:00Z' }));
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
  const conversation = (projectStatus: 'IN_PROGRESS' | 'COMPLETED') => ({
    projectId: 7,
    projectTitle: 'Site',
    projectStatus,
    counterpartUsername: 'manolis',
    lastMessage: 'Γεια',
    lastMessageAt: null,
    lastMessageSender: 'manolis',
    unreadCount: 0,
  });
  const closedNotice = 'Το project ολοκληρώθηκε. Η συζήτηση μένει διαθέσιμη μόνο για ανάγνωση.';

  it('makes the thread of a completed project read-only', async () => {
    m.getConversations.mockResolvedValue([conversation('COMPLETED')]);
    renderThread();
    expect(await screen.findByText(closedNotice)).toBeInTheDocument();
    expect(screen.getByLabelText('Μήνυμα')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Αποστολή' })).toBeDisabled();
  });

  it('closes the composer when a send is refused because the project was completed meanwhile', async () => {
    m.getConversations.mockResolvedValueOnce([conversation('IN_PROGRESS')]);
    m.getConversations.mockResolvedValue([conversation('COMPLETED')]);
    m.sendMessage.mockRejectedValue(new Error(el.errors.byCode.CHAT_UNAVAILABLE));
    renderThread();
    await screen.findByText('Καλησπέρα');
    expect(screen.queryByText(closedNotice)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Μήνυμα'), { target: { value: 'ακόμα εδώ;' } });
    fireEvent.click(screen.getByRole('button', { name: 'Αποστολή' }));
    await vi.waitFor(() => expect(screen.getByLabelText('Μήνυμα')).toBeDisabled());
    expect(screen.getAllByText(closedNotice)).toHaveLength(1);
  });
});

