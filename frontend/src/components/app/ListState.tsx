import type { ReactNode } from 'react';
import type { ApiError } from '@/api/client';
import { Skeleton } from '@/components/ui/skeleton';
import { StateBlock } from '@/components/public/StateBlock';
import { LoadingStatus } from './LoadingStatus';

interface ListStateProps<T> {
  data: T[] | null;
  error: ApiError | null;
  loading: boolean;
  retry: () => void;
  empty: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  children: (items: T[]) => ReactNode;
}

/** Skeleton, error and empty states around a list so every dashboard screen handles them the same way. */
export function ListState<T>({
  data,
  error,
  loading,
  retry,
  empty,
  emptyText,
  emptyAction,
  children,
}: ListStateProps<T>) {
  if (error) return <StateBlock kind="error" error={error} onRetry={retry} />;
  if (loading) {
    return (
      <LoadingStatus className="grid gap-5">
        <Skeleton className="h-40 rounded-[22px]" />
        <Skeleton className="h-40 rounded-[22px]" />
      </LoadingStatus>
    );
  }
  if (!data || data.length === 0) {
    return <StateBlock kind="empty" title={empty} text={emptyText} action={emptyAction} />;
  }
  return <>{children(data)}</>;
}
