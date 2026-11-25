import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { jwtDecode } from "jwt-decode";
import { login, setAuthToken } from "../services/auth";
import el from "../i18n/el";
import { Button } from "../components/ui/button";
import { AuthShell, authField } from "../components/public/AuthShell";

const HOME = { ADMIN: "/admin/dashboard", CLIENT: "/client/dashboard", FREELANCER: "/freelancer/dashboard" };

export const Login = () => {
    const [formData, setFormData] = useState({ username: "", password: "" });
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        try {
            const { token } = (await login(formData)).data;
            setAuthToken(token);
            localStorage.setItem("token", token);
            localStorage.setItem("username", formData.username);

            const { role, isVerified } = jwtDecode(token) ?? {};
            dispatch({ type: "LOGIN_SUCCESS", payload: { username: formData.username, role, isVerified } });

            if (!isVerified) return setError(el.auth.notVerified);
            if (HOME[role]) navigate(HOME[role]);
            else setError(el.auth.unknownRole);
        } catch (err) {
            console.error("Login failed:", err);
            setError(el.auth.invalidCredentials);
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell title={el.auth.loginTitle} lead={el.auth.loginLead}>
            <form onSubmit={handleSubmit} className="grid gap-4" noValidate={false}>
                {error && (
                    <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
                        {error}
                    </p>
                )}
                <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                    {el.auth.username}
                    <input className={authField} type="text" name="username" autoComplete="username"
                        value={formData.username} onChange={handleChange} required />
                </label>
                <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                    {el.auth.password}
                    <input className={authField} type="password" name="password" autoComplete="current-password"
                        value={formData.password} onChange={handleChange} required />
                </label>
                <Button type="submit" size="lg" disabled={loading} className="mt-2">
                    {loading ? el.auth.loginLoading : el.auth.loginSubmit}
                </Button>
                <p className="text-center text-sm text-ink-2">
                    {el.auth.noAccount}{" "}
                    <Link to="/register" className="font-semibold text-ink underline underline-offset-2">
                        {el.auth.registerHere}
                    </Link>
                </p>
            </form>
        </AuthShell>
    );
};
