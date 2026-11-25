import { useEffect, useState } from 'react';

/** Client-side paging. The page resets to 1 whenever `resetKey` changes (filters) and is clamped when the list shrinks. */
export function usePaged<T>(items: T[], size: number, resetKey: string) {
  const [requested, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(requested, pages);
  return { page, pages, setPage, slice: items.slice((page - 1) * size, page * size) };
}
