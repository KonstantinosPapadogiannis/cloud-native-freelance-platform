import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { jwtDecode } from "jwt-decode";
import { login, setAuthToken } from "../services/auth";
import el from "../i18n/el";
import { errorMessage } from "../i18n/errors";
import { FieldError } from "../components/app/FieldError";
import { Button } from "../components/ui/button";
import { AuthShell, authField } from "../components/public/AuthShell";

const HOME = { ADMIN: "/admin/dashboard", CLIENT: "/client/dashboard", FREELANCER: "/freelancer/dashboard" };

const REQUIRED = { username: el.auth.usernameRequired, password: el.auth.passwordRequired };

function signInMessage({ status, code, network }) {
    if (code === "ACCOUNT_PENDING") return el.auth.notVerified;
    if (status === 401) return el.auth.invalidCredentials;
    return errorMessage({ status, code, network });
}

export const Login = () => {
    const [formData, setFormData] = useState({ username: "", password: "" });
    const [params] = useSearchParams();
    const [error, setError] = useState(() => {
        if (params.get("pending")) return el.auth.notVerified;
        // At most the 24 hour session lifetime; anything else is a hand-edited link and says nothing.
        const idle = params.get("idle");
        if (idle && /^\d{1,4}$/.test(idle) && +idle >= 1 && +idle <= 1440) return el.auth.signedOutIdle(+idle);
        return params.get("expired") ? el.errors.sessionExpired : "";
    });
    const [fieldErrors, setFieldErrors] = useState({});
    const fields = { username: useRef(null), password: useRef(null) };
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const dispatch = useDispatch();

    useEffect(() => {
        document.title = `${el.auth.loginSubmit} · ErgoHub`;
    }, []);

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
        setFieldErrors({ ...fieldErrors, [e.target.name]: undefined });
    };

    const fieldProps = (name) => ({
        ref: fields[name],
        name,
        className: authField,
        value: formData[name],
        onChange: handleChange,
        required: true,
        "aria-invalid": !!fieldErrors[name],
        "aria-describedby": fieldErrors[name] ? `login-${name}-error` : undefined,
    });

    const handleSubmit = async (e) => {
        e.preventDefault();
        const empty = Object.keys(REQUIRED).filter((name) => !formData[name]);
        setFieldErrors(Object.fromEntries(empty.map((name) => [name, REQUIRED[name]])));
        if (empty.length) {
            setError("");
            fields[empty[0]].current.focus();
            return;
        }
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
            setError(signInMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell title={el.auth.loginTitle} lead={el.auth.loginLead}>
            <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
                {error && (
                    <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">
                        {error}
                    </p>
                )}
                <div className="grid gap-1.5">
                    <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                        {el.auth.username}
                        <input type="text" autoComplete="username" {...fieldProps("username")} />
                    </label>
                    <FieldError id="login-username-error">{fieldErrors.username}</FieldError>
                </div>
                <div className="grid gap-1.5">
                    <label className="grid gap-1.5 text-sm font-medium text-ink-2">
                        {el.auth.password}
                        <input type="password" autoComplete="current-password" {...fieldProps("password")} />
                    </label>
                    <FieldError id="login-password-error">{fieldErrors.password}</FieldError>
                    <Link to="/forgot-password" className="justify-self-end text-sm font-medium text-ink-2 underline underline-offset-2">
                        {el.auth.forgotLink}
                    </Link>
                </div>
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
