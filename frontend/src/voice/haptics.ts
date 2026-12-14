/**
 * The short pulse that goes with the opening of the microphone and the closing of voice (§8, «Ήχοι έναρξης και
 * τέλους, δόνηση»):
 * vibrate() on an Android phone; on an iPhone, which has no vibrate(), the tick of a switch control, an
 * unofficial way and best effort. Nothing on a computer. Call it inside the press it answers.
 */
export type Haptics = { pulse(kind: 'start' | 'stop'): void; dispose(): void };

/** The second pulse of the start on an iPhone, if iOS lets a tick through outside the press. */
const SECOND_TICK_MS = 70;

/** Read at the first pulse, so voice that never opens looks at nothing. */
function device() {
  const touch = navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)')?.matches === true;
  return {
    vibrates: touch && typeof navigator.vibrate === 'function',
    ios:
      /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  };
}

export function createHaptics(): Haptics {
  let found: ReturnType<typeof device> | null = null;
  let label: HTMLLabelElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function tick() {
    if (!label) {
      label = document.createElement('label');
      label.className = 'voice-haptic';
      label.setAttribute('aria-hidden', 'true');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.setAttribute('switch', '');
      toggle.tabIndex = -1;
      label.append(toggle);
      document.body.append(label);
    }
    label.click();
  }

  return {
    pulse(kind) {
      const { vibrates, ios } = (found ??= device());
      if (vibrates) navigator.vibrate(kind === 'start' ? [10, 60, 16] : [18]);
      else if (ios) {
        tick();
        if (kind === 'start') timer = setTimeout(tick, SECOND_TICK_MS);
      }
    },
    dispose() {
      clearTimeout(timer);
      label?.remove();
      label = null;
    },
  };
}
