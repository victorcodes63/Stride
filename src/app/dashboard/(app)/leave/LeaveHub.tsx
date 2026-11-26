import { Suspense } from 'react';
import { CalendarOff } from 'lucide-react';

import { EmployeeLeavePanel } from '@/components/dashboard/leave/EmployeeLeavePanel';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';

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
      <Suspense fallback={<div className="py-16 text-center text-sm text-neutral-500">Loading leave…</div>}>
        <EmployeeLeavePanel orgWide />
      </Suspense>
    </DashboardPage>
  );
}
