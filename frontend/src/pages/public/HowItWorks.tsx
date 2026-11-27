import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import el from '@/i18n/el';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { PageHead } from '@/components/public/PageHead';

const roles = [el.howItWorks.client, el.howItWorks.freelancer, el.howItWorks.admin];

export default function HowItWorks() {
  useEffect(() => {
    document.title = `${el.howItWorks.title} · ErgoHub`;
  }, []);
  return (
    <PublicLayout>
      <PageHead title={el.howItWorks.title} lead={el.howItWorks.lead} />
      <section className="mx-auto grid max-w-[1600px] gap-5 px-4 pb-10 md:px-16 lg:grid-cols-3">
        {roles.map((r) => (
          <article key={r.title} className="rounded-[20px] bg-surface p-7 shadow-hairline">
            <h2 className="mb-5 font-display text-2xl font-extrabold tracking-[-0.5px]">{r.title}</h2>
            <ol className="m-0 grid list-none gap-4 p-0">
              {r.steps.map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-lime text-sm font-bold text-on-lime">{i + 1}</span>
                  <span className="text-ink-2">{s}</span>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </section>
      <div className="mx-auto max-w-[1600px] px-4 pb-16 md:px-16">
        <Button asChild size="lg">
          <Link to="/register">{el.howItWorks.cta}</Link>
        </Button>
      </div>
    </PublicLayout>
  );
}
