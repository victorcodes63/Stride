'use client';

import { useEntity } from '@/components/EntitySwitcher';
import useEntityConfig from '@/hooks/useEntityConfig';

export function EntityContextBanner() {
  const { activeEntity } = useEntity();
  const config = useEntityConfig();
  return (
    <div
      data-marketing-screenshot-hide
      className="mt-1 flex w-full min-w-0 flex-wrap items-center gap-1.5 text-xs text-neutral-400"
    >
      <span className="font-medium text-neutral-500">{activeEntity.name}</span>
      <span className="text-neutral-400">·</span>
      <span>{config.currency.code}</span>
      <span className="text-neutral-400">·</span>
      <span>{config.payroll.taxAuthority} jurisdiction</span>
    </div>
  );
}
