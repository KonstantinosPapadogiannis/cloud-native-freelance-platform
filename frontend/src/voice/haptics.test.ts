import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHaptics } from './haptics';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0';

const vibrate = vi.fn();
/** A navigator with some of its read-only fields set. */
const navigatorWith = (fields: Record<string, unknown>) =>
  Object.create(
    navigator,
    Object.fromEntries(Object.entries(fields).map(([k, value]) => [k, { value }])),
  ) as Navigator;
function device({ agent, touch, canVibrate }: { agent: string; touch: number; canVibrate: boolean }) {
  vi.stubGlobal(
    'navigator',
    navigatorWith({
      userAgent: agent,
      platform: agent.includes('iPhone') ? 'iPhone' : 'Linux',
      maxTouchPoints: touch,
      vibrate: canVibrate ? vibrate : undefined,
    }),
  );
}
const toggles = () => document.querySelectorAll<HTMLInputElement>('.voice-haptic input');

beforeEach(() => {
  vi.useFakeTimers();
  vibrate.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('haptics', () => {
  it('vibrates the two pulses of the start and the one of the end on an Android phone', () => {
    device({ agent: ANDROID, touch: 5, canVibrate: true });
    const h = createHaptics();
    h.pulse('start');
    h.pulse('stop');
    expect(vibrate.mock.calls).toEqual([[[10, 60, 16]], [[18]]]);
    expect(toggles()).toHaveLength(0);
  });

  it('taps a switch on an iPhone, once more 70 ms into the start', () => {
    device({ agent: IPHONE, touch: 5, canVibrate: false });
    const h = createHaptics();
    const flips: boolean[] = [];
    h.pulse('start');
    const toggle = toggles()[0];
    toggle.addEventListener('change', () => flips.push(toggle.checked));
    expect(toggle.getAttribute('switch')).toBe('');
    expect(toggle.tabIndex).toBe(-1);
    expect(toggle.closest('label')!.getAttribute('aria-hidden')).toBe('true');
    vi.advanceTimersByTime(70);
    h.pulse('stop');
    expect(flips).toEqual([false, true]);
    h.dispose();
    expect(toggles()).toHaveLength(0);
  });

  it('counts an iPad that calls itself a Mac as an iPhone', () => {
    device({ agent: DESKTOP, touch: 5, canVibrate: false });
    vi.stubGlobal('navigator', navigatorWith({ platform: 'MacIntel', maxTouchPoints: 5 }));
    createHaptics().pulse('stop');
    expect(toggles()).toHaveLength(1);
  });

  it('does nothing on a computer, even where vibrate exists', () => {
    device({ agent: DESKTOP, touch: 0, canVibrate: true });
    const h = createHaptics();
    h.pulse('start');
    h.pulse('stop');
    expect(vibrate).not.toHaveBeenCalled();
    expect(toggles()).toHaveLength(0);
  });
});
