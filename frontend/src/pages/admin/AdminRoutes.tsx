import { Navigate, Route, Routes } from 'react-router-dom';
import { FlagIcon, FolderIcon, LayoutDashboardIcon, UsersIcon } from 'lucide-react';
import el from '@/i18n/el';
import { RoleShell } from '@/layouts/RoleShell';
import type { NavItem } from '@/layouts/AppLayout';
import Overview from './Overview';
import Users from './Users';
import Projects from './Projects';
import Reports from './Reports';

const t = el.app.admin.nav;
const nav: NavItem[] = [
  { to: '/admin/dashboard', label: t.overview, icon: <LayoutDashboardIcon className="size-5" /> },
  { to: '/admin/users', label: t.users, icon: <UsersIcon className="size-5" /> },
  { to: '/admin/projects', label: t.projects, icon: <FolderIcon className="size-5" /> },
  { to: '/admin/reports', label: t.reports, icon: <FlagIcon className="size-5" /> },
];

export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<RoleShell nav={nav} />}>
        <Route path="dashboard" element={<Overview />} />
        <Route path="users" element={<Users />} />
        <Route path="projects" element={<Projects />} />
        <Route path="reports" element={<Reports />} />
        <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
