'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Wand2 } from 'lucide-react';
import type { FirstRunProgress } from '@/lib/org-setup/first-run';
import { firstRunComplete } from '@/lib/org-setup/first-run';

export function FirstRunBanner() {
  const pathname = usePathname();
  const [progress, setProgress] = useState<FirstRunProgress | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/setup/first-run', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.progress) return;
        setProgress(data.progress as FirstRunProgress);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (pathname.startsWith('/dashboard/setup')) return null;
  if (!progress || firstRunComplete(progress)) return null;

  const remaining = [
    !progress.entity ? 'legal entity' : null,
    !progress.leaveTypes ? 'leave types' : null,
    !progress.payCalendar ? 'pay calendar' : null,
    !progress.staff ? 'staff' : null,
  ].filter(Boolean);

  return (
    <div
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-primary-950 shadow-sm sm:mb-6"
      role="status"
    >
      <p className="flex items-start gap-2">
        <Wand2 className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Finish first-run setup so payroll has an entity, leave types, a pay calendar, and staff.
          Still needed: {remaining.join(', ')}.
        </span>
      </p>
      <Link
        href="/dashboard/setup"
        className="inline-flex items-center rounded-lg bg-primary-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-800"
      >
        Open setup
      </Link>
    </div>
  );
}
