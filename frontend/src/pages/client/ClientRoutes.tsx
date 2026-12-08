import { Navigate, Route, Routes } from 'react-router-dom';
import { RoleShell } from '@/layouts/RoleShell';
import { roleNav } from '@/layouts/roleNav';
import Overview from './Overview';
import Projects from './Projects';
import Applications from './Applications';
import Profile from './Profile';
import { Messenger } from '@/components/app/Messenger';
import { MyReports } from '@/components/app/MyReports';

export default function ClientRoutes() {
  return (
    <Routes>
      <Route element={<RoleShell nav={roleNav.CLIENT} />}>
        <Route path="dashboard" element={<Overview />} />
        <Route path="projects" element={<Projects />} />
        <Route path="applications" element={<Applications />} />
        <Route path="messages" element={<Messenger />} />
        <Route path="reports" element={<MyReports />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/client/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
