import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { canAccessPayroll, forbiddenResponse } from '@/lib/demo-route-access';
import {
  buildEmployeeReadinessRows,
  computePayrollVariance,
  priorPayrollPeriod,
  sumPayrollTotals,
} from '@/lib/payroll/run-wizard';
import { ATTENDANCE_SUMMARY_STATUSES_FOR_PAYROLL } from '@/lib/attendance-reconciliation';
import {
  overtimeAmountKes,
  unpaidDaysFromLeaves,
  unpaidLeaveDeductionKes,
} from '@/lib/payroll/period-inputs';
import { payrollEmployeeWhere } from '@/lib/workforce-scope';
import { withTenant } from '@/lib/tenant-api';
import { resolvePayrollClientId, type PayrollHandlerOptions } from './scope';

export function createPayrollRunOverviewHandler({ scope }: PayrollHandlerOptions) {
  return async function GET(request: NextRequest) {
    return withTenant(request, async (ctx) => {
      if (!canAccessPayroll(ctx.staff)) {
        return forbiddenResponse('Payroll access is restricted to finance and admins.');
      }
      if (!process.env.DATABASE_URL) {
        return NextResponse.json({ error: 'Database not configured.' }, { status: 503 });
      }

      const { searchParams } = new URL(request.url);
      const month = searchParams.get('month') ? parseInt(searchParams.get('month')!, 10) : NaN;
      const year = searchParams.get('year') ? parseInt(searchParams.get('year')!, 10) : NaN;
      const requestedClientId = searchParams.get('clientId') || undefined;
      const clientId = await resolvePayrollClientId(
        scope,
        prisma,
        requestedClientId,
        request,
        ctx.organizationId,
      );
      const departmentId = searchParams.get('departmentId') || undefined;

      if (Number.isNaN(month) || month < 1 || month > 12 || Number.isNaN(year)) {
        return NextResponse.json({ error: 'Valid month (1-12) and year are required' }, { status: 400 });
      }

      const employeeWhere = payrollEmployeeWhere(scope, ctx.organizationId, clientId, {
        ...(departmentId ? { departmentId } : {}),
        employmentStatus: 'active',
      });

      const [employees, payrolls, priorPeriod] = await Promise.all([
        ctx.run((tx) =>
          tx.employee.findMany({
            where: employeeWhere,
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeNumber: true,
              kraPin: true,
              nssfNumber: true,
              bankName: true,
              bankAccountNumber: true,
              baseSalary: true,
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          }),
        ),
        ctx.run((tx) =>
          tx.payroll.findMany({
            where: {
              ...ctx.where(),
              month,
              year,
              employee: employeeWhere,
            },
            select: {
              id: true,
              employeeId: true,
              status: true,
              grossPay: true,
              netPay: true,
              paye: true,
              nssf: true,
              nhif: true,
              ahl: true,
              employee: {
                select: { firstName: true, lastName: true },
              },
            },
          }),
        ),
        priorPayrollPeriod(month, year),
      ]);

      const priorPayrolls = await ctx.run((tx) =>
        tx.payroll.findMany({
          where: {
            ...ctx.where(),
            month: priorPeriod.month,
            year: priorPeriod.year,
            employee: employeeWhere,
          },
          select: {
            employeeId: true,
            grossPay: true,
            netPay: true,
          },
        }),
      );

      const periodStart = new Date(Date.UTC(year, month - 1, 1));
      const periodEnd = new Date(Date.UTC(year, month, 1));
      const employeeIds = employees.map((e) => e.id);
      const approvedLeave =
        employeeIds.length === 0
          ? []
          : await ctx.run((tx) =>
              tx.leaveApplication.findMany({
                where: {
                  organizationId: ctx.organizationId,
                  employeeId: { in: employeeIds },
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
              }),
            );
      const overtimeByEmployee =
        employeeIds.length === 0
          ? []
          : await ctx.run((tx) =>
              tx.attendanceDaySummary.groupBy({
                by: ['employeeId'],
                where: {
                  organizationId: ctx.organizationId,
                  employeeId: { in: employeeIds },
                  workDate: { gte: periodStart, lt: periodEnd },
                  status: { in: [...ATTENDANCE_SUMMARY_STATUSES_FOR_PAYROLL] },
                },
                _sum: { overtimeMinutes: true, holidayOvertimeMinutes: true },
              }),
            );

      const overtimeMap = new Map(
        overtimeByEmployee.map((row) => [
          row.employeeId,
          { overtimeMinutes: row._sum.overtimeMinutes ?? 0, holidayOvertimeMinutes: row._sum.holidayOvertimeMinutes ?? 0 },
        ]),
      );

      const timeEmployees = employees
        .map((employee) => {
          const basic = Number(employee.baseSalary ?? 0);
          const unpaidDays = unpaidDaysFromLeaves(approvedLeave, employee.id, periodStart, periodEnd);
          const unpaidAmount = unpaidLeaveDeductionKes(basic, unpaidDays);
          const ot = overtimeMap.get(employee.id);
          const overtime = overtimeAmountKes(basic, ot?.overtimeMinutes ?? 0, ot?.holidayOvertimeMinutes ?? 0);
          if (unpaidDays <= 0 && overtime.totalAmount <= 0) return null;
          return {
            employeeId: employee.id,
            employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
            unpaidDays,
            unpaidAmount,
            overtimeHours: overtime.hours,
            overtimeAmount: overtime.totalAmount,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      const timeInputs = {
        unpaidDays: timeEmployees.reduce((s, r) => s + r.unpaidDays, 0),
        unpaidAmount: timeEmployees.reduce((s, r) => s + r.unpaidAmount, 0),
        overtimeHours: Math.round(timeEmployees.reduce((s, r) => s + r.overtimeHours, 0) * 100) / 100,
        overtimeAmount: timeEmployees.reduce((s, r) => s + r.overtimeAmount, 0),
        employees: timeEmployees.slice(0, 20),
      };

      const readiness = buildEmployeeReadinessRows(employees);

      // Setup readiness — is the workforce ready to run payroll at all?
      const staffWithSalaryCount = employees.filter((e) => Number(e.baseSalary ?? 0) > 0).length;

      // Pay-method split for the period: employees with complete bank details are
      // paid via the bank CSV file; everyone else defaults to the M-Pesa B2C rail.
      const hasBankByEmployee = new Map(
        employees.map((e) => [
          e.id,
          Boolean((e.bankName ?? '').trim()) && Boolean((e.bankAccountNumber ?? '').trim()),
        ]),
      );
      let mpesaCount = 0;
      let mpesaNet = 0;
      let bankCount = 0;
      let bankNet = 0;
      for (const p of payrolls) {
        const net = Number(p.netPay) || 0;
        if (hasBankByEmployee.get(p.employeeId)) {
          bankCount += 1;
          bankNet += net;
        } else {
          mpesaCount += 1;
          mpesaNet += net;
        }
      }

      const draftCount = payrolls.filter((p) => p.status === 'draft').length;
      const approvedCount = payrolls.filter((p) => p.status === 'approved').length;
      const paidCount = payrolls.filter((p) => p.status === 'paid').length;
      const totals = sumPayrollTotals(
        payrolls.map((p) => ({
          grossPay: Number(p.grossPay),
          netPay: Number(p.netPay),
          paye: Number(p.paye),
          nssf: Number(p.nssf),
          nhif: Number(p.nhif),
          ahl: Number(p.ahl),
        })),
      );

      const variance = computePayrollVariance(
        payrolls.map((p) => ({
          employeeId: p.employeeId,
          employeeName: `${p.employee.firstName} ${p.employee.lastName}`.trim(),
          grossPay: Number(p.grossPay),
          netPay: Number(p.netPay),
        })),
        priorPayrolls.map((p) => ({
          employeeId: p.employeeId,
          grossPay: Number(p.grossPay),
          netPay: Number(p.netPay),
        })),
        priorPeriod,
      );

      const batchEntityId = `${year}-${month}-${clientId}`;
      const auditEvents = await ctx.run((tx) =>
        tx.auditEvent.findMany({
          where: {
            organizationId: ctx.organizationId,
            OR: [
              { entityId: batchEntityId, entityType: 'PayrollBatch' },
              { action: { in: ['payroll.run.approve', 'payroll.approved', 'payroll.generated'] } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            action: true,
            actorEmail: true,
            createdAt: true,
            entityId: true,
            metadata: true,
          },
        }),
      );

      const scopedAudit = auditEvents.filter((e) => {
        if (e.entityId === batchEntityId) return true;
        const meta = e.metadata as { month?: number; year?: number } | null;
        return meta?.month === month && meta?.year === year;
      });

      return NextResponse.json({
        month,
        year,
        clientId,
        departmentId: departmentId ?? null,
        scope: {
          employeeCount: employees.length,
          payrollCount: payrolls.length,
          draftCount,
          approvedCount,
          paidCount,
        },
        setup: {
          staffCount: employees.length,
          staffWithSalaryCount,
          staffMissingSalaryCount: Math.max(0, employees.length - staffWithSalaryCount),
        },
        payMethods: {
          mpesaCount,
          mpesaNet,
          bankCount,
          bankNet,
        },
        validation: {
          readyCount: readiness.readyCount,
          issueCount: readiness.rows.length,
          issues: readiness.rows,
        },
        timeInputs,
        totals,
        variance: {
          priorMonth: variance.priorMonth,
          priorYear: variance.priorYear,
          grossDelta: variance.grossDelta,
          netDelta: variance.netDelta,
          grossDeltaPct: variance.grossDeltaPct,
          topMovers: variance.rows.slice(0, 10),
        },
        auditTrail: scopedAudit.slice(0, 8).map((e) => ({
          id: e.id,
          action: e.action,
          actorEmail: e.actorEmail,
          createdAt: e.createdAt.toISOString(),
        })),
      });
    });
  };
}
