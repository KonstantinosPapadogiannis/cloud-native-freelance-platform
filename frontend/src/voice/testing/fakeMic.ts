/**
 * A microphone for tests: getUserMedia, its tracks, and the object URL the worklet module is loaded from.
 * Call inside a test; vi.unstubAllGlobals() takes the stubs out.
 */
import { vi } from 'vitest';
import { FakeWorkletNode } from './fakeAudio';

export class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

export function fakeMicrophone() {
  const mic = {
    /** Name of the DOMException the next request gets, as a browser that refuses would give it. */
    refuse: null as string | null,
    /** The next request waits until `allow()`, as a browser asking the user does. */
    ask: false,
    tracks: [] as FakeTrack[],
    requests: [] as MediaStreamConstraints[],
    blobs: [] as string[],
    allow: () => undefined as void,
    /** The worklet of the microphone opened last. */
    node: () => FakeWorkletNode.all.at(-1),
    live: () => mic.tracks.some((t) => !t.stopped),
  };
  const getUserMedia = vi.fn((constraints: MediaStreamConstraints) => {
    mic.requests.push(constraints);
    if (mic.refuse) return Promise.reject(new DOMException('refused', mic.refuse));
    const track = new FakeTrack();
    mic.tracks.push(track);
    const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
    if (!mic.ask) return Promise.resolve(stream);
    return new Promise<MediaStream>((resolve) => (mic.allow = () => resolve(stream)));
  });
  // A computer: no touch, so no pulse. jsdom's getters work only on its own navigator, hence the copies.
  vi.stubGlobal(
    'navigator',
    Object.create(navigator, {
      mediaDevices: { value: { getUserMedia } },
      userAgent: { value: navigator.userAgent },
      platform: { value: navigator.platform },
      maxTouchPoints: { value: 0 },
    }),
  );
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: (blob: Blob) => {
        mic.blobs.push(blob.type);
        return `blob:worklet-${mic.blobs.length}`;
      },
      revokeObjectURL: vi.fn(),
    }),
  );
  return Object.assign(mic, { getUserMedia });
}
