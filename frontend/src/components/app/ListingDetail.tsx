import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import el from '@/i18n/el';
import { mediaUrl } from '@/lib/media';

interface Props {
  title: string;
  imageUrl?: string | null;
  description?: string | null;
  back: { to: string; label: string };
  /** Budget, deadline and the like. */
  facts: ReactNode;
  /** What the reader can do with the listing: apply, sign in. */
  children: ReactNode;
}

/** A whole listing on its own page: the full poster, the full description, the facts and the next step. */
export function ListingDetail({ title, imageUrl, description, back, facts, children }: Props) {
  const url = mediaUrl(imageUrl);
  return (
    <article className="flex flex-col gap-6">
      <Link
        to={back.to}
        className="flex items-center gap-2 self-start text-sm font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {back.label}
      </Link>
      <h1 className="max-w-[24ch] font-display text-[clamp(30px,4vw,52px)] font-extrabold leading-[1.02] tracking-[-0.03em]">
        {title}
      </h1>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {url && (
            <img
              src={url}
              alt={el.app.image.alt(title)}
              className="max-h-[80vh] w-full rounded-[22px] bg-surface object-contain"
            />
          )}
          {description && (
            <section className="rounded-[22px] bg-surface p-6 shadow-hairline md:p-8">
              <h2 className="mb-3 font-display text-xl font-extrabold">{el.listing.description}</h2>
              <p className="max-w-[70ch] whitespace-pre-line text-lg leading-relaxed text-ink-2">{description}</p>
            </section>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5 rounded-[22px] bg-surface p-6 shadow-hairline lg:sticky lg:top-24">
          {facts}
          {children}
        </aside>
      </div>
    </article>
  );
}
