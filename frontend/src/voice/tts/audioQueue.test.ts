import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioContext, fakeContext, pcm } from '../testing/fakeAudio';
import { createAudioQueue, type AudioQueue } from './audioQueue';

let queue: AudioQueue;
const blocked = vi.fn();

beforeEach(async () => {
  vi.useFakeTimers();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  queue = createAudioQueue({ onBlocked: blocked });
  await queue.unlock();
});

afterEach(() => {
  queue.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const watch = () => ({ onStart: vi.fn(), onEnd: vi.fn() });

describe('audioQueue', () => {
  it('makes no AudioContext until a user gesture unlocks it, and keeps one', async () => {
    FakeAudioContext.reset();
    const q = createAudioQueue({ onBlocked: blocked });
    expect(FakeAudioContext.all).toHaveLength(0);
    expect(q.context()).toBeNull();
    await q.unlock();
    await q.unlock();
    expect(FakeAudioContext.all).toHaveLength(1);
    expect(q.context()).toBe(fakeContext());
    q.close(800);
    expect(q.context()).toBeNull();
    await pass(700);
    expect(fakeContext().state).toBe('running');
    await pass(100);
    expect(fakeContext().state).toBe('closed');
  });

  it('plays the chunks of a sentence one after the other, without a gap', async () => {
    const track = queue.open(watch());
    track.push(pcm(0.1));
    track.push(pcm(0.2));
    track.end();
    const [a, b] = fakeContext().sources;
    expect(a.buffer!.sampleRate).toBe(24_000);
    expect(b.startedAt! - a.startedAt!).toBeCloseTo(0.1, 6);
  });

  it('joins a sample that arrived cut in two', () => {
    const track = queue.open(watch());
    const bytes = new Uint8Array(new Int16Array([16_384, -16_384, 8192]).buffer);
    track.push(bytes.slice(0, 3));
    track.push(bytes.slice(3));
    const samples = fakeContext().sources.flatMap((s) => [...s.buffer!.getChannelData(0)]);
    expect(samples).toEqual([0.5, -0.5, 0.25]);
  });

  it('reports when a sentence starts and ends, and how long it lasts', async () => {
    const w = watch();
    const track = queue.open(w);
    track.push(pcm(0.5));
    expect(w.onStart).not.toHaveBeenCalled();
    await pass(100);
    expect(w.onStart).toHaveBeenCalledTimes(1);
    expect(track.seconds()).toBeCloseTo(0.5);
    expect(track.complete()).toBe(false);
    track.end();
    expect(track.complete()).toBe(true);
    expect(w.onEnd).not.toHaveBeenCalled();
    await pass(520);
    expect(w.onEnd).toHaveBeenCalledTimes(1);
  });

  it('does not end a sentence that is still arriving', async () => {
    const w = watch();
    const track = queue.open(w);
    track.push(pcm(0.1));
    await pass(1500);
    expect(w.onEnd).not.toHaveBeenCalled();
    track.push(pcm(0.1));
    track.end();
    // The network was late: the rest is scheduled from now on, never in the past.
    expect(fakeContext().sources[1].startedAt).toBeGreaterThan(1.5);
    await pass(300);
    expect(w.onEnd).toHaveBeenCalledTimes(1);
  });

  it('queues the next sentence behind the one that plays', async () => {
    const first = watch();
    const second = watch();
    const a = queue.open(first);
    a.push(pcm(0.4));
    a.end();
    const b = queue.open(second);
    b.push(pcm(0.4));
    b.end();
    const [sa, sb] = fakeContext().sources;
    expect(sb.startedAt! - sa.startedAt!).toBeCloseTo(0.4, 6);
    await pass(300);
    expect(second.onStart).not.toHaveBeenCalled();
    await pass(250);
    expect(first.onEnd).toHaveBeenCalledTimes(1);
    expect(second.onStart).toHaveBeenCalledTimes(1);
  });

  it('ends a sentence without sound at once', async () => {
    const w = watch();
    queue.open(w).end();
    await pass(1);
    expect(w.onEnd).toHaveBeenCalledTimes(1);
  });

  it('counts only what has been heard: late chunks and output latency do not move it ahead', async () => {
    fakeContext().outputLatency = 0.1;
    const track = queue.open(watch());
    track.push(pcm(0.3));
    const start = fakeContext().sources[0].startedAt!;
    await pass((start + 0.1 + 0.2) * 1000);
    expect(track.heard()).toBeCloseTo(0.2, 2);
    await pass(1000);
    expect(track.heard()).toBeCloseTo(0.3, 2);
  });
});

describe('interrupting', () => {
  it('is silent within 150 ms, whatever was queued', async () => {
    const w = watch();
    const a = queue.open(w);
    for (let i = 0; i < 20; i++) a.push(pcm(0.25));
    a.end();
    const b = queue.open(watch());
    b.push(pcm(2));
    await pass(700);
    const ctx = fakeContext();
    const t = ctx.currentTime;
    expect(ctx.audibleAt(t)).toBe(true);
    queue.stop();
    for (let ms = 150; ms < 8000; ms += 50) expect(ctx.audibleAt(t + ms / 1000)).toBe(false);
  });

  it('fades for 30 ms instead of cutting with a click', async () => {
    queue.open(watch()).push(pcm(1));
    await pass(300);
    const ctx = fakeContext();
    const t = ctx.currentTime;
    queue.stop();
    expect(ctx.audibleAt(t + 0.02)).toBe(true);
    expect(ctx.audibleAt(t + 0.031)).toBe(false);
  });

  it('reports nothing more about what it stopped, and ignores chunks that still arrive', async () => {
    const w = watch();
    const track = queue.open(w);
    track.push(pcm(1));
    await pass(300);
    queue.stop();
    const count = fakeContext().sources.length;
    track.push(pcm(1));
    track.end();
    await pass(3000);
    expect(fakeContext().sources).toHaveLength(count);
    expect(w.onEnd).not.toHaveBeenCalled();
  });

  it('plays the next answer at full volume', async () => {
    queue.open(watch()).push(pcm(1));
    await pass(300);
    queue.stop();
    const w = watch();
    const track = queue.open(w);
    track.push(pcm(0.5));
    track.end();
    await pass(200);
    expect(w.onStart).toHaveBeenCalledTimes(1);
    expect(fakeContext().audibleAt(fakeContext().currentTime)).toBe(true);
  });
});

describe('a browser that does not play', () => {
  it('reports it within a second and a half, so no text stays waiting for sound', async () => {
    queue.close();
    FakeAudioContext.refuse = true;
    queue = createAudioQueue({ onBlocked: blocked });
    await queue.unlock();
    const w = watch();
    queue.open(w).push(pcm(1));
    await pass(1500);
    expect(blocked).toHaveBeenCalledTimes(1);
    expect(w.onStart).not.toHaveBeenCalled();
  });

  it('tries to resume when the context was put to sleep between answers', async () => {
    await fakeContext().suspend();
    const w = watch();
    queue.open(w).push(pcm(0.5));
    await pass(200);
    expect(w.onStart).toHaveBeenCalledTimes(1);
    expect(blocked).not.toHaveBeenCalled();
  });

  it('reports a clock that stops in the middle of a sentence', async () => {
    queue.open(watch()).push(pcm(3));
    await pass(500);
    FakeAudioContext.refuse = true;
    await fakeContext().suspend();
    await pass(1500);
    expect(blocked).toHaveBeenCalledTimes(1);
  });

  it('says so when the browser has no Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const q = createAudioQueue({ onBlocked: blocked });
    expect(await q.unlock()).toBe(false);
    q.open(watch()).push(pcm(1));
    await pass(1);
    expect(blocked).toHaveBeenCalledTimes(1);
    q.close();
  });
});
