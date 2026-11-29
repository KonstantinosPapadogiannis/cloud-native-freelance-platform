import { Navigate, Route, Routes } from 'react-router-dom';
import { RoleShell } from '@/layouts/RoleShell';
import { roleNav } from '@/layouts/roleNav';
import Overview from './Overview';
import Users from './Users';
import Projects from './Projects';
import Reports from './Reports';

export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<RoleShell nav={roleNav.ADMIN} />}>
        <Route path="dashboard" element={<Overview />} />
        <Route path="users" element={<Users />} />
        <Route path="projects" element={<Projects />} />
        <Route path="reports" element={<Reports />} />
        <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
