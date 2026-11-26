import { Suspense } from 'react';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DepartmentDetailView } from '@/components/outsourcing/DepartmentDetailView';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

export default async function OutsourcingDepartmentDetailPage({
  params,
}: {
  params: Promise<{ departmentId: string }>;
}) {
  const { departmentId } = await params;
  return (
    <Suspense
      fallback={<PlatformContentLoader />}
    >
      <DepartmentDetailView departmentId={departmentId} backHref="/dashboard/outsourcing/departments" />
    </Suspense>
  );
}
