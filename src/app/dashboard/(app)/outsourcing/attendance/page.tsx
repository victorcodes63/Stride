'use client';

import { Suspense } from 'react';
import { EmployeeAttendancePanel } from '@/components/dashboard/attendance/EmployeeAttendancePanel';

export default function OutsourcingAttendancePage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-neutral-100" />}>
      <EmployeeAttendancePanel />
    </Suspense>
  );
}
