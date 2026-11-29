import { Navigate, Route, Routes } from 'react-router-dom';
import { RoleShell } from '@/layouts/RoleShell';
import { roleNav } from '@/layouts/roleNav';
import { getSession } from '@/lib/session';
import AccountSecurity from './AccountSecurity';

/** Pages about the account itself, the same for every role. */
export default function AccountRoutes() {
  const session = getSession();
  if (!session || !roleNav[session.role]) return <Navigate to="/login" replace />;
  return (
    <Routes>
      <Route element={<RoleShell nav={roleNav[session.role]} />}>
        <Route path="security" element={<AccountSecurity />} />
        <Route path="*" element={<Navigate to="/account/security" replace />} />
      </Route>
    </Routes>
  );
}
