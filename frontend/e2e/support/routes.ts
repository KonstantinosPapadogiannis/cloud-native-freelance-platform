/** The routes and the way into them, shared by the layout and accessibility checks. */
import type { Page } from '@playwright/test';
import type { Role } from './longData';

export const themes = ['light', 'dark'] as const;

export const publicRoutes = ['/', '/talent', '/jobs', '/how-it-works', '/login', '/register', '/forgot-password', '/reset-password?token=e2e', '/pending', '/no-such-page'];

export const roleRoutes: Record<Role, string[]> = {
  ADMIN: ['dashboard', 'users', 'projects', 'reports'].map((p) => `/admin/${p}`),
  CLIENT: ['dashboard', 'projects', 'applications', 'messages', 'profile'].map((p) => `/client/${p}`),
  FREELANCER: ['dashboard', 'projects', 'applications', 'work', 'messages', 'profile'].map((p) => `/freelancer/${p}`),
};

export const slug = (path: string) => path.split('?')[0].replace(/^\//, '').replace(/\//g, '-') || 'landing';

export async function open(page: Page, path: string, theme: string, token?: string) {
  await page.addInitScript(
    ([t, jwt]) => {
      localStorage.setItem('ergohub.theme', t);
      if (jwt) localStorage.setItem('token', jwt);
    },
    [theme, token ?? ''] as const,
  );
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}
