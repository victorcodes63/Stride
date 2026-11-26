'use client';

import { Suspense } from 'react';
import { CalendarDays } from 'lucide-react';

import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { OutsourcingRotaPlanner } from '@/components/outsourcing/rota/OutsourcingRotaPlanner';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

export const dynamic = 'force-dynamic';

export default function RotaPage() {
  return (
    <Suspense fallback={<PlatformContentLoader />}>
      <DashboardPage>
        <DashboardPageHeader
          icon={CalendarDays}
          title="Rota & scheduling"
          description="Shift plans for the company workforce."
        />
        <OutsourcingRotaPlanner clientId="all" />
      </DashboardPage>
    </Suspense>
  );
}
