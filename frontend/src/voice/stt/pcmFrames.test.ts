import { describe, expect, it } from 'vitest';
import { createFramer, FRAME_SAMPLES } from './pcmFrames';

const collect = (rate: number) => {
  const frames: Int16Array[] = [];
  return { frames, framer: createFramer(rate, (f) => frames.push(f)) };
};

describe('createFramer', () => {
  it('cuts 16 kHz sound into frames of 100 ms, carrying the rest to the next block', () => {
    const { frames, framer } = collect(16_000);
    framer.push(new Float32Array(1000).fill(0.5));
    expect(frames).toEqual([]);
    framer.push(new Float32Array(700).fill(0.5));
    expect(frames).toHaveLength(1);
    expect(frames[0]).toHaveLength(FRAME_SAMPLES);
    expect(frames[0][0]).toBe(Math.round(0.5 * 32_767));
  });

  it('brings 48 kHz down to 16 kHz by averaging each three samples', () => {
    const { frames, framer } = collect(48_000);
    const block = new Float32Array(4800);
    for (let i = 0; i < block.length; i++) block[i] = i % 3 === 0 ? 0.3 : 0;
    framer.push(block);
    expect(frames).toHaveLength(1);
    expect(frames[0].every((s) => s === Math.round(0.1 * 32_767))).toBe(true);
  });

  it('brings 44.1 kHz down to 1600 samples a tenth of a second', () => {
    const { frames, framer } = collect(44_100);
    for (let i = 0; i < 10; i++) framer.push(new Float32Array(4410).fill(-0.25));
    expect(frames).toHaveLength(10);
    expect(frames[9][1599]).toBe(Math.round(-0.25 * 32_768));
  });

  it('clips what is louder than full scale', () => {
    const { frames, framer } = collect(16_000);
    framer.push(new Float32Array(FRAME_SAMPLES).fill(3));
    framer.push(new Float32Array(FRAME_SAMPLES).fill(-3));
    expect([frames[0][0], frames[1][0]]).toEqual([32_767, -32_768]);
  });
});
