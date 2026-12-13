/**
 * T1 baseline for voice mode: with voice off the panel must render exactly as on a510cf3
 * and send exactly the same chat body. Captured before any voice code exists; never update
 * this snapshot with -u on the voice branch.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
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

import el from '@/i18n/el';
import AssistantPanel from '../AssistantPanel';

const SSE = [
  'event: conversation\ndata: {"id":"c-voice-off"}\n\n',
  'event: text\ndata: {"delta":"Βρήκα δύο ανοιχτά έργα "}\n\n',
  'event: text\ndata: {"delta":"στην κατηγορία σου."}\n\n',
  'event: citations\ndata: {"items":[{"slug":"terms","version":3,"clauseId":"4.2","title":"Όροι χρήσης, ενότητα 4.2","url":"/terms#4.2"}]}\n\n',
  'event: done\ndata: {}\n\n',
];

function sseResponse(): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      for (const chunk of SSE) ctrl.enqueue(enc.encode(chunk));
      ctrl.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

function mockMotion() {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: false,
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.setItem('token', 'tok');
  vi.mocked(memory.listConversations).mockReset().mockResolvedValue([]);
  vi.mocked(memory.getConversation).mockReset();
  vi.mocked(memory.deleteConversation).mockReset().mockResolvedValue(undefined);
  mockMotion();
  fetchMock = vi.fn().mockImplementation(() => Promise.resolve(sseResponse()));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={['/client/projects']}>
      <AssistantPanel role="CLIENT" onClose={() => {}} />
    </MemoryRouter>,
  );
}

describe('AssistantPanel with voice off (T1 baseline)', () => {
  it('renders the idle panel exactly as the baseline', async () => {
    const { container } = renderPanel();
    await screen.findByText(el.assistant.suggestions.CLIENT[0]);
    expect(container).toMatchSnapshot();
  });

  it('sends the same streamChat body and renders the same answer', async () => {
    const user = userEvent.setup();
    const { container } = renderPanel();
    const box = await screen.findByLabelText(el.assistant.inputLabel);
    await user.type(box, 'Ποια έργα είναι ανοιχτά;{Enter}');
    await screen.findByText(/στην κατηγορία σου\./);
    await waitFor(() => expect(screen.getByLabelText(el.assistant.inputLabel)).not.toBeDisabled());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/assistant/chat');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer tok' });
    expect(JSON.parse(init.body as string)).toMatchSnapshot('streamChat body');
    expect(container).toMatchSnapshot('after answer');
  });
});
