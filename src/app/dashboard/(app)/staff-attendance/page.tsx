'use client';

import { Suspense } from 'react';
import { StaffAttendanceClient } from '@/components/dashboard/staff-attendance/StaffAttendanceClient';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

export default function StaffAttendancePage() {
  return (
    <Suspense fallback={<PlatformContentLoader />}>
      <StaffAttendanceClient />
    </Suspense>
  );
}
