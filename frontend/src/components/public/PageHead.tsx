import type { ReactNode } from 'react';

/** Page title block shared by the public pages: big display heading, one lead line. */
export function PageHead({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="mx-auto max-w-[1600px] px-4 pb-8 pt-10 md:px-16">
      <h1 className="font-display text-[clamp(40px,6vw,72px)] font-extrabold leading-[0.95] tracking-[-0.04em]">{title}</h1>
      {lead && <p className="mt-4 max-w-[560px] text-xl leading-normal text-ink-2">{lead}</p>}
      {children}
    </header>
  );
}
