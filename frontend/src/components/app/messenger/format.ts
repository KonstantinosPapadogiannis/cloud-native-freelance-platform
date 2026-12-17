import { TIME_ZONE } from '@/lib/format';
import type { Conversation } from '@/api/appTypes';

export const FALLBACK_POLL_MS = 8000;

/** Below the `lg` breakpoint only one pane is shown, so focus has to follow it. */
export const isNarrow = () => window.matchMedia('(max-width: 1023.98px)').matches;

export const day = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });

export const time = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('el-GR', {
        timeZone: TIME_ZONE,
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

export const nameOf = (c: Conversation) => c.counterpartName ?? c.counterpartUsername;
export const keyOf = (c: { projectId: number; freelancerUsername: string }) => `${c.projectId}/${c.freelancerUsername}`;
/** A message that did not go out: what the composer gets back, and where it belongs. */
export interface Unsent {
  content: string;
  file: File | null;
  error: string;
  projectId: number;
  freelancer: string;
  name: string;
  projectTitle: string;
}
export const matches = (c: Conversation, e: { projectId: number; freelancer: string }) =>
  c.projectId === e.projectId && c.freelancerUsername === e.freelancer;

/** Today shows the time, anything older shows the short date. */
export function listTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return day(d) === day(new Date())
    ? time(iso)
    : d.toLocaleDateString('el-GR', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' });
}

export function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('el-GR', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
