/**
 * Turns the microphone's float samples, at whatever rate the AudioContext runs, into the frames the STT takes:
 * mono PCM16 at 16 kHz, 100 ms each (§10). The rate is brought down by averaging the samples that fall into each
 * output sample: plain enough for speech, and it keeps the higher frequencies from folding back.
 */
import { STT_RATE } from './scribeClient';

export const FRAME_SAMPLES = STT_RATE / 10;

export type Framer = { push(block: Float32Array): void };

const toInt16 = (x: number) => Math.round(x < 0 ? Math.max(x, -1) * 32_768 : Math.min(x, 1) * 32_767);

export function createFramer(rate: number, onFrame: (frame: Int16Array) => void): Framer {
  const step = rate / STT_RATE;
  let frame = new Int16Array(FRAME_SAMPLES);
  let filled = 0;
  /** Input samples seen so far, and where the current output sample ends among them. */
  let seen = 0;
  let edge = step;
  let sum = 0;
  let count = 0;

  return {
    push(block) {
      for (const x of block) {
        sum += x;
        count++;
        seen++;
        if (seen < edge) continue;
        frame[filled++] = toInt16(sum / count);
        sum = 0;
        count = 0;
        edge += step;
        if (filled === FRAME_SAMPLES) {
          onFrame(frame);
          frame = new Int16Array(FRAME_SAMPLES);
          filled = 0;
        }
      }
    },
  };
}
