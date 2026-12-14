/**
 * The code that runs in the audio thread: it hands the microphone's samples to the page in blocks of about
 * 20 ms, so the page is not woken for every 128 samples. It writes nothing to its output, which stays silent.
 * Kept as text and loaded from an object URL, so the build needs no separate worklet file.
 */
export const PCM_TAP = 'ergohub-pcm-tap';

export const PCM_WORKLET_SOURCE = `
const BLOCK = 1024;
class PcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BLOCK);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === BLOCK) {
        this.port.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(BLOCK);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('${PCM_TAP}', PcmTap);
`;
