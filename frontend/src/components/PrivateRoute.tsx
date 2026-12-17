import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import { rememberReturnPath } from '../lib/returnPath';
import PendingApproval from '../pages/PendingApproval';

type Claims = { role?: string; isVerified?: boolean };

/** Shows the page to a signed-in, approved user with the given role (any role when omitted). */
export const PrivateRoute = ({ children, role }: { children: ReactNode; role?: string }) => {
  const { pathname, search, hash } = useLocation();
  const signIn = () => {
    rememberReturnPath(pathname + search + hash);
    return <Navigate to="/login" />;
  };

  const token = localStorage.getItem('token');
  if (!token) return signIn();

  try {
    const decoded = jwtDecode<Claims>(token);
    if (role && decoded.role !== role) return <Navigate to="/" />;
    // Not approved by an admin yet
    if (!decoded.isVerified) return <PendingApproval />;
    return children;
  } catch (err) {
    console.error('Invalid token:', err);
    return signIn();
  }
};
