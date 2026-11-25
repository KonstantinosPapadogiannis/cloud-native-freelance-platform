import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckIcon, HourglassIcon } from 'lucide-react';
import el from '@/i18n/el';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const t = el.pending;
const ACTIVE = 1;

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

  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);

  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-[1600px] place-items-center px-4 pb-20 pt-8 md:px-16 md:pt-14">
        <motion.section {...rise(0)} className="w-full max-w-[640px] rounded-[22px] bg-surface p-7 shadow-float md:p-10">
          <div className="relative mb-6 grid size-16 place-items-center">
            <span aria-hidden className="absolute inset-0 rounded-full bg-lime motion-safe:animate-ping [animation-duration:2.4s]" />
            <span className="relative grid size-16 place-items-center rounded-full bg-lime">
              <HourglassIcon className="size-7 motion-safe:animate-[spin_6s_linear_infinite]" aria-hidden />
            </span>
          </div>
          <h1 className="font-display text-[clamp(30px,5vw,44px)] font-extrabold leading-none tracking-[-0.04em]">{t.title}</h1>
          <p className="mt-3 text-ink-2">{name ? t.leadNamed(name) : t.lead}</p>

          <div role="list" aria-label={t.stepsLabel} className="my-8 grid gap-3">
            {t.steps.map((step, i) => {
              const done = i < ACTIVE;
              const active = i === ACTIVE;
              return (
                <motion.div key={step.title} role="listitem" {...rise(i + 2)}>
                  <div
                    className={cn(
                      'flex items-center gap-4 rounded-[18px] p-4',
                      active ? 'bg-white shadow-hairline' : 'bg-bg',
                      !done && !active && 'opacity-60',
                    )}
                    aria-current={active ? 'step' : undefined}
                  >
                    <span
                      className={cn(
                        'relative grid size-10 shrink-0 place-items-center rounded-full font-bold',
                        done ? 'bg-lime' : active ? 'bg-brand text-white' : 'bg-ink/10 text-ink-2',
                      )}
                    >
                      {active && <span aria-hidden className="absolute inset-0 rounded-full bg-brand motion-safe:animate-ping [animation-duration:2s]" />}
                      <span className="relative">{done ? <CheckIcon className="size-5" aria-hidden /> : i + 1}</span>
                    </span>
                    <span className="mr-auto">
                      <span className="block font-semibold">{step.title}</span>
                      <span className="block text-sm text-ink-3">{step.text}</span>
                    </span>
                    <span className="text-xs font-semibold text-ink-3">{done ? t.stepDone : active ? t.stepActive : t.stepNext}</span>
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
