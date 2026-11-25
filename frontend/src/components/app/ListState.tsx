import type { ReactNode } from 'react';
import type { ApiError } from '@/api/client';
import { Skeleton } from '@/components/ui/skeleton';
import { StateBlock } from '@/components/public/StateBlock';

interface ListStateProps<T> {
  data: T[] | null;
  error: ApiError | null;
  loading: boolean;
  retry: () => void;
  empty: string;
  children: (items: T[]) => ReactNode;
}

/** Skeleton, error and empty states around a list so every dashboard screen handles them the same way. */
export function ListState<T>({ data, error, loading, retry, empty, children }: ListStateProps<T>) {
  if (error) return <StateBlock kind="error" onRetry={retry} />;
  if (loading) {
    return (
      <div className="grid gap-5" aria-busy="true">
        <Skeleton className="h-40 rounded-[22px]" />
        <Skeleton className="h-40 rounded-[22px]" />
      </div>
    );
  }
  if (!data || data.length === 0) return <StateBlock kind="empty" title={empty} />;
  return <>{children(data)}</>;
}
