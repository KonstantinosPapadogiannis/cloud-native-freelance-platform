/**
 * The real AssistantPanel with the real voice layer, on fake sound and a fake network. The test file itself has to
 * mock the modules around them (router, session, memory, flag), because vi.mock works per file.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, vi } from 'vitest';
import AssistantPanel from '@/components/assistant/AssistantPanel';
import el from '@/i18n/el';
import { UI } from '../strings';
import { FakeAudioContext, pcm } from './fakeAudio';
import { stubHighlights } from './fakeHighlights';

type Sound = {
  seconds?: number;
  /** HTTP status and code of a refusal. */
  status?: number;
  code?: string;
  /** The connection drops after this many chunks of 100 ms. */
  cutAfter?: number;
  /** The server never answers. */
  silent?: boolean;
};

export function fakeNetwork() {
  const enc = new TextEncoder();
  const requests: Array<{ url: string; body: unknown }> = [];
  const net = {
    requests,
    enabled: true,
    sound: (() => ({})) as (text: string) => Sound,
    /** HTTP status and code of a refused STT token. */
    stt: { status: 200, code: '' },
    chat: null as ReadableStreamDefaultController<Uint8Array> | null,
    to: (path: string) => requests.filter((r) => r.url === path),
    spoken: () => net.to('/api/voice/speech').map((r) => (r.body as { text: string }).text),
  };
  const answers: Record<string, (body: unknown, signal?: AbortSignal | null) => Promise<Response>> = {
    '/api/voice/config': () => Promise.resolve(Response.json({ enabled: net.enabled })),
    '/assistant/chat': (_, signal) =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(ctrl) {
              net.chat = ctrl;
              signal?.addEventListener('abort', () => ctrl.error(new DOMException('Aborted', 'AbortError')));
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      ),
    '/api/voice/stt-token': () => {
      const { status, code } = net.stt;
      if (status !== 200) return Promise.resolve(Response.json({ code }, { status }));
      return Promise.resolve(
        Response.json({
          token: `stt-secret-${net.to('/api/voice/stt-token').length}`,
          expiresAt: '2099-01-01T00:00:00Z',
          url: 'wss://stt.example/v1/speech-to-text/realtime',
          query: { model_id: 'scribe_v2_realtime', language_code: 'el', keyterms: ['ErgoHub'] },
        }),
      );
    },
    '/api/voice/speech': (body) => {
      const { seconds = 1, status = 200, code, cutAfter, silent } = net.sound((body as { text: string }).text);
      if (silent) return new Promise(() => undefined);
      if (status !== 200) return Promise.resolve(Response.json({ code }, { status }));
      const chunks = Math.round(seconds * 10);
      let sent = 0;
      return Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            pull(ctrl) {
              if (sent === cutAfter) ctrl.error(new TypeError('network'));
              else if (sent++ < chunks) ctrl.enqueue(pcm(0.1));
              else ctrl.close();
            },
          }),
          { status: 200, headers: { 'X-Voice-Request-Id': `req-${requests.length}` } },
        ),
      );
    },
  };
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    requests.push({ url: input, body });
    return answers[input]?.(body, init?.signal) ?? Promise.reject(new TypeError(`unexpected request: ${input}`));
  });
  return Object.assign(net, {
    /** One event of the answer, as the assistant streams it. */
    async say(event: string, data: unknown = {}) {
      await act(async () => {
        net.chat?.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        if (event === 'done') net.chat?.close();
        await vi.advanceTimersByTimeAsync(0);
      });
    },
  });
}

export const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

export function setUpPanel() {
  vi.useFakeTimers();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  localStorage.setItem('token', 'tok');
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: false,
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  return { net: fakeNetwork(), highlights: stubHighlights() };
}

export function tearDownPanel() {
  cleanup(); // while the fakes are still there for it
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
}

/** Lets lazy chunks, effects and the config request settle. */
export async function settle() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(1);
    });
  }
}

const page = (open: boolean) => (
  <MemoryRouter initialEntries={['/client/projects']}>
    <AssistantPanel role="CLIENT" open={open} onClose={() => {}} />
  </MemoryRouter>
);

export async function renderPanel() {
  const view = render(page(true));
  await settle();
  /** As the launcher does it: the panel stays mounted. */
  const show = (open: boolean) => act(async () => view.rerender(page(open)));
  return { ...view, show };
}

export const button = (name: string) => screen.getByRole('button', { name });
export const press = (name: string) => act(async () => fireEvent.click(button(name)));
export const composer = () => screen.getByLabelText<HTMLTextAreaElement>(el.assistant.inputLabel);
export const log = () => screen.getByRole('log');
export const line = () => document.querySelector('.voice-line')?.textContent;
export const sound = () => FakeAudioContext.all.at(-1);
export const audible = () => {
  const ctx = sound();
  return ctx !== undefined && ctx.audibleAt(ctx.currentTime);
};

/** From a closed voice, through the consent card, to listening only. */
export async function openVoice() {
  await press(UI.open);
  await press(UI.listenOnly);
  expect(line()).toBeDefined();
  await pass(1500); // the opening sound, if one plays
}

export async function ask(text = 'Ποια έργα είναι ανοιχτά;') {
  await act(async () => fireEvent.change(composer(), { target: { value: text } }));
  await act(async () => fireEvent.submit(composer().closest('form')!));
  await pass(1);
}
