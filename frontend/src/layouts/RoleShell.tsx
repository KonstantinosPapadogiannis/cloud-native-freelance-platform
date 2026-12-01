import { Link } from 'react-router-dom';
import { LogOutIcon } from 'lucide-react';
import el from '@/i18n/el';
import { getSession, logout } from '@/lib/session';
import { useHeaderProfile } from '@/hooks/useHeaderProfile';
import { useUnreadMessages } from '@/hooks/useUnreadMessages';
import { Avatar } from '@/components/public/Avatar';
import { NotificationBell } from '@/components/app/NotificationBell';
import { IdleSessionGuard } from '@/components/app/IdleSessionGuard';
import { AssistantLauncher } from '@/components/assistant/AssistantLauncher';
import { Button } from '@/components/ui/button';
import { AppLayout, type NavItem } from './AppLayout';

const profileLink = (role: string) =>
  role === 'FREELANCER' || role === 'CLIENT' ? `/${role.toLowerCase()}/profile` : `/${role.toLowerCase()}/dashboard`;

/** Dashboard frame shared by all roles: sidebar nav, notifications, signed-in user and logout. */
export function RoleShell({ nav }: { nav: NavItem[] }) {
  const session = getSession();
  const profile = useHeaderProfile(session?.role);
  const unread = useUnreadMessages(session?.role === 'CLIENT' || session?.role === 'FREELANCER');
  const items = nav.map((item) => (item.to.endsWith('/messages') ? { ...item, unread } : item));
  const actions = (
    <>
      <NotificationBell />
      {session && (
        <Link
          to={profileLink(session.role)}
          className="hidden items-center gap-2 rounded-full pr-2 hover:bg-surface sm:flex"
        >
          <Avatar name={profile.name ?? session.username} src={profile.avatarUrl} className="size-9" />
          <span className="flex flex-col leading-tight">
            <span className="max-w-48 truncate text-sm font-semibold">{profile.name ?? session.username}</span>
            <span className="text-xs text-ink-3">{el.app.roles[session.role]}</span>
          </span>
        </Link>
      )}
      <Button variant="outline" size="sm" onClick={logout} aria-label={el.app.logout}>
        <LogOutIcon />
        <span className="max-sm:sr-only">{el.app.logout}</span>
      </Button>
    </>
  );
  return (
    <>
      <AppLayout nav={items} actions={actions} />
      {session && <AssistantLauncher variant="pill" />}
      {session && <IdleSessionGuard />}
    </>
  );
}
