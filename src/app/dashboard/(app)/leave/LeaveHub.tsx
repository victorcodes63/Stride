import { Suspense } from 'react';
import { CalendarOff } from 'lucide-react';

import { EmployeeLeavePanel } from '@/components/dashboard/leave/EmployeeLeavePanel';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';

/**
 * Time & Attendance → Leave is the Employee workforce queue (payroll inputs).
 * Office-staff User leave stays at /dashboard/staff-leave (personal strip).
 */
export default function LeaveHubPage() {
  return (
    <DashboardPage>
      <DashboardPageHeader
        icon={CalendarOff}
        title="Leave"
        description="Workforce leave queue, calendar, accruals, and liability."
      />
      <Suspense fallback={<PlatformContentLoader />}>
        <EmployeeLeavePanel orgWide />
      </Suspense>
    </DashboardPage>
  );
}
