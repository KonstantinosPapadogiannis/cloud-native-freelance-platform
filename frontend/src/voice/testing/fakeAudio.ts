/**
 * A stand-in for the browser's AudioContext, for tests only. Its clock follows performance.now(), so fake timers
 * move the sound and the code that waits for it together. It records what was scheduled and can tell what would
 * be heard at any moment.
 */
type Ramp = { kind: 'set' | 'ramp' | 'target'; value: number; at: number };

export class FakeParam {
  events: Ramp[] = [];
  constructor(
    private base: number,
    private now: () => number,
  ) {}
  get value() {
    return this.at(this.now());
  }
  set value(v: number) {
    this.base = v;
    this.events = [];
  }
  setValueAtTime(value: number, at: number) {
    this.events.push({ kind: 'set', value, at });
  }
  linearRampToValueAtTime(value: number, at: number) {
    this.events.push({ kind: 'ramp', value, at });
  }
  setTargetAtTime(value: number, at: number) {
    this.events.push({ kind: 'target', value, at });
  }
  cancelScheduledValues(at: number) {
    this.events = this.events.filter((e) => e.at < at);
  }
  at(t: number): number {
    let value = this.base;
    let since = 0;
    for (const e of this.events) {
      if (e.kind === 'ramp') {
        if (t < e.at) return t <= since ? value : value + ((e.value - value) * (t - since)) / (e.at - since);
      } else if (t < e.at) return value;
      value = e.value;
      since = e.at;
    }
    return value;
  }
}

class FakeNode {
  outputs: FakeNode[] = [];
  constructor(readonly context: FakeAudioContext) {}
  connect(to: FakeNode) {
    this.outputs.push(to);
    return to;
  }
  disconnect() {
    this.outputs = [];
  }
  protected param(value: number) {
    return new FakeParam(value, () => this.context.currentTime);
  }
}

class FakeGain extends FakeNode {
  gain = this.param(1);
}

class FakeBuffer {
  private data: Float32Array[];
  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  get duration() {
    return this.length / this.sampleRate;
  }
  getChannelData(c: number) {
    return this.data[c];
  }
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  startedAt: number | null = null;
  stoppedAt = Infinity;
  start(at = 0) {
    this.startedAt = Math.max(at, this.context.currentTime);
  }
  stop(at = 0) {
    if (this.startedAt === null) throw new DOMException('not started', 'InvalidStateError');
    this.stoppedAt = Math.min(this.stoppedAt, Math.max(at, this.context.currentTime));
  }
  get endsAt() {
    return Math.min(this.stoppedAt, (this.startedAt ?? 0) + (this.buffer?.duration ?? Infinity));
  }
}

export class FakeOscillator extends FakeSource {
  type = 'sine';
  frequency = this.param(440);
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = this.param(350);
  Q = this.param(1);
}

class FakeCompressor extends FakeNode {
  threshold = this.param(-24);
  knee = this.param(30);
  ratio = this.param(12);
  attack = this.param(0.003);
  release = this.param(0.25);
}

class FakeConvolver extends FakeNode {
  buffer: FakeBuffer | null = null;
}

/** The microphone's way in. */
export class FakeStreamSource extends FakeNode {
  constructor(
    context: FakeAudioContext,
    readonly mediaStream: MediaStream,
  ) {
    super(context);
  }
}

/** Stands where the code looks for AudioWorkletNode; `hear` plays the worklet posting a block of samples. */
export class FakeWorkletNode extends FakeNode {
  static all: FakeWorkletNode[] = [];
  port: { onmessage: ((e: { data: Float32Array }) => void) | null } = { onmessage: null };
  constructor(
    context: FakeAudioContext,
    readonly name: string,
    readonly options?: AudioWorkletNodeOptions,
  ) {
    super(context);
    FakeWorkletNode.all.push(this);
  }
  hear(samples: Float32Array) {
    this.port.onmessage?.({ data: samples });
  }
}

export class FakeAudioContext {
  static all: FakeAudioContext[] = [];
  /** State a new context starts in; `resume()` gets it to 'running' unless `refuse` is set. */
  static refuse = false;
  state: AudioContextState = 'suspended';
  sampleRate = 48_000;
  outputLatency = 0;
  destination: FakeNode = new FakeNode(this);
  sources: FakeSource[] = [];
  oscillators: FakeOscillator[] = [];
  /** Addresses of the worklet modules added. */
  modules: string[] = [];
  audioWorklet = {
    addModule: (url: string) => {
      this.modules.push(url);
      return Promise.resolve();
    },
  };
  private ran = 0;
  private since = 0;

  constructor(readonly options?: AudioContextOptions) {
    FakeAudioContext.all.push(this);
  }
  static reset() {
    FakeAudioContext.all = [];
    FakeAudioContext.refuse = false;
    FakeWorkletNode.all = [];
  }
  get currentTime() {
    return this.ran + (this.state === 'running' ? (performance.now() - this.since) / 1000 : 0);
  }
  resume() {
    if (this.state === 'suspended' && !FakeAudioContext.refuse) {
      this.since = performance.now();
      this.state = 'running';
    }
    return Promise.resolve();
  }
  /** What a phone call or a blocked autoplay does: the clock stands still. */
  suspend() {
    this.ran = this.currentTime;
    if (this.state === 'running') this.state = 'suspended';
    return Promise.resolve();
  }
  close() {
    this.ran = this.currentTime;
    this.state = 'closed';
    return Promise.resolve();
  }
  createGain() {
    return new FakeGain(this);
  }
  createBiquadFilter() {
    return new FakeFilter(this);
  }
  createDynamicsCompressor() {
    return new FakeCompressor(this);
  }
  createConvolver() {
    return new FakeConvolver(this);
  }
  createBuffer(channels: number, length: number, rate: number) {
    return new FakeBuffer(channels, length, rate);
  }
  createBufferSource() {
    const s = new FakeSource(this);
    this.sources.push(s);
    return s;
  }
  createMediaStreamSource(stream: MediaStream) {
    return new FakeStreamSource(this, stream);
  }
  createOscillator() {
    const o = new FakeOscillator(this);
    this.oscillators.push(o);
    return o;
  }

  /** Whether a speech source would be heard at `t` (seconds), through every gain on its way out. */
  audibleAt(t: number): boolean {
    const gainTo = (node: FakeNode, g: number): number => {
      const here = node instanceof FakeGain ? g * node.gain.at(t) : g;
      if (node === this.destination) return here;
      return Math.max(0, ...node.outputs.map((o) => gainTo(o, here)));
    };
    return [...this.sources, ...this.oscillators].some(
      (s) => s.startedAt !== null && t >= s.startedAt && t < s.endsAt && gainTo(s, 1) > 0.001,
    );
  }
}

/** Puts the fake where the code looks for AudioContext. Call inside a test; vi.unstubAllGlobals() takes it out. */
export const fakeContext = () => FakeAudioContext.all[FakeAudioContext.all.length - 1];

/** PCM16 at 24 kHz: `seconds` of a steady tone-like value, loud enough to count as sound. */
export function pcm(seconds: number, value = 8000): Uint8Array {
  const samples = new Int16Array(Math.round(seconds * 24_000)).fill(value);
  return new Uint8Array(samples.buffer);
}
