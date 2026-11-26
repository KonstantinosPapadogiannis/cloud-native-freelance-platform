import { Navigate, Route, Routes } from 'react-router-dom';
import { BriefcaseIcon, FileTextIcon, LayoutDashboardIcon, MessageCircleIcon, SearchIcon, UserIcon } from 'lucide-react';
import el from '@/i18n/el';
import { RoleShell } from '@/layouts/RoleShell';
import type { NavItem } from '@/layouts/AppLayout';
import Overview from './Overview';
import FindProjects from './FindProjects';
import Applications from './Applications';
import Work from './Work';
import Profile from './Profile';
import { Messenger } from '@/components/app/Messenger';

const t = el.app.freelancer.nav;
const nav: NavItem[] = [
  { to: '/freelancer/dashboard', label: t.overview, icon: <LayoutDashboardIcon className="size-5" /> },
  { to: '/freelancer/projects', label: t.find, icon: <SearchIcon className="size-5" /> },
  { to: '/freelancer/applications', label: t.applications, icon: <FileTextIcon className="size-5" /> },
  { to: '/freelancer/work', label: t.work, icon: <BriefcaseIcon className="size-5" /> },
  { to: '/freelancer/messages', label: t.messages, icon: <MessageCircleIcon className="size-5" /> },
  { to: '/freelancer/profile', label: t.profile, icon: <UserIcon className="size-5" /> },
];

export default function FreelancerRoutes() {
  return (
    <Routes>
      <Route element={<RoleShell nav={nav} />}>
        <Route path="dashboard" element={<Overview />} />
        <Route path="projects" element={<FindProjects />} />
        <Route path="applications" element={<Applications />} />
        <Route path="work" element={<Work />} />
        <Route path="messages" element={<Messenger />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/freelancer/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
