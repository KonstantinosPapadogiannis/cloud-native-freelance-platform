/**
 * The two sounds of voice mode (§8, «Ξύλο»), made with Web Audio: a marimba-like A4 then E5 when the microphone
 * opens, the same two notes the other way round when voice closes. No audio file. The values are the approved ones
 * of docs/superpowers/reports/2026-12-13-voice-earcons.html; change them there first.
 */

export type Cue = 'start' | 'stop';

export type CueMoment = {
  event: 'mic-asked' | 'mic-open' | 'voice-closed' | 'error';
  speaker: boolean;
  /** The assistant's voice is being heard right now. */
  speaking: boolean;
  listenOnly: boolean;
};

/** Which sound belongs to a moment, if any (§8, «Πότε παίζουν»). */
export function cueFor({ event, speaker, speaking, listenOnly }: CueMoment): Cue | null {
  if (!speaker || speaking) return null;
  if (event === 'mic-open') return listenOnly ? null : 'start';
  return event === 'voice-closed' ? 'stop' : null;
}

/** Scheduling margin before the first note. */
const AHEAD = 0.03;
/** From `play('start')` until the sound no longer disturbs: only then may microphone audio leave for the STT. */
export const START_SECONDS = 0.3 + AHEAD;

const A4 = 440;
const E5 = 659.255;
const SECOND_NOTE = 0.075;
/** Level that brings the start sound to -20 dB, below the assistant's voice. */
const TRIM = 0.596;
/** Partials of a wooden bar: frequency ratio, amplitude, share of the duration. */
const WOOD: ReadonlyArray<readonly [ratio: number, amp: number, share: number]> = [
  [1, 1, 1],
  [3.93, 0.3, 0.22],
  [9.4, 0.06, 0.1],
];

/** Same noise every time, so the sound never varies. */
function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

/** A short room, a gentle low-pass and a light compressor; returns where the notes go in. */
function room(ctx: AudioContext): AudioNode {
  const bus = ctx.createGain();
  const wet = ctx.createGain();
  const reverb = ctx.createConvolver();
  const lowpass = ctx.createBiquadFilter();
  const compressor = ctx.createDynamicsCompressor();
  const master = ctx.createGain();

  const rate = ctx.sampleRate;
  const tail = ctx.createBuffer(2, Math.floor(rate * 0.6), rate);
  for (let c = 0; c < 2; c++) {
    const samples = tail.getChannelData(c);
    const next = noise(7 + c);
    let y = 0;
    for (let i = 0; i < samples.length; i++) {
      y += (next() - y) * 0.3;
      samples[i] = y * Math.exp(-i / (rate * 0.12));
    }
  }
  reverb.buffer = tail;
  wet.gain.value = 0.14;
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 8500;
  lowpass.Q.value = 0.5;
  compressor.threshold.value = -20;
  compressor.knee.value = 10;
  compressor.ratio.value = 2.5;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.15;
  master.gain.value = TRIM;

  bus.connect(lowpass);
  bus.connect(reverb);
  reverb.connect(wet);
  wet.connect(lowpass);
  lowpass.connect(compressor);
  compressor.connect(master);
  master.connect(ctx.destination);
  return bus;
}

/** The knock of the mallet: 20 ms of filtered noise. */
function knock(ctx: AudioContext, out: AudioNode, at: number, gain: number, hz: number) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * 0.02), rate);
  const samples = buffer.getChannelData(0);
  const next = noise(11);
  for (let i = 0; i < samples.length; i++) samples[i] = next() * Math.exp(-i / (rate * 0.0025));
  const source = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const level = ctx.createGain();
  source.buffer = buffer;
  band.type = 'bandpass';
  band.frequency.value = hz;
  band.Q.value = 1.4;
  level.gain.value = gain;
  source.connect(band);
  band.connect(level);
  level.connect(out);
  source.start(at);
}

function bar(ctx: AudioContext, out: AudioNode, at: number, hz: number, gain: number, seconds: number) {
  for (const [ratio, amp, share] of WOOD) {
    const osc = ctx.createOscillator();
    const level = ctx.createGain();
    const length = (seconds * share) / Math.sqrt(ratio);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz * ratio, at);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(gain * amp, at + 0.004);
    level.gain.setTargetAtTime(0, at + 0.004, length / 4.6);
    osc.connect(level);
    level.connect(out);
    osc.start(at);
    osc.stop(at + length * 1.7 + 0.02);
  }
}

const NOTES: Record<Cue, (ctx: AudioContext, out: AudioNode, at: number) => void> = {
  start(ctx, out, at) {
    knock(ctx, out, at, 0.05, 2400);
    bar(ctx, out, at, A4, 0.3, 0.3);
    knock(ctx, out, at + SECOND_NOTE, 0.05, 2600);
    bar(ctx, out, at + SECOND_NOTE, E5, 0.27, 0.32);
  },
  stop(ctx, out, at) {
    knock(ctx, out, at, 0.04, 2600);
    bar(ctx, out, at, E5, 0.22, 0.28);
    knock(ctx, out, at + SECOND_NOTE, 0.035, 2400);
    bar(ctx, out, at + SECOND_NOTE, A4, 0.22, 0.3);
  },
};

export type Earcons = {
  /** Plays a sound and returns the seconds microphone audio has to wait for it: 0 when nothing plays. */
  play(cue: Cue): number;
};

/** `context` gives the audio queue's AudioContext: the layer never holds two. */
export function createEarcons(context: () => AudioContext | null): Earcons {
  let built: { ctx: AudioContext; bus: AudioNode } | null = null;
  return {
    play(cue) {
      const ctx = context();
      if (!ctx || ctx.state !== 'running') return 0;
      if (built?.ctx !== ctx) built = { ctx, bus: room(ctx) };
      NOTES[cue](ctx, built.bus, ctx.currentTime + AHEAD);
      return cue === 'start' ? START_SECONDS : 0;
    },
  };
}
