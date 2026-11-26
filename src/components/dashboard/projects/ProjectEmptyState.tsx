'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

export function ProjectEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--dash-border)] bg-[var(--dash-surface-muted)]/40 px-6 py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--stride-coral)]/10 text-[var(--stride-coral)]">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-sm font-semibold text-[var(--dash-text-strong)]">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-sm text-sm text-[var(--dash-text-muted)]">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ProjectSkeleton(_props: { rows?: number; className?: string } = {}) {
  return <PlatformContentLoader />;
}

export function ProjectStatSkeleton(_props: { count?: number } = {}) {
  return <PlatformContentLoader />;
}
