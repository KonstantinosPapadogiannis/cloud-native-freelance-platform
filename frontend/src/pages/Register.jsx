import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { register } from "../services/auth";
import el from "../i18n/el";
import { errorMessage } from "../i18n/errors";
import { setPendingLogin } from "../lib/pendingLogin";
import { Button } from "../components/ui/button";
import { AuthShell, authField } from "../components/public/AuthShell";

function Field({ label, error, children }) {
    return (
        <label className="grid gap-1.5 text-sm font-medium text-ink-2">
            {label}
            {children}
            {error && <span role="alert" className="text-sm font-normal text-brand">{error}</span>}
        </label>
    );
}

export const Register = () => {
    const { register: field, handleSubmit, formState: { errors, isSubmitting }, watch } = useForm({
        defaultValues: { role: "CLIENT" },
    });
    const [failed, setFailed] = useState(null);
    const navigate = useNavigate();
    const password = watch("password", "");

    const onSubmit = async (data) => {
        setFailed(null);
        try {
            await register(data);
            setPendingLogin(data.username, data.password);
            navigate("/pending", { state: { username: data.username } });
        } catch (error) {
            const known = error?.code && Object.hasOwn(el.errors.byCode, error.code);
            setFailed(known ? errorMessage({ code: error.code }) : el.auth.registerFailed);
        }
    };

    return (
        <AuthShell title={el.auth.registerTitle} lead={el.auth.registerLead}>
            <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
                {failed && (
                    <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm text-ink">{failed}</p>
                )}
                <Field label={el.auth.username} error={errors.username?.message}>
                    <input className={authField} type="text" autoComplete="username" aria-invalid={!!errors.username}
                        {...field("username", { required: el.auth.usernameRequired })} />
                </Field>
                <Field label={el.auth.email} error={errors.email?.message}>
                    <input className={authField} type="email" autoComplete="email" aria-invalid={!!errors.email}
                        {...field("email", {
                            required: el.auth.emailRequired,
                            pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: el.auth.emailInvalid },
                        })} />
                </Field>
                <Field label={el.auth.role}>
                    <select className={authField} {...field("role", { required: true })}>
                        <option value="CLIENT">{el.auth.roleClient}</option>
                        <option value="FREELANCER">{el.auth.roleFreelancer}</option>
                    </select>
                </Field>
                <Field label={el.auth.password} error={errors.password?.message}>
                    <input className={authField} type="password" autoComplete="new-password" aria-invalid={!!errors.password}
                        {...field("password", {
                            required: el.auth.passwordRequired,
                            minLength: { value: 6, message: el.auth.passwordShort },
                        })} />
                </Field>
                <Field label={el.auth.confirmPassword} error={errors.confirmPassword?.message}>
                    <input className={authField} type="password" autoComplete="new-password" aria-invalid={!!errors.confirmPassword}
                        {...field("confirmPassword", {
                            required: el.auth.confirmRequired,
                            validate: (v) => v === password || el.auth.passwordMismatch,
                        })} />
                </Field>
                <Button type="submit" size="lg" disabled={isSubmitting} className="mt-2">
                    {isSubmitting ? el.auth.registerLoading : el.auth.registerSubmit}
                </Button>
                <p className="text-center text-sm text-ink-2">
                    {el.auth.haveAccount}{" "}
                    <Link to="/login" className="font-semibold text-ink underline underline-offset-2">{el.auth.loginHere}</Link>
                </p>
            </form>
        </AuthShell>
    );
};
