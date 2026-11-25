import { LogOutIcon } from 'lucide-react';
import el from '@/i18n/el';
import { getSession, logout } from '@/lib/session';
import { Avatar } from '@/components/public/Avatar';
import { NotificationBell } from '@/components/app/NotificationBell';
import { Button } from '@/components/ui/button';
import { AppLayout, type NavItem } from './AppLayout';

/** Dashboard frame shared by all roles: sidebar nav, notifications, signed-in user and logout. */
export function RoleShell({ nav }: { nav: NavItem[] }) {
  const session = getSession();
  const actions = (
    <>
      <NotificationBell />
      {session && (
        <span className="hidden items-center gap-2 sm:flex">
          <Avatar name={session.username} className="size-9" />
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">{session.username}</span>
            <span className="text-xs text-ink-3">{el.app.roles[session.role]}</span>
          </span>
        </span>
      )}
      <Button variant="outline" size="sm" onClick={logout}>
        <LogOutIcon />
        {el.app.logout}
      </Button>
    </>
  );
  return <AppLayout nav={nav} actions={actions} />;
}
