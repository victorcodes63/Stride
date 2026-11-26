import { NextRequest, NextResponse } from 'next/server';
import { employeeWorkforceWhere } from '@/lib/workforce-scope';
import { withTenant } from '@/lib/tenant-api';

export async function GET(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    if (!process.env.DATABASE_URL) return NextResponse.json([], { status: 200 });

    const status = request.nextUrl.searchParams.get('status')?.trim().toLowerCase();
    const requestedClientId = request.nextUrl.searchParams.get('clientId');

    const rows = await ctx.run((tx) =>
      tx.leaveApplication.findMany({
        where: {
          ...ctx.where(),
          employee: employeeWorkforceWhere(ctx.organizationId, requestedClientId),
          ...(status ? { status } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          leaveType: { select: { id: true, name: true } },
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeNumber: true,
              department: { select: { name: true } },
            },
          },
        },
        take: 200,
      }),
    );

    return NextResponse.json(
      rows.map((item) => ({
        id: item.id,
        employeeId: item.employeeId,
        employeeName: `${item.employee.firstName} ${item.employee.lastName}`.trim(),
        employeeNumber: item.employee.employeeNumber,
        departmentName: item.employee.department?.name ?? null,
        leaveTypeId: item.leaveTypeId,
        leaveTypeName: item.leaveType.name,
        startDate: item.startDate.toISOString().slice(0, 10),
        endDate: item.endDate.toISOString().slice(0, 10),
        days: item.days,
        status: item.status,
        reason: item.reason,
        createdAt: item.createdAt.toISOString(),
      })),
    );
  });
}
