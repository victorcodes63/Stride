import { NextRequest, NextResponse } from 'next/server';
import { departmentWorkforceWhere } from '@/lib/workforce-scope';
import { canAccessPayroll, forbiddenResponse } from '@/lib/demo-route-access';
import { withTenant } from '@/lib/tenant-api';

/**
 * Departments for the company's own workforce (primary workspace client).
 * Payroll-module scoped so internal payroll never depends on the HR Outsourcing module.
 */
export async function GET(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    if (!canAccessPayroll(ctx.staff)) {
      return forbiddenResponse('Payroll access is restricted to finance and admins.');
    }
    if (!process.env.DATABASE_URL) {
      return NextResponse.json([], { status: 200 });
    }

    const departments = await ctx.run((tx) =>
      tx.department.findMany({
        where: departmentWorkforceWhere(ctx.organizationId, null),
        orderBy: { name: 'asc' },
        include: { _count: { select: { employees: true } } },
      }),
    );

    return NextResponse.json(
      departments.map((d) => ({
        id: d.id,
        name: d.name,
        employeeCount: d._count.employees,
      })),
    );
  });
}
