import { api } from './client';

/** The server's view of the current sign-in session, in seconds. */
export interface SessionStatus {
  idleTimeoutSeconds: number;
  expiresInSeconds: number;
}

export async function getSessionStatus(): Promise<SessionStatus> {
  return (await api.get<SessionStatus>('/api/session')).data;
}

/** Tells the server the user is still active; this is the only call that extends the session. */
export async function reportActivity(): Promise<SessionStatus> {
  return (await api.post<SessionStatus>('/api/session/activity')).data;
}

/** The rules every session follows, readable before signing in. */
export interface SessionPolicy {
  idleTimeoutMinutes: number;
}

export async function getSessionPolicy(): Promise<SessionPolicy> {
  return (await api.get<SessionPolicy>('/api/public/auth/session-policy')).data;
}

export { endServerSession } from './sessionEnd';
