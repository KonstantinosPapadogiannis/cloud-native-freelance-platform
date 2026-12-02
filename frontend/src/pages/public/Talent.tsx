import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import el from '@/i18n/el';
import { getCategories, getFreelancers } from '@/api/public';
import { useAsync } from '@/hooks/useAsync';
import { PublicLayout } from '@/layouts/PublicLayout';
import { Button } from '@/components/ui/button';
import { FreelancerCard, FreelancerCardSkeleton } from '@/components/public/FreelancerCard';
import { PageHead } from '@/components/public/PageHead';
import { Pagination } from '@/components/public/Pagination';
import { StateBlock } from '@/components/public/StateBlock';

const field =
  'h-12 rounded-full bg-surface px-5 text-base outline-none shadow-hairline placeholder:text-ink-3 focus:ring-[3px] focus:ring-ring';

function parsePage(raw: string | null) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export default function Talent() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const city = params.get('city') ?? '';
  const page = parsePage(params.get('page'));

  const [text, setText] = useState({ q, city });
  useEffect(() => setText({ q, city }), [q, city]);

  const update = (next: Record<string, string>, resetPage = true) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v.trim()) p.set(k, v.trim());
      else p.delete(k);
    }
    if (resetPage) p.delete('page');
    setParams(p, { replace: true });
  };

  // Debounce typing so the URL (and the request) change once the user pauses.
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => {
    if (text.q.trim() === q && text.city.trim() === city) return;
    const id = setTimeout(() => latestUpdate.current({ q: text.q, city: text.city }), 300);
    return () => clearTimeout(id);
  }, [text, q, city]);

  useEffect(() => {
    document.title = `${el.talent.title} · ErgoHub`;
  }, []);

  const cats = useAsync(getCategories, []);
  const list = useAsync(() => getFreelancers({ q, category, city, page, size: 12 }), [q, category, city, page]);
  const hasFilters = !!(q || category || city);
  const items = list.data?.items ?? [];

  return (
    <PublicLayout>
      <PageHead title={el.talent.title} lead={el.talent.lead} />
      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        className="mx-auto grid max-w-[1600px] grid-cols-1 gap-3 px-4 md:grid-cols-[1fr_auto] md:px-16 xl:grid-cols-[2fr_minmax(max-content,1fr)_1fr_auto]"
      >
        <label className="grid grid-cols-1 gap-1.5 text-sm font-medium text-ink-2 md:col-span-full xl:col-auto">
          {el.talent.queryLabel}
          <input
            type="search"
            className={field}
            placeholder={el.talent.queryPlaceholder}
            value={text.q}
            onChange={(e) => setText((t) => ({ ...t, q: e.target.value }))}
          />
        </label>
        <label className="grid grid-cols-1 gap-1.5 text-sm font-medium text-ink-2 md:col-span-full xl:col-auto">
          {el.talent.categoryLabel}
          <select className={field} value={category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">{el.talent.allCategories}</option>
            {(cats.data ?? []).map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid grid-cols-1 gap-1.5 text-sm font-medium text-ink-2 md:last:col-span-full xl:last:col-auto">
          {el.talent.cityLabel}
          <input
            className={field}
            placeholder={el.talent.cityPlaceholder}
            value={text.city}
            onChange={(e) => setText((t) => ({ ...t, city: e.target.value }))}
          />
        </label>
        {hasFilters && (
          <Button type="button" variant="outline" className="self-end" onClick={() => setParams({}, { replace: true })}>
            {el.talent.clear}
          </Button>
        )}
      </form>

      <section className="mx-auto max-w-[1600px] px-4 pb-16 pt-8 md:px-16" aria-busy={list.loading}>
        {list.data && (
          <p aria-live="polite" className="mb-4 text-ink-2">
            {el.talent.results(list.data.total)}
          </p>
        )}
        {list.error ? (
          <StateBlock kind="error" error={list.error} onRetry={list.retry} />
        ) : list.loading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <FreelancerCardSkeleton key={n} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <StateBlock
            kind="empty"
            title={el.talent.emptyTitle}
            text={el.talent.emptyText}
            action={
              hasFilters ? (
                <Button variant="outline" size="sm" onClick={() => setParams({}, { replace: true })}>
                  {el.talent.clear}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <ul className="mb-10 grid grid-cols-1 list-none gap-6 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {items.map((f) => (
                <li key={f.username}>
                  <FreelancerCard freelancer={f} />
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              totalPages={list.data?.totalPages ?? 0}
              onChange={(n) => {
                const p = new URLSearchParams(params);
                if (n > 0) p.set('page', String(n));
                else p.delete('page');
                setParams(p);
                window.scrollTo({ top: 0 });
              }}
            />
          </>
        )}
      </section>
    </PublicLayout>
  );
}
