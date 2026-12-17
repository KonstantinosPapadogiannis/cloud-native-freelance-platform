/** A WebSocket the test drives by hand, in the shape the STT client uses (§10). */

type Sent = { message_type: string; audio_base_64?: string; commit?: boolean; sample_rate?: number };

export class FakeWebSocket {
  static all: FakeWebSocket[] = [];
  static reset() {
    FakeWebSocket.all = [];
  }
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState = FakeWebSocket.CONNECTING;
  sent: Sent[] = [];
  closedByClient = false;
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.all.push(this);
  }

  send(data: string) {
    if (this.readyState !== FakeWebSocket.OPEN) throw new DOMException('not open', 'InvalidStateError');
    this.sent.push(JSON.parse(data) as Sent);
  }
  close() {
    this.closedByClient = true;
    this.readyState = FakeWebSocket.CLOSED;
  }

  /* ---- what the server does ---- */

  /** The socket opens and Scribe says the session started. */
  start() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.(new Event('open'));
    this.receive({ message_type: 'session_started', session_id: 's1' });
  }
  receive(message: Record<string, unknown>) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
  partial(text: string) {
    this.receive({ message_type: 'partial_transcript', text });
  }
  committed(text: string) {
    this.receive({ message_type: 'committed_transcript', text });
  }
  fail(type: string) {
    this.receive({ message_type: type, error: type });
  }
  /** The connection breaks without a word. */
  drop() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close', { code: 1006 }));
  }

  /** The audio chunks received, without the commit. */
  chunks() {
    return this.sent.filter((m) => m.message_type === 'input_audio_chunk' && !m.commit);
  }
  commits() {
    return this.sent.filter((m) => m.commit === true);
  }
  query() {
    return new URL(this.url).searchParams;
  }
}

/** A 100 ms frame of 16 kHz PCM16 whose samples all hold `value`. */
export const frame = (value: number) => new Int16Array(1600).fill(value);

/** The first sample of a chunk the client sent. */
export function firstSample(audioBase64: string) {
  const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
  return new DataView(bytes.buffer).getInt16(0, true);
}
