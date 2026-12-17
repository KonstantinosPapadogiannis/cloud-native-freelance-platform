/**
 * The microphone, from the permission to the frames for the STT (§10). It runs in the one AudioContext of the
 * voice layer, so the speech of the assistant and the microphone share a clock, and the browser's echo
 * cancellation sees both. Sound reaches nothing but the frames: no recording is kept.
 */
import { createFramer } from './pcmFrames';
import { PCM_TAP, PCM_WORKLET_SOURCE } from './pcm-worklet';

export type MicCapture = { stop(): void };

/** `denied`: the user or the page settings said no, so voice goes on as listening only. */
export class MicError extends Error {
  constructor(readonly reason: 'denied' | 'unavailable') {
    super(reason);
    this.name = 'MicError';
  }
}

const loaded = new WeakSet<BaseAudioContext>();

async function loadWorklet(context: AudioContext) {
  if (loaded.has(context)) return;
  const url = URL.createObjectURL(new Blob([PCM_WORKLET_SOURCE], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
    loaded.add(context);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const aborted = () => new DOMException('Aborted', 'AbortError');

export async function openMic({
  context,
  onFrame,
  signal,
}: {
  context: AudioContext;
  onFrame(frame: Int16Array): void;
  signal: AbortSignal;
}): Promise<MicCapture> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unavailable');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    throw new MicError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
  }
  const release = () => stream.getTracks().forEach((t) => t.stop());
  if (signal.aborted) {
    release();
    throw aborted();
  }

  let node: AudioWorkletNode;
  let source: MediaStreamAudioSourceNode;
  try {
    await loadWorklet(context);
    if (signal.aborted) throw aborted();
    source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, PCM_TAP, { channelCount: 1, channelCountMode: 'explicit' });
  } catch (error) {
    release();
    throw error instanceof DOMException && error.name === 'AbortError' ? error : new MicError('unavailable');
  }

  const framer = createFramer(context.sampleRate, onFrame);
  let open = true;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => open && framer.push(e.data);
  source.connect(node);
  // Some browsers run a worklet only when it leads somewhere; its output is silent.
  node.connect(context.destination);

  return {
    stop() {
      if (!open) return;
      open = false;
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      release();
    },
  };
}
