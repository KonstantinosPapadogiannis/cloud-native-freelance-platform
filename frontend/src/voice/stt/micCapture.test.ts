import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioContext } from '../testing/fakeAudio';
import { fakeMicrophone } from '../testing/fakeMic';
import { MicError, openMic } from './micCapture';
import { PCM_TAP } from './pcm-worklet';

let ctx: FakeAudioContext;
let mic: ReturnType<typeof fakeMicrophone>;
const frames = vi.fn<(f: Int16Array) => void>();
const open = (signal = new AbortController().signal) =>
  openMic({ context: ctx as unknown as AudioContext, onFrame: frames, signal });
const reason = (p: Promise<unknown>) =>
  p.then(
    () => 'opened',
    (e: unknown) => (e instanceof MicError ? e.reason : e instanceof DOMException ? e.name : String(e)),
  );

beforeEach(() => {
  FakeAudioContext.reset();
  ctx = new FakeAudioContext();
  mic = fakeMicrophone();
  frames.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('openMic', () => {
  it('asks for one channel with echo cancellation, and passes 100 ms frames on', async () => {
    await open();
    expect(mic.requests[0]).toEqual({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    expect(ctx.modules).toEqual(['blob:worklet-1']);
    expect(mic.blobs).toEqual(['text/javascript']);
    expect(mic.node()!.name).toBe(PCM_TAP);
    for (let i = 0; i < 5; i++) mic.node()!.hear(new Float32Array(960).fill(0.5)); // 100 ms at 48 kHz
    expect(frames).toHaveBeenCalledOnce();
    expect(frames.mock.calls[0][0]).toHaveLength(1600);
  });

  it('loads the worklet module once for the context', async () => {
    (await open()).stop();
    await open();
    expect(ctx.modules).toHaveLength(1);
  });

  it('lets the microphone go on stop, and passes nothing after it', async () => {
    const capture = await open();
    const node = mic.node()!;
    capture.stop();
    expect(mic.live()).toBe(false);
    node.hear(new Float32Array(4800));
    expect(frames).not.toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'unavailable'],
    ['NotReadableError', 'unavailable'],
  ])('reads %s as %s', async (name, why) => {
    mic.refuse = name;
    expect(await reason(open())).toBe(why);
  });

  it('counts a browser without a microphone as unavailable', async () => {
    vi.stubGlobal('navigator', Object.create(navigator, { mediaDevices: { value: undefined } }));
    expect(await reason(open())).toBe('unavailable');
  });

  it('lets go of a microphone that arrives after the press was taken back', async () => {
    mic.ask = true;
    const ctrl = new AbortController();
    const opening = reason(open(ctrl.signal));
    ctrl.abort();
    mic.allow();
    expect(await opening).toBe('AbortError');
    expect(mic.tracks).toHaveLength(1);
    expect(mic.live()).toBe(false);
  });
});
