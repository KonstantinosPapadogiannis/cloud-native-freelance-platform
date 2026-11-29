import { useCallback, useEffect, useRef, useState } from 'react';
import { getSessionStatus, reportActivity, type SessionStatus } from '@/api/session';
import { setIdleTimeout } from '@/api/client';
import { logout, subjectOf } from '@/lib/session';
import { DEADLINE_KEY, REPORTED_KEY } from '@/lib/forgetUser';

const ACTIVITY_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart', 'scroll'] as const;
const TICK_MS = 1_000;
/** A longer gap between two ticks means the computer slept or the tab was frozen. */
const SLEEP_GAP_MS = 5_000;
const RETRY_MS = 10_000;

function readNumber(key: string): number {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

function writeNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // storage blocked: this tab still works on its own
  }
}

export interface IdleSession {
  warning: boolean;
  secondsLeft: number;
  stay: () => Promise<void>;
  signOut: () => void;
}

/**
 * Follows the server's idle limit for the signed-in user. Activity is reported at most once per
 * min(60 s, idle/4); the warning opens min(120 s, idle/2) before the deadline. No tab signs out on its own
 * clock: at the deadline it asks the server, and the API client handles a SESSION_IDLE answer.
 */
export function useIdleSession(): IdleSession {
  const [warning, setWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const deadline = useRef(0);
  const idleMs = useRef(30 * 60_000);
  const warningRef = useRef(false);
  const checking = useRef(false);
  const nextCheck = useRef(0);

  const render = useCallback(() => {
    if (!deadline.current) return;
    const remaining = deadline.current - Date.now();
    const lead = Math.min(120_000, idleMs.current / 2);
    const warn = remaining <= lead;
    warningRef.current = warn;
    setWarning(warn);
    if (warn) setSecondsLeft(Math.max(0, Math.ceil(remaining / 1000)));
  }, []);

  const apply = useCallback(
    (status: SessionStatus) => {
      idleMs.current = status.idleTimeoutSeconds * 1000;
      setIdleTimeout(status.idleTimeoutSeconds);
      deadline.current = Date.now() + status.expiresInSeconds * 1000;
      writeNumber(DEADLINE_KEY, deadline.current);
      render();
    },
    [render],
  );

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      apply(await getSessionStatus());
      nextCheck.current = 0;
    } catch {
      // A network failure is retried; a refused session is handled by the API client's interceptor.
      nextCheck.current = Date.now() + RETRY_MS;
    } finally {
      checking.current = false;
    }
  }, [apply]);

  const report = useCallback(async () => {
    writeNumber(REPORTED_KEY, Date.now());
    try {
      apply(await reportActivity());
    } catch {
      // the next activity or the deadline check tries again
    }
  }, [apply]);

  useEffect(() => {
    void check();
    let lastTick = Date.now();

    const tick = window.setInterval(() => {
      const now = Date.now();
      const slept = now - lastTick > SLEEP_GAP_MS;
      lastTick = now;
      if (slept || (deadline.current && now >= deadline.current && now >= nextCheck.current)) {
        void check();
      }
      render();
    }, TICK_MS);

    const onActivity = () => {
      if (warningRef.current) return;
      const throttle = Math.min(60_000, idleMs.current / 4);
      if (Date.now() - readNumber(REPORTED_KEY) >= throttle) void report();
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'token' && e.newValue === null) {
        window.location.assign('/login');
      } else if (e.key === 'token' && subjectOf(e.oldValue) !== subjectOf(e.newValue)) {
        window.location.reload(); // someone else signed in: this tab still shows the previous user's screens
      } else if (e.key === DEADLINE_KEY) {
        const next = Number(e.newValue);
        if (Number.isFinite(next) && next > deadline.current) {
          deadline.current = next;
          render();
        }
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };

    const options = { capture: true, passive: true } as const;
    ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, onActivity, options));
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(tick);
      ACTIVITY_EVENTS.forEach((type) => window.removeEventListener(type, onActivity, options));
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [check, render, report]);

  const stay = useCallback(() => report(), [report]);
  const signOut = useCallback(() => {
    void logout();
  }, []);

  return { warning, secondsLeft, stay, signOut };
}
