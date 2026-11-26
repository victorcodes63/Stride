'use client';

import { Suspense } from 'react';
import { EmployeeAttendancePanel } from '@/components/dashboard/attendance/EmployeeAttendancePanel';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

export default function OutsourcingAttendancePage() {
  return (
    <Suspense fallback={<PlatformContentLoader />}>
      <EmployeeAttendancePanel />
    </Suspense>
  );
}
