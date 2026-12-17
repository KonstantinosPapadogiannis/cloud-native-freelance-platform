/**
 * Plays the speech of the assistant (§10: raw PCM16, 24 kHz, mono) as it arrives, sentence after sentence. It
 * holds the only AudioContext of the voice layer; the earcons play in it too. It knows nothing about text: the
 * speaker decides what is queued, and a track reports when its sentence starts and ends for the listener.
 */

export const SPEECH_RATE = 24_000;
const BYTES_PER_SAMPLE = 2;

/** Head start for the first chunk, so a small network delay does not break the sentence. */
const LEAD = 0.06;
/** Fade of an interruption (§4): short enough to feel instant, long enough not to click. */
const FADE = 0.03;
/** How long the audio clock may stand still while something is queued. */
const STALL_MS = 1000;
const CHECK_MS = 250;

export type TrackEvents = { onStart(): void; onEnd(): void };

export type Track = {
  push(chunk: Uint8Array): void;
  /** No more chunks: the sentence ends when what was pushed has been heard. */
  end(): void;
  /** Seconds of sound received so far; the sentence's duration once `complete()`. */
  seconds(): number;
  complete(): boolean;
  /** Seconds of this sentence the listener has heard. */
  heard(): number;
};

export type AudioQueue = {
  /** Creates or resumes the AudioContext. Browsers allow it only inside a user gesture. */
  unlock(): Promise<boolean>;
  context(): AudioContext | null;
  /** The next sentence. Its sound follows everything already queued. */
  open(events: TrackEvents): Track;
  /** Interrupts: silent after the 30 ms fade, everything queued is dropped and reports nothing more. */
  stop(): void;
  /** Stops and lets the context go after `lingerMs`, so the fade and a closing earcon are still heard. */
  close(lingerMs?: number): void;
};

type Chunk = { at: number; seconds: number };
type Entry = { events: TrackEvents; chunks: Chunk[]; done: boolean; started: boolean; dropped: boolean };

function toSamples(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Float32Array(bytes.byteLength / BYTES_PER_SAMPLE);
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * BYTES_PER_SAMPLE, true) / 32_768;
  return samples;
}

export function createAudioQueue({ onBlocked }: { onBlocked(): void }): AudioQueue {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let sources: AudioBufferSourceNode[] = [];
  let entries: Entry[] = [];
  /** When the sound scheduled so far runs out, on the context's clock. */
  let free = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastClock = -1;
  let lastMoved = 0;

  /** The moment the listener hears now: what left the context a little earlier. */
  const heardNow = () => (ctx ? ctx.currentTime - (ctx.outputLatency || 0) : 0);

  function drop() {
    entries.forEach((e) => (e.dropped = true));
    entries = [];
    clearTimeout(timer);
    timer = undefined;
    lastClock = -1;
  }

  function giveUp() {
    stop();
    onBlocked();
  }

  /** Reports what is due and sleeps until the next moment something can be. */
  function check() {
    clearTimeout(timer);
    timer = undefined;
    if (!ctx) return;
    if (ctx.currentTime !== lastClock) {
      lastClock = ctx.currentTime;
      lastMoved = performance.now();
    } else if (performance.now() - lastMoved >= STALL_MS) {
      giveUp();
      return;
    }
    const now = heardNow();
    let next = CHECK_MS / 1000;
    while (entries.length) {
      const entry = entries[0];
      const [first] = entry.chunks;
      const last = entry.chunks[entry.chunks.length - 1];
      if (first && !entry.started) {
        if (first.at > now) {
          next = Math.min(next, first.at - now);
          break;
        }
        entry.started = true;
        entry.events.onStart();
        if (entry.dropped) return; // the listener interrupted from inside the event
      }
      const ends = last ? last.at + last.seconds : 0;
      if (!entry.done || ends > now) {
        if (entry.done) next = Math.min(next, ends - now);
        break;
      }
      entries.shift();
      entry.events.onEnd();
      if (entry.dropped) return;
    }
    if (entries.length) timer = setTimeout(check, Math.max(1, Math.ceil(next * 1000)));
    else lastClock = -1;
  }

  function wake() {
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    if (lastClock < 0) lastMoved = performance.now();
    clearTimeout(timer);
    timer = setTimeout(check, 0);
  }

  function schedule(entry: Entry, samples: Float32Array<ArrayBuffer>) {
    if (!ctx) return;
    if (!out) {
      out = ctx.createGain();
      out.connect(ctx.destination);
    }
    const buffer = ctx.createBuffer(1, samples.length, SPEECH_RATE);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    const at = free > ctx.currentTime ? free : ctx.currentTime + LEAD;
    source.start(at);
    source.onended = () => {
      sources = sources.filter((s) => s !== source);
    };
    sources.push(source);
    const seconds = samples.length / SPEECH_RATE;
    free = at + seconds;
    entry.chunks.push({ at, seconds });
  }

  function stop() {
    drop();
    if (ctx && out) {
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(1, now);
      out.gain.linearRampToValueAtTime(0, now + FADE);
      sources.forEach((s) => s.stop(now + FADE));
    }
    out = null; // the next sentence gets its own gain, at full volume
    sources = [];
    free = 0;
  }

  return {
    async unlock() {
      if (typeof AudioContext === 'undefined') return false;
      ctx ??= new AudioContext({ latencyHint: 'interactive' });
      if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
      return ctx?.state === 'running';
    },
    context: () => ctx,
    open(events) {
      const entry: Entry = { events, chunks: [], done: false, started: false, dropped: false };
      let half = new Uint8Array(0);
      entries.push(entry);
      return {
        push(chunk) {
          if (entry.dropped || entry.done) return;
          if (!ctx) {
            giveUp();
            return;
          }
          const bytes = new Uint8Array(half.length + chunk.length);
          bytes.set(half);
          bytes.set(chunk, half.length);
          const whole = bytes.length - (bytes.length % BYTES_PER_SAMPLE);
          half = bytes.slice(whole);
          if (whole) schedule(entry, toSamples(bytes.subarray(0, whole)));
          wake();
        },
        end() {
          if (entry.dropped) return;
          entry.done = true;
          wake();
        },
        seconds: () => entry.chunks.reduce((sum, c) => sum + c.seconds, 0),
        complete: () => entry.done,
        heard() {
          const now = heardNow();
          return entry.chunks.reduce((sum, c) => sum + Math.min(c.seconds, Math.max(0, now - c.at)), 0);
        },
      };
    },
    stop,
    close(lingerMs = FADE * 1000) {
      stop();
      const closing = ctx;
      ctx = null;
      if (closing) setTimeout(() => void closing.close().catch(() => undefined), lingerMs);
    },
  };
}
