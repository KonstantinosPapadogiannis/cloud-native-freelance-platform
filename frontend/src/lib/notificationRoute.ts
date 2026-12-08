import type { Role } from '@/api/appTypes';

const routes: Record<Role, Record<string, string>> = {
  ADMIN: {
    USER_REGISTERED: '/admin/users',
    PROJECT_SUBMITTED: '/admin/projects',
    REPORT_SUBMITTED: '/admin/reports',
    REPORT_STATUS_CHANGED: '/admin/reports',
  },
  CLIENT: {
    APPLICATION_RECEIVED: '/client/applications',
    PROJECT_COMPLETED: '/client/projects',
    NEW_MESSAGE: '/client/messages',
    REVIEW_RECEIVED: '/client/projects',
    PROJECT_APPROVED: '/client/projects',
    PROJECT_DENIED: '/client/projects',
    REPORT_STATUS_CHANGED: '/client/reports',
    REPORT_REPLY_ADDED: '/client/reports',
    REPORT_REPLY_UPDATED: '/client/reports',
  },
  FREELANCER: {
    APPLICATION_ACCEPTED: '/freelancer/applications',
    APPLICATION_REJECTED: '/freelancer/applications',
    PROJECT_COMPLETED: '/freelancer/work',
    NEW_MESSAGE: '/freelancer/messages',
    REVIEW_RECEIVED: '/freelancer/work',
    REPORT_STATUS_CHANGED: '/freelancer/reports',
    REPORT_REPLY_ADDED: '/freelancer/reports',
    REPORT_REPLY_UPDATED: '/freelancer/reports',
  },
};

/** Where a notification leads for the given role; falls back to that role's dashboard. */
export function notificationTarget(type: string, role: Role, params: Record<string, string> = {}): string {
  const path = routes[role][type] ?? `/${role.toLowerCase()}/dashboard`;
  // The messenger opens the conversation named in the query.
  if (type !== 'NEW_MESSAGE' || !params.projectId) return path;
  const query = new URLSearchParams({ project: params.projectId });
  // Older notifications name only the project; the messenger then opens its default conversation.
  if (params.freelancer) query.set('freelancer', params.freelancer);
  return `${path}?${query}`;
}
