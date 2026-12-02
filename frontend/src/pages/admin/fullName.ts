import type { AdminUser } from '@/api/appTypes';

/** The username is added only when it says something the name does not. */
export const fullName = (u: AdminUser) =>
  u.displayName === u.username ? u.username : `${u.displayName} (${u.username})`;
