import './App.css';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import Landing from "./pages/public/Landing";
import Talent from "./pages/public/Talent";
import FreelancerProfile from "./pages/public/FreelancerProfile";
import Jobs from "./pages/public/Jobs";
import HowItWorks from "./pages/public/HowItWorks";
import NoPage from "./pages/NoPage";
import { PrivateRoute } from './components/PrivateRoute';
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import AdminDashboard from "./pages/AdminDashboard";
import ClientDashboard from "./pages/ClientDashboard";
import FreelancerDashboard from "./pages/FreelancerDashboard";


// Dev-only preview; the lazy import lives inside the conditional so production builds drop the chunk.
const devRoutes = [];
if (import.meta.env.DEV) {
    const UiPreview = lazy(() => import('./pages/dev/UiPreview'));
    devRoutes.push(
        <Route key="dev-ui" path="/dev/ui" element={<Suspense fallback={null}><UiPreview /></Suspense>} />
    );
}

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/talent" element={<Talent />} />
                <Route path="/freelancers/:username" element={<FreelancerProfile />} />
                <Route path="/jobs" element={<Jobs />} />
                <Route path="/how-it-works" element={<HowItWorks />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />

                {/* Protected Admin Route */}
                <Route
                    path="/admin/dashboard"
                    element={
                        <PrivateRoute role="ADMIN">
                            <AdminDashboard />
                        </PrivateRoute>
                    }
                />

                {/* Protected Client Route */}
                <Route
                    path="/client/dashboard"
                    element={
                        <PrivateRoute role="CLIENT">
                            <ClientDashboard />
                        </PrivateRoute>
                    }
                />

                {/* Protected Freelancer Route */}
                <Route
                    path="/freelancer/dashboard"
                    element={
                        <PrivateRoute role="FREELANCER">
                            <FreelancerDashboard />
                        </PrivateRoute>
                    }
                />
                {devRoutes}
                {/* Catch-all route */}
                <Route path="*" element={<NoPage />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;