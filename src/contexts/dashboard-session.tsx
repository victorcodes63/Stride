'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { BOOTSTRAP_PENDING_MODULES } from '@/lib/bootstrap-pending-modules';
import type { ModuleKey } from '@/lib/modules';
import type { OverviewCoreMetrics } from '@/lib/dashboard-overview-metrics';
import type { DashboardOverviewLayout } from '@/lib/dashboard-overview-layout';
import type { DeploymentTier } from '@/lib/deployment-tier-shared';
import type { UserSummary } from '@/types/dashboard';

type DashboardSessionValue = {
  user: UserSummary | null;
  modules: Record<ModuleKey, boolean>;
  deploymentTier: DeploymentTier;
  overviewCore: OverviewCoreMetrics | null;
  overviewLayout: DashboardOverviewLayout | null;
  overviewLayoutIsCustom: boolean;
  pinnedNav: string[] | null;
};

const DashboardSessionContext = createContext<DashboardSessionValue>({
  user: null,
  modules: BOOTSTRAP_PENDING_MODULES,
  deploymentTier: 'growth',
  overviewCore: null,
  overviewLayout: null,
  overviewLayoutIsCustom: false,
  pinnedNav: null,
});

export function DashboardSessionProvider({
  user,
  modules,
  deploymentTier = 'growth',
  overviewCore = null,
  overviewLayout = null,
  overviewLayoutIsCustom = false,
  pinnedNav = null,
  children,
}: {
  user: UserSummary | null;
  modules: Record<ModuleKey, boolean>;
  deploymentTier?: DeploymentTier;
  overviewCore?: OverviewCoreMetrics | null;
  overviewLayout?: DashboardOverviewLayout | null;
  overviewLayoutIsCustom?: boolean;
  pinnedNav?: string[] | null;
  children: ReactNode;
}) {
  return (
    <DashboardSessionContext.Provider
      value={{
        user,
        modules,
        deploymentTier,
        overviewCore,
        overviewLayout,
        overviewLayoutIsCustom,
        pinnedNav,
      }}
    >
      {children}
    </DashboardSessionContext.Provider>
  );
}

export function useDashboardSession() {
  return useContext(DashboardSessionContext);
}
