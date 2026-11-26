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
    REPORT_STATUS_CHANGED: '/client/projects',
  },
  FREELANCER: {
    APPLICATION_ACCEPTED: '/freelancer/applications',
    APPLICATION_REJECTED: '/freelancer/applications',
    PROJECT_COMPLETED: '/freelancer/work',
    NEW_MESSAGE: '/freelancer/messages',
    REVIEW_RECEIVED: '/freelancer/work',
    REPORT_STATUS_CHANGED: '/freelancer/work',
  },
};

/** Where a notification leads for the given role; falls back to that role's dashboard. */
export function notificationTarget(type: string, role: Role): string {
  return routes[role][type] ?? `/${role.toLowerCase()}/dashboard`;
}
