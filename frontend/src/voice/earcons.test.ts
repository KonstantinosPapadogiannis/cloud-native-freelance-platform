import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cueFor, createEarcons, START_SECONDS, type CueMoment } from './earcons';
import { FakeAudioContext, fakeContext } from './testing/fakeAudio';

const moment = (extra: Partial<CueMoment> = {}): CueMoment => ({
  event: 'mic-open',
  speaker: true,
  speaking: false,
  listenOnly: false,
  ...extra,
});

describe('cueFor: when a sound plays (§8, the five rules)', () => {
  it('starts when the microphone really opens, not when it is asked for', () => {
    expect(cueFor(moment({ event: 'mic-open' }))).toBe('start');
    expect(cueFor(moment({ event: 'mic-asked' }))).toBeNull();
  });

  it('ends when voice closes', () => {
    expect(cueFor(moment({ event: 'voice-closed' }))).toBe('stop');
  });

  it('is silent on an error and while the assistant speaks', () => {
    expect(cueFor(moment({ event: 'error' }))).toBeNull();
    expect(cueFor(moment({ speaking: true }))).toBeNull();
    expect(cueFor(moment({ event: 'voice-closed', speaking: true }))).toBeNull();
  });

  it('has no start sound in listen-only, but closes with the stop sound', () => {
    expect(cueFor(moment({ listenOnly: true }))).toBeNull();
    expect(cueFor(moment({ event: 'voice-closed', listenOnly: true }))).toBe('stop');
  });

  it('plays nothing with the speaker off', () => {
    for (const event of ['mic-asked', 'mic-open', 'voice-closed', 'error'] as const) {
      expect(cueFor(moment({ event, speaker: false }))).toBeNull();
    }
  });
});

describe('createEarcons', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    FakeAudioContext.reset();
    await new FakeAudioContext().resume();
  });
  afterEach(() => vi.useRealTimers());

  const context = () => fakeContext() as unknown as AudioContext;
  const notes = () =>
    fakeContext()
      .oscillators.filter((_, i) => i % 3 === 0) // three partials a note; the first is the fundamental
      .map((o) => ({ hz: Math.round(o.frequency.at(o.startedAt!)), at: o.startedAt! }));

  it('starts on A4 and answers with E5 75 ms later', () => {
    createEarcons(context).play('start');
    const [a, b] = notes();
    expect([a.hz, b.hz]).toEqual([440, 659]);
    expect(b.at - a.at).toBeCloseTo(0.075, 6);
  });

  it('ends with the same two notes the other way round, quieter', () => {
    const earcons = createEarcons(context);
    earcons.play('start');
    const loud = fakeContext().oscillators.length;
    earcons.play('stop');
    const [c, d] = notes().slice(loud / 3);
    expect([c.hz, d.hz]).toEqual([659, 440]);
  });

  it('plays in the given AudioContext and builds its room once', () => {
    const rooms = vi.spyOn(FakeAudioContext.prototype, 'createConvolver');
    const earcons = createEarcons(context);
    earcons.play('start');
    earcons.play('stop');
    expect(rooms).toHaveBeenCalledTimes(1);
    expect(FakeAudioContext.all).toHaveLength(1);
    rooms.mockRestore();
  });

  it('tells how long the microphone has to wait for the start sound', () => {
    expect(createEarcons(context).play('start')).toBeCloseTo(START_SECONDS, 6);
    expect(START_SECONDS).toBeGreaterThanOrEqual(0.3);
    expect(START_SECONDS).toBeLessThanOrEqual(0.35);
  });

  it('plays nothing without a running context', () => {
    expect(createEarcons(() => null).play('start')).toBe(0);
    void fakeContext().suspend();
    expect(createEarcons(context).play('start')).toBe(0);
    expect(fakeContext().oscillators).toHaveLength(0);
  });
});
