import type { ReactNode } from 'react';
import { PublicLayout } from '@/layouts/PublicLayout';

/** Shared frame for login and register: the public header plus one centered card. */
export function AuthShell({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-[1600px] place-items-center px-4 pb-20 pt-8 md:px-16 md:pt-14">
        <section className="w-full max-w-[480px] rounded-[22px] bg-surface p-7 shadow-float md:p-10">
          <h1 className="font-display text-[clamp(32px,5vw,44px)] font-extrabold leading-none tracking-[-0.04em]">{title}</h1>
          <p className="mb-7 mt-3 text-ink-2">{lead}</p>
          {children}
        </section>
      </div>
    </PublicLayout>
  );
}

export const authField =
  'h-12 w-full rounded-full bg-bg px-5 text-base outline-none placeholder:text-ink-3 focus:ring-[3px] focus:ring-ring aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-brand aria-[invalid=true]:focus:ring-ring';
