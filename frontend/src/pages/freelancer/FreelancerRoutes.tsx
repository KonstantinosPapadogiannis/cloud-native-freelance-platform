import { Navigate, Route, Routes } from 'react-router-dom';
import { RoleShell } from '@/layouts/RoleShell';
import { roleNav } from '@/layouts/roleNav';
import Overview from './Overview';
import FindProjects from './FindProjects';
import Listing from './Listing';
import Applications from './Applications';
import Work from './Work';
import Profile from './Profile';
import { Messenger } from '@/components/app/Messenger';
import { MyReports } from '@/components/app/MyReports';

export default function FreelancerRoutes() {
  return (
    <Routes>
      <Route element={<RoleShell nav={roleNav.FREELANCER} />}>
        <Route path="dashboard" element={<Overview />} />
        <Route path="projects" element={<FindProjects />} />
        <Route path="projects/:id" element={<Listing />} />
        <Route path="applications" element={<Applications />} />
        <Route path="work" element={<Work />} />
        <Route path="messages" element={<Messenger />} />
        <Route path="reports" element={<MyReports />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/freelancer/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
