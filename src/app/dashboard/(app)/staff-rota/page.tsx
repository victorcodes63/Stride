import { StaffRotaPlanner } from '@/components/dashboard/staff-rota/StaffRotaPlanner';

export const dynamic = 'force-dynamic';

/** Office-staff (User) rota — distinct from workforce Employee rota at /dashboard/rota. */
export default function StaffRotaPage() {
  return <StaffRotaPlanner />;
}
