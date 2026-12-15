import { useSyncExternalStore } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { AssistantLauncher } from '@/components/assistant/AssistantLauncher';
import { SIGNED_OUT } from '@/lib/forgetUser';
import { getSession } from '@/lib/session';

/** Who the assistant works for: an approved user, as `username:role`. Null for a visitor or a pending account. */
function approvedUser(): string | null {
  const session = getSession();
  if (!session) return null;
  const { isVerified } = jwtDecode<{ isVerified?: boolean }>(localStorage.getItem('token')!);
  return isVerified ? `${session.username}:${session.role}` : null;
}

/** `storage` reports only what other tabs do; leaving in this tab has its own event. */
function watchSession(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(SIGNED_OUT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(SIGNED_OUT, onChange);
  };
}

/**
 * Holds the one assistant of a signed-in visit. It sits above the pages, so an answer, written or spoken, goes on
 * while the user moves between them. The key ties it to the user: signing out or signing in as someone else
 * removes it together with its conversation, its stream and its voice.
 */
export function SignedInLayout() {
  useLocation(); // signing in happens on another page, so every navigation reads the session again
  const user = useSyncExternalStore(watchSession, approvedUser);
  return (
    <>
      <Outlet />
      {user && <AssistantLauncher key={user} variant="pill" />}
    </>
  );
}
