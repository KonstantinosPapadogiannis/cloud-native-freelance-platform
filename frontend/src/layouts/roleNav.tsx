import {
  BriefcaseIcon,
  FileTextIcon,
  FlagIcon,
  FolderIcon,
  LayoutDashboardIcon,
  MailIcon,
  MessageCircleIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserIcon,
  UsersIcon,
} from 'lucide-react';
import type { Role } from '@/api/appTypes';
import el from '@/i18n/el';
import type { NavItem } from './AppLayout';

const { admin, client, freelancer } = el.app;
const security: NavItem = {
  to: '/account/security',
  label: el.oauth.security.nav,
  icon: <ShieldCheckIcon className="size-5" />,
};

/** The sidebar of each role. Shared pages, such as account security, show the one of whoever is signed in. */
export const roleNav: Record<Role, NavItem[]> = {
  ADMIN: [
    { to: '/admin/dashboard', label: admin.nav.overview, icon: <LayoutDashboardIcon className="size-5" /> },
    { to: '/admin/users', label: admin.nav.users, icon: <UsersIcon className="size-5" /> },
    { to: '/admin/projects', label: admin.nav.projects, icon: <FolderIcon className="size-5" /> },
    { to: '/admin/reports', label: admin.nav.reports, icon: <FlagIcon className="size-5" /> },
    { to: '/admin/emails', label: admin.nav.emails, icon: <MailIcon className="size-5" /> },
    security,
  ],
  CLIENT: [
    { to: '/client/dashboard', label: client.nav.overview, icon: <LayoutDashboardIcon className="size-5" /> },
    { to: '/client/projects', label: client.nav.projects, icon: <FolderIcon className="size-5" /> },
    { to: '/client/applications', label: client.nav.applications, icon: <FileTextIcon className="size-5" /> },
    { to: '/client/messages', label: client.nav.messages, icon: <MessageCircleIcon className="size-5" /> },
    { to: '/client/reports', label: client.nav.reports, icon: <FlagIcon className="size-5" /> },
    { to: '/client/profile', label: client.nav.profile, icon: <UserIcon className="size-5" /> },
    security,
  ],
  FREELANCER: [
    { to: '/freelancer/dashboard', label: freelancer.nav.overview, icon: <LayoutDashboardIcon className="size-5" /> },
    { to: '/freelancer/projects', label: freelancer.nav.find, icon: <SearchIcon className="size-5" /> },
    { to: '/freelancer/applications', label: freelancer.nav.applications, icon: <FileTextIcon className="size-5" /> },
    { to: '/freelancer/work', label: freelancer.nav.work, icon: <BriefcaseIcon className="size-5" /> },
    { to: '/freelancer/messages', label: freelancer.nav.messages, icon: <MessageCircleIcon className="size-5" /> },
    { to: '/freelancer/reports', label: freelancer.nav.reports, icon: <FlagIcon className="size-5" /> },
    { to: '/freelancer/profile', label: freelancer.nav.profile, icon: <UserIcon className="size-5" /> },
    security,
  ],
};
