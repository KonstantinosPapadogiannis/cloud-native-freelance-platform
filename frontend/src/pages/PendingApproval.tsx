import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckIcon, HourglassIcon } from 'lucide-react';
import el from '@/i18n/el';
import { login } from '@/services/auth';
import { clearPendingLogin, pendingLoginFor } from '@/lib/pendingLogin';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const t = el.pending;
const POLL_MS = 5000;
const HOME: Record<string, string> = {
  ADMIN: '/admin/dashboard',
  CLIENT: '/client/dashboard',
  FREELANCER: '/freelancer/dashboard',
};

const rise = (i: number) => ({
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.55, delay: 0.12 * i, ease: [0.22, 1, 0.36, 1] as const },
});

/** Shown after registering, and to a signed-in account that the admin has not approved yet. */
export default function PendingApproval() {
  const navigate = useNavigate();
  const state = useLocation().state as { username?: string } | null;
  const name = state?.username;

  const [creds] = useState(() => pendingLoginFor(name));
  const [approvedHome, setApprovedHome] = useState<string | null>(null);
  const approved = approvedHome !== null;
  const active = approved ? 2 : 1;

  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);

  // Without a token there is no status endpoint, so try the sign-in the user just registered with.
  // It answers 403 while pending and succeeds once an admin approves the account.
  useEffect(() => {
    if (!creds || approved) return;
    let stop = false;
    const check = async () => {
      try {
        const { token } = (await login(creds)).data;
        const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (stop || !claims.isVerified || !HOME[claims.role]) return;
        localStorage.setItem('token', token);
        localStorage.setItem('username', creds.username);
        clearPendingLogin();
        setApprovedHome(HOME[claims.role]);
      } catch {
        /* still pending or offline: keep waiting */
      }
    };
    const timer = window.setInterval(check, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [creds, approved]);

  useEffect(() => {
    if (!approvedHome) return;
    const id = window.setTimeout(() => navigate(approvedHome, { replace: true }), 1600);
    return () => window.clearTimeout(id);
  }, [approvedHome, navigate]);

  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-[1600px] place-items-center px-4 pb-20 pt-8 md:px-16 md:pt-14">
        <motion.section {...rise(0)} className="w-full max-w-[640px] rounded-[22px] bg-surface p-7 shadow-float md:p-10">
          <div className="relative mb-6 grid size-16 place-items-center">
            <span aria-hidden className="absolute inset-0 rounded-full bg-lime motion-safe:animate-ping [animation-duration:2.4s]" />
            <span className="relative grid size-16 place-items-center rounded-full bg-lime text-on-lime">
              <HourglassIcon className="size-7 motion-safe:animate-[spin_6s_linear_infinite]" aria-hidden />
            </span>
          </div>
          <h1 className="font-display text-[clamp(30px,5vw,44px)] font-extrabold leading-none tracking-[-0.04em]">{approved ? t.approvedTitle : t.title}</h1>
          <p className="mt-3 text-ink-2" role="status">
            {approved ? t.approvedLead : name ? t.leadNamed(name) : t.lead}
          </p>
          {creds && !approved && <p className="mt-2 text-sm text-ink-3">{t.watching}</p>}

          <div role="list" aria-label={t.stepsLabel} className="my-8 grid gap-3">
            {t.steps.map((step, i) => {
              const done = i < active || (approved && i === 2);
              const current = i === active && !approved;
              return (
                <motion.div key={step.title} role="listitem" {...rise(i + 2)}>
                  <div
                    className={cn(
                      'flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[18px] p-4',
                      current ? 'bg-surface shadow-hairline' : 'bg-bg',
                    )}
                    aria-current={current ? 'step' : undefined}
                  >
                    <span
                      className={cn(
                        'relative grid size-10 shrink-0 place-items-center rounded-full font-bold',
                        done ? 'bg-lime text-on-lime' : current ? 'bg-brand text-white' : 'bg-ink/10 text-ink-2',
                      )}
                    >
                      {current && <span aria-hidden className="absolute inset-0 rounded-full bg-brand motion-safe:animate-ping [animation-duration:2s]" />}
                      <span className="relative">{done ? <CheckIcon className="size-5" aria-hidden /> : i + 1}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{step.title}</span>
                      <span className="block text-sm text-ink-3">{step.text}</span>
                    </span>
                    <span className="whitespace-nowrap text-xs font-semibold text-ink-3 max-sm:w-full max-sm:pl-14">{done ? t.stepDone : current ? t.stepActive : t.stepNext}</span>
                  </div>
                </motion.div>
              );
            })}
          </div>

          <motion.div {...rise(5)} className="flex flex-wrap gap-3">
            <Button variant="brand" size="lg" onClick={() => navigate('/login')}>
              {t.login}
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link to="/">{t.home}</Link>
            </Button>
          </motion.div>
        </motion.section>
      </div>
    </PublicLayout>
  );
}
