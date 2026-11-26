'use client';

import { Suspense } from 'react';
import { CalendarDays } from 'lucide-react';

import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { OutsourcingRotaPlanner } from '@/components/outsourcing/rota/OutsourcingRotaPlanner';

export const dynamic = 'force-dynamic';

export default function RotaPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-neutral-100" />}>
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
