import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import el from '@/i18n/el';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';

const t = el.notFound;

export default function NotFound() {
  useEffect(() => {
    document.title = `${t.title} · ErgoHub`;
  }, []);
  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-[1600px] place-items-center px-4 pb-20 pt-8 md:px-16 md:pt-14">
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[560px] rounded-[22px] bg-surface p-7 shadow-float md:p-10"
        >
          <p aria-hidden className="font-display text-[96px] font-extrabold leading-none tracking-[-0.06em]">
            4<span className="rounded-[14px] bg-lime px-2 text-on-lime">0</span>4
          </p>
          <h1 className="mt-4 font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-none tracking-[-0.04em]">
            {t.title}
          </h1>
          <p className="mb-7 mt-3 text-ink-2">{t.lead}</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="brand" size="lg" asChild>
              <Link to="/">{t.home}</Link>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link to="/jobs">{t.jobs}</Link>
            </Button>
          </div>
        </motion.section>
      </div>
    </PublicLayout>
  );
}
