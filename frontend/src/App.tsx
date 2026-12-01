import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { ForgotPassword } from './pages/ForgotPassword';
import { ResetPassword } from './pages/ResetPassword';
import Landing from "./pages/public/Landing";
import Talent from "./pages/public/Talent";
import FreelancerProfile from "./pages/public/FreelancerProfile";
import Jobs from "./pages/public/Jobs";
import JobListing from "./pages/public/JobListing";
import HowItWorks from "./pages/public/HowItWorks";
import SignInHelp from "./pages/public/SignInHelp";
import PoliciesIndex from "./pages/policies/PoliciesIndex";
import PolicyPage from "./pages/policies/PolicyPage";
import NotFound from "./pages/NotFound";
import PendingApproval from "./pages/PendingApproval";
import OAuthComplete from "./pages/OAuthComplete";
import { PrivateRoute } from './components/PrivateRoute';
import { lazy, Suspense, type ReactElement } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { ErrorBoundary } from './components/app/ErrorBoundary';
import { RouteFocus } from './components/app/RouteFocus';
import AdminRoutes from "./pages/admin/AdminRoutes";
import ClientRoutes from "./pages/client/ClientRoutes";
import FreelancerRoutes from "./pages/freelancer/FreelancerRoutes";
import AccountRoutes from "./pages/account/AccountRoutes";


// Dev-only preview; the lazy import lives inside the conditional so production builds drop the chunk.
const devRoutes: ReactElement[] = [];
if (import.meta.env.DEV) {
    const UiPreview = lazy(() => import('./pages/dev/UiPreview'));
    devRoutes.push(
        <Route key="dev-ui" path="/dev/ui" element={<Suspense fallback={null}><UiPreview /></Suspense>} />
    );
}

function App() {
    return (
        <MotionConfig reducedMotion="user">
            <BrowserRouter>
                <RouteFocus />
                <ErrorBoundary>
                    <Routes>
                        <Route path="/" element={<Landing />} />
                        <Route path="/talent" element={<Talent />} />
                        <Route path="/freelancers/:username" element={<FreelancerProfile />} />
                        <Route path="/jobs" element={<Jobs />} />
                        <Route path="/jobs/:id" element={<JobListing />} />
                        <Route path="/pending" element={<PendingApproval />} />
                        <Route path="/how-it-works" element={<HowItWorks />} />
                        <Route path="/help/sign-in" element={<SignInHelp />} />
                        <Route path="/policies" element={<PoliciesIndex />} />
                        <Route path="/policies/:slug" element={<PolicyPage />} />
                        <Route path="/policies/:slug/v/:version" element={<PolicyPage />} />
                        <Route path="/login" element={<Login />} />
                        <Route path="/register" element={<Register />} />
                        <Route path="/oauth/complete" element={<OAuthComplete />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />
                        <Route path="/reset-password" element={<ResetPassword />} />

                        {/* Protected Admin Route */}
                        <Route
                            path="/admin/*"
                            element={
                                <PrivateRoute role="ADMIN">
                                    <AdminRoutes />
                                </PrivateRoute>
                            }
                        />

                        {/* Protected Client Route */}
                        <Route
                            path="/client/*"
                            element={
                                <PrivateRoute role="CLIENT">
                                    <ClientRoutes />
                                </PrivateRoute>
                            }
                        />

                        {/* Protected Freelancer Route */}
                        <Route
                            path="/freelancer/*"
                            element={
                                <PrivateRoute role="FREELANCER">
                                    <FreelancerRoutes />
                                </PrivateRoute>
                            }
                        />
                        {/* Pages about the account, for any signed-in role */}
                        <Route
                            path="/account/*"
                            element={
                                <PrivateRoute>
                                    <AccountRoutes />
                                </PrivateRoute>
                            }
                        />
                        {devRoutes}
                        {/* Catch-all route */}
                        <Route path="*" element={<NotFound />} />
                    </Routes>
                </ErrorBoundary>
            </BrowserRouter>
        </MotionConfig>
    );
}

export default App;