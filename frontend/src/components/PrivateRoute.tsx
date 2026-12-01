import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import PendingApproval from "../pages/PendingApproval";

type Claims = { role?: string; isVerified?: boolean };

/** Shows the page to a signed-in, approved user with the given role (any role when omitted). */
export const PrivateRoute = ({ children, role }: { children: ReactNode; role?: string }) => {
    const token = localStorage.getItem("token");
    if (!token) return <Navigate to="/login" />;

    try {
        const decoded = jwtDecode<Claims>(token);
        if (role && decoded.role !== role) return <Navigate to="/" />;
        // Not approved by an admin yet
        if (!decoded.isVerified) return <PendingApproval />;
        return children;
    } catch (err) {
        console.error("Invalid token:", err);
        return <Navigate to="/login" />;
    }
};
