import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { calculateStatutoryForPayroll } from '@/lib/payroll-calc';
import { getPayrollStatutoryRatesByClient, getPayrollStatutoryRates } from '@/lib/country-config';
import { isBiweeklyClient } from '@/lib/biweekly-payroll';
import { mapOutsourcingClientsToAccountsClients } from '@/lib/payroll-accounts-link';
import { canAccessPayroll, forbiddenResponse } from '@/lib/demo-route-access';
import { ATTENDANCE_SUMMARY_STATUSES_FOR_PAYROLL } from '@/lib/attendance-reconciliation';
import {
  overtimeAmountKes,
  unpaidDaysFromLeaves,
  unpaidLeaveDeductionKes,
} from '@/lib/payroll/period-inputs';
import { createWorkflowRun, getPayrollUserIds, sendNotification } from '@/lib/notifications';
import { payrollEmployeeWhere } from '@/lib/workforce-scope';
import { withTenant } from '@/lib/tenant-api';
import {
  payrollApiBase,
  payrollBasePath,
  resolvePayrollClientId,
  type PayrollHandlerOptions,
} from './scope';

export function createPayrollGenerateHandler({ scope }: PayrollHandlerOptions) {
  return async function POST(request: NextRequest) {
    return withTenant(request, async (ctx) => {
      if (!canAccessPayroll(ctx.staff)) {
        return forbiddenResponse('Payroll access is restricted to finance and admins.');
      }
      if (!process.env.DATABASE_URL) {
        return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
      }

      const b = body as Record<string, unknown>;
      const month = typeof b.month === 'number' ? b.month : parseInt(String(b.month ?? ''), 10);
      const year = typeof b.year === 'number' ? b.year : parseInt(String(b.year ?? ''), 10);
      const requestedClientId = typeof b.clientId === 'string' && b.clientId.trim() ? b.clientId.trim() : null;
      const clientId = await resolvePayrollClientId(
        scope,
        prisma,
        requestedClientId,
        request,
        ctx.organizationId,
      );
      const departmentId = typeof b.departmentId === 'string' && b.departmentId.trim() ? b.departmentId.trim() : null;
      const defaultLeavePay =
        typeof b.defaultLeavePay === 'number' && !Number.isNaN(b.defaultLeavePay)
          ? Math.max(0, b.defaultLeavePay)
          : typeof b.defaultLeavePay === 'string'
            ? Math.max(0, parseFloat(b.defaultLeavePay) || 0)
            : 0;

      if (Number.isNaN(month) || month < 1 || month > 12 || Number.isNaN(year)) {
        return NextResponse.json({ error: 'Valid month (1-12) and year are required' }, { status: 400 });
      }

      let biweekly = false;
      let leavePayMode: string | null = 'none';
      const c = await ctx.run((tx) =>
        tx.outsourcingClient.findFirst({
          where: { id: clientId, organizationId: ctx.organizationId },
          select: { payrollFrequency: true, leavePayMode: true },
        }),
      );
      biweekly = isBiweeklyClient(c?.payrollFrequency);
      leavePayMode = c?.leavePayMode ?? 'none';

      const statutoryRates = await getPayrollStatutoryRates({
        clientId,
        organizationId: ctx.organizationId,
      });

      const employees = await ctx.run((tx) =>
        tx.employee.findMany({
          where: payrollEmployeeWhere(scope, ctx.organizationId, clientId, {
            ...(departmentId ? { departmentId } : {}),
          }),
          select: { id: true, baseSalary: true, outsourcingClientId: true },
        }),
      );

      const accountsByOutsourcing = await mapOutsourcingClientsToAccountsClients(
        employees.map((e) => e.outsourcingClientId),
      );

      const clientModes = new Map<string, string | null>();
      const clientFrequency = new Map<string, string | null>();
      let statutoryByClient = new Map<string, Awaited<ReturnType<typeof getPayrollStatutoryRates>>>();
      const perEmployeeClient = scope === 'internal' && employees.length > 0;
      if (perEmployeeClient) {
        const clientIds = [...new Set(employees.map((e) => e.outsourcingClientId))];
        const clients = await ctx.run((tx) =>
          tx.outsourcingClient.findMany({
            where: { id: { in: clientIds }, organizationId: ctx.organizationId },
            select: { id: true, leavePayMode: true, payrollFrequency: true },
          }),
        );
        for (const client of clients) {
          clientModes.set(client.id, client.leavePayMode);
          clientFrequency.set(client.id, client.payrollFrequency);
        }
        statutoryByClient = await getPayrollStatutoryRatesByClient(clientIds, ctx.organizationId);
      }

      const existing = await ctx.run((tx) =>
        tx.payroll.findMany({
          where: {
            ...ctx.where(),
            month,
            year,
            employeeId: { in: employees.map((e) => e.id) },
          },
          select: { employeeId: true },
        }),
      );
      const existingIds = new Set(existing.map((e) => e.employeeId));
      const toCreate = employees.filter((e) => !existingIds.has(e.id));

      if (toCreate.length === 0) {
        return NextResponse.json({
          created: 0,
          skipped: employees.length,
          message: 'All employees in scope already have payroll records for this month.',
        });
      }

      await ctx.run(async (tx) => {
        const periodStart = new Date(Date.UTC(year, month - 1, 1));
        const periodEnd = new Date(Date.UTC(year, month, 1));
        const approvedLeave = await tx.leaveApplication.findMany({
          where: {
            organizationId: ctx.organizationId,
            employeeId: { in: toCreate.map((e) => e.id) },
            status: 'approved',
            startDate: { lt: periodEnd },
            endDate: { gte: periodStart },
          },
          select: {
            employeeId: true,
            startDate: true,
            endDate: true,
            days: true,
            leaveType: { select: { name: true, daysPerYear: true } },
          },
        });
        for (const e of toCreate) {
          const mode = perEmployeeClient
            ? clientModes.get(e.outsourcingClientId) ?? 'none'
            : leavePayMode;
          const rates = perEmployeeClient
            ? statutoryByClient.get(e.outsourcingClientId) ?? statutoryRates
            : statutoryRates;
          const employeeBiweekly = perEmployeeClient
            ? isBiweeklyClient(clientFrequency.get(e.outsourcingClientId))
            : biweekly;
          const basic = e.baseSalary != null ? Number(e.baseSalary) : 0;
          const attendanceAggregate = await tx.attendanceDaySummary.aggregate({
            where: {
              employeeId: e.id,
              workDate: { gte: periodStart, lt: periodEnd },
              status: { in: [...ATTENDANCE_SUMMARY_STATUSES_FOR_PAYROLL] },
            },
            _sum: { overtimeMinutes: true, holidayOvertimeMinutes: true },
          });
          const overtime = overtimeAmountKes(
            basic,
            attendanceAggregate._sum.overtimeMinutes ?? 0,
            attendanceAggregate._sum.holidayOvertimeMinutes ?? 0,
          );
          const overtimeAllowance = [
            ...(overtime.regularAmount > 0
              ? [
                  {
                    name: `Overtime 1.5x (${(overtime.regularMinutes / 60).toFixed(2)}h)`,
                    amount: overtime.regularAmount,
                  },
                ]
              : []),
            ...(overtime.holidayAmount > 0
              ? [
                  {
                    name: `Public holiday overtime (2x) (${(overtime.holidayMinutes / 60).toFixed(2)}h)`,
                    amount: overtime.holidayAmount,
                  },
                ]
              : []),
          ];
          const unpaidDays = unpaidDaysFromLeaves(approvedLeave, e.id, periodStart, periodEnd);
          const unpaidAmount = unpaidLeaveDeductionKes(basic, unpaidDays);
          const deductions =
            unpaidAmount > 0
              ? [{ name: `Unpaid leave (${unpaidDays} day(s))`, amount: unpaidAmount }]
              : [];
          const lp =
            mode === 'included_in_gross' || mode === 'paye_only' ? defaultLeavePay : 0;
          if (employeeBiweekly && basic > 0) {
            const half = Math.round(basic / 2);
            const other = basic - half;
            const employmentGross = Math.max(0, half + other + overtime.totalAmount - unpaidAmount);
            const stat = calculateStatutoryForPayroll(mode, employmentGross, lp, 0, rates);
            await tx.payroll.create({
              data: {
                organizationId: ctx.organizationId,
                employeeId: e.id,
                month,
                year,
                accountsClientId: accountsByOutsourcing.get(e.outsourcingClientId) ?? null,
                basicPay: new Decimal(employmentGross),
                period1Gross: new Decimal(half),
                period2Gross: new Decimal(other),
                grossPay: new Decimal(stat.grossPay),
                leavePay: new Decimal(lp),
                paye: new Decimal(stat.paye),
                nssf: new Decimal(stat.nssf),
                nhif: new Decimal(stat.nhif),
                ahl: new Decimal(stat.ahl),
                nita: new Decimal(stat.nita),
                netPay: new Decimal(stat.netPay),
                allowances: overtimeAllowance,
                deductions,
              },
            });
          } else {
            const employmentGross = Math.max(0, basic + overtime.totalAmount - unpaidAmount);
            const stat = calculateStatutoryForPayroll(mode, employmentGross, lp, 0, rates);
            await tx.payroll.create({
              data: {
                organizationId: ctx.organizationId,
                employeeId: e.id,
                month,
                year,
                accountsClientId: accountsByOutsourcing.get(e.outsourcingClientId) ?? null,
                basicPay: new Decimal(basic),
                grossPay: new Decimal(stat.grossPay),
                leavePay: new Decimal(lp),
                paye: new Decimal(stat.paye),
                nssf: new Decimal(stat.nssf),
                nhif: new Decimal(stat.nhif),
                ahl: new Decimal(stat.ahl),
                nita: new Decimal(stat.nita),
                netPay: new Decimal(stat.netPay),
                allowances: overtimeAllowance,
                deductions,
              },
            });
          }
        }
      });
      await ctx.audit({
        action: 'payroll.generated',
        entityType: 'PayrollBatch',
        entityId: `${year}-${month}-${clientId}`,
        route: `POST ${payrollApiBase(scope)}/generate`,
        metadata: {
          month,
          year,
          clientId,
          departmentId,
          created: toCreate.length,
          skipped: employees.length - toCreate.length,
        },
      });
      try {
        const payrollUserIds = await getPayrollUserIds();
        const workflow = await createWorkflowRun({
          module: 'payroll',
          event: 'payroll_generated',
          entityType: 'PayrollBatch',
          entityId: `${year}-${month}-${clientId}`,
          entityCode: clientId
            ? (
                await ctx.run((tx) =>
                  tx.outsourcingClient.findFirst({
                    where: { id: clientId, organizationId: ctx.organizationId },
                    select: { entityCode: true },
                  }),
                )
              )?.entityCode ?? null
            : null,
          assigneeUserId: payrollUserIds[0] ?? null,
          dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          metadata: { month, year, clientId, created: toCreate.length },
        });
        await sendNotification({
          event: 'payroll_generated',
          recipientUserIds: payrollUserIds,
          title: 'Payroll draft ready',
          body: `${month}/${year} payroll has been generated and is ready for review.`,
          href: payrollBasePath(scope),
          priority: 'info',
          channel: 'in_app',
          workflowRunId: workflow.id,
          metadata: { month, year, clientId, workflowRunId: workflow.id },
        });
      } catch (err) {
        console.error('[notifications] Failed to send payroll_generated:', err);
      }

      return NextResponse.json({
        created: toCreate.length,
        skipped: employees.length - toCreate.length,
        message: `Created ${toCreate.length} draft payroll record(s) for ${month}/${year}.${biweekly ? ' (Bi-weekly)' : ''}`,
      });
    });
  };
}
