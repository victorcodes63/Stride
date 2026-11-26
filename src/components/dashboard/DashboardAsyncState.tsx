'use client';

import { AlertCircle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

function cn(...parts: (string | false | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

export type DashboardAsyncStatus = 'loading' | 'error' | 'empty' | 'success';

export function DashboardEmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'table-empty-state flex min-h-[200px] flex-col items-center justify-center gap-2 px-4 py-10 text-center',
        className,
      )}
    >
      {Icon ? <Icon className="h-8 w-8 text-neutral-300" aria-hidden /> : null}
      <p className="text-sm font-medium text-neutral-700">{title}</p>
      {description ? <p className="max-w-sm text-sm text-neutral-500">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

type SkeletonVariant = 'list' | 'detail' | 'stats';

/** Page loading state — branded spinner, centered on the viewport. */
export function DashboardPageSkeleton(_props: { variant?: SkeletonVariant } = {}) {
  return <PlatformContentLoader />;
}

export function DashboardAsyncState({
  status,
  error,
  onRetry,
  empty,
  loading,
  children,
}: {
  status: DashboardAsyncStatus;
  error?: string | null;
  onRetry?: () => void;
  empty?: ReactNode;
  loading?: ReactNode;
  children: ReactNode;
}) {
  if (status === 'loading') {
    return <>{loading ?? <PlatformContentLoader />}</>;
  }

  if (status === 'error') {
    return (
      <div className="dashboard-surface flex flex-col items-center gap-3 px-6 py-10 text-center">
        <AlertCircle className="h-8 w-8 text-red-400" aria-hidden />
        <p className="text-sm font-medium text-neutral-800">Something went wrong</p>
        <p className="max-w-md text-sm text-neutral-500">
          {error || 'We could not load this page. Please try again.'}
        </p>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="btn-secondary mt-1">
            Try again
          </button>
        ) : null}
      </div>
    );
  }

  if (status === 'empty') {
    return <>{empty ?? <DashboardEmptyState title="Nothing here yet" />}</>;
  }

  return <>{children}</>;
}

/** Inline loading indicator for sections inside an already-rendered page. */
export function DashboardInlineLoading({ label }: { label?: string }) {
  return <PlatformContentLoader label={label} compact />;
}
