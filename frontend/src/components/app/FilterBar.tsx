import type { ReactNode } from 'react';
import el from '@/i18n/el';
import { authField } from '@/components/public/AuthShell';

export interface SelectOption {
  value: string;
  label: string;
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
}) {
  return (
    // As wide as the longest option (a closed select cannot wrap), never narrower than 13rem.
    <label data-slot="filter-select" className="flex flex-col gap-1 text-sm font-semibold sm:w-auto sm:min-w-52">
      {label}
      <select className={authField} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Search box plus filter controls shown above an admin list, with a result count. */
export function FilterBar({
  query,
  onQuery,
  placeholder,
  count,
  children,
}: {
  query: string;
  onQuery: (q: string) => void;
  placeholder: string;
  count: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 rounded-[22px] bg-surface p-5 shadow-hairline sm:flex-row sm:flex-wrap sm:items-end">
      <label className="flex flex-1 flex-col gap-1 text-sm font-semibold sm:min-w-64">
        {el.app.admin.filters.search}
        <input
          type="search"
          className={authField}
          value={query}
          placeholder={placeholder}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      {children}
      <p className="text-sm text-ink-3 sm:ml-auto" role="status">
        {count}
      </p>
    </div>
  );
}
