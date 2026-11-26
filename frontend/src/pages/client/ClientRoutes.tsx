import { Navigate, Route, Routes } from 'react-router-dom';
import { FileTextIcon, FolderIcon, LayoutDashboardIcon, MessageCircleIcon, UserIcon } from 'lucide-react';
import el from '@/i18n/el';
import { RoleShell } from '@/layouts/RoleShell';
import type { NavItem } from '@/layouts/AppLayout';
import Overview from './Overview';
import Projects from './Projects';
import Applications from './Applications';
import Profile from './Profile';
import { Messenger } from '@/components/app/Messenger';

const t = el.app.client.nav;
const nav: NavItem[] = [
  { to: '/client/dashboard', label: t.overview, icon: <LayoutDashboardIcon className="size-5" /> },
  { to: '/client/projects', label: t.projects, icon: <FolderIcon className="size-5" /> },
  { to: '/client/applications', label: t.applications, icon: <FileTextIcon className="size-5" /> },
  { to: '/client/messages', label: t.messages, icon: <MessageCircleIcon className="size-5" /> },
  { to: '/client/profile', label: t.profile, icon: <UserIcon className="size-5" /> },
];

export default function ClientRoutes() {
  return (
    <Routes>
      <Route element={<RoleShell nav={nav} />}>
        <Route path="dashboard" element={<Overview />} />
        <Route path="projects" element={<Projects />} />
        <Route path="applications" element={<Applications />} />
        <Route path="messages" element={<Messenger />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/client/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
