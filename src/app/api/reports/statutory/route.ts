import { NextRequest, NextResponse } from 'next/server';
import {
  assertReportsStaffRole,
  parseFormat,
  parsePeriod,
  respondWithReport,
} from '@/app/api/reports/_shared';
import { employeeWorkforceWhere } from '@/lib/workforce-scope';
import { withTenant } from '@/lib/tenant-api';

export const dynamic = 'force-dynamic';

type StatutoryType = 'p9' | 'p10' | 'nssf' | 'shif' | 'ahl' | 'nita';

const PERSONAL_RELIEF = 2400;

function asNumber(value: unknown): number {
  return Number(value ?? 0);
}

function reportType(value: string | null): StatutoryType {
  if (value === 'p10' || value === 'nssf' || value === 'shif' || value === 'ahl' || value === 'nita') {
    return value;
  }
  return 'p9';
}

export async function GET(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    const denied = assertReportsStaffRole(ctx.staff);
    if (denied) return denied;
    if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'Database not configured.' }, { status: 503 });

    const { year, month, periodLabel } = parsePeriod(request.nextUrl.searchParams.get('period'));
    const type = reportType(request.nextUrl.searchParams.get('type'));
    const format = parseFormat(request);
    const where =
      type === 'p9'
        ? { year }
        : {
            year,
            month,
          };

    const payrollRows = await ctx.run((tx) =>
      tx.payroll.findMany({
        where: {
          ...ctx.where(),
          ...where,
          employee: employeeWorkforceWhere(ctx.organizationId),
        },
        include: {
          employee: {
            select: {
              firstName: true,
              lastName: true,
              kraPin: true,
              idNumber: true,
            },
          },
        },
        orderBy: [{ employee: { lastName: 'asc' } }, { employee: { firstName: 'asc' } }],
      }),
    );

    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];

    if (type === 'p9') {
      headers = ['Employee', 'PIN', 'Gross Pay', 'PAYE', 'Personal Relief', 'Insurance Relief'];
      rows = payrollRows.map((row) => [
        `${row.employee.firstName} ${row.employee.lastName}`.trim(),
        row.employee.kraPin ?? '',
        asNumber(row.grossPay).toFixed(2),
        asNumber(row.paye).toFixed(2),
        PERSONAL_RELIEF.toFixed(2),
        '0.00',
      ]);
    } else if (type === 'p10') {
      headers = ['PIN', 'Employee Name', 'Gross Pay', 'Tax Charged', 'Personal Relief', 'PAYE'];
      rows = payrollRows.map((row) => {
        const paye = asNumber(row.paye);
        const taxCharged = paye + PERSONAL_RELIEF;
        return [
          row.employee.kraPin ?? '',
          `${row.employee.firstName} ${row.employee.lastName}`.trim(),
          asNumber(row.grossPay).toFixed(2),
          taxCharged.toFixed(2),
          PERSONAL_RELIEF.toFixed(2),
          paye.toFixed(2),
        ];
      });
    } else if (type === 'nssf') {
      headers = ['ID Number', 'Employee Name', 'Employee Contribution', 'Employer Contribution', 'Total'];
      rows = payrollRows.map((row) => {
        const employeeContribution = asNumber(row.nssf);
        const employerContribution = asNumber(row.nssf);
        return [
          row.employee.idNumber ?? '',
          `${row.employee.firstName} ${row.employee.lastName}`.trim(),
          employeeContribution.toFixed(2),
          employerContribution.toFixed(2),
          (employeeContribution + employerContribution).toFixed(2),
        ];
      });
    } else if (type === 'ahl') {
      headers = ['PIN', 'Employee Name', 'Gross Pay', 'Employee Housing Levy', 'Employer Housing Levy', 'Total'];
      rows = payrollRows.map((row) => {
        const employeeAhl = asNumber(row.ahl);
        return [
          row.employee.kraPin ?? '',
          `${row.employee.firstName} ${row.employee.lastName}`.trim(),
          asNumber(row.grossPay).toFixed(2),
          employeeAhl.toFixed(2),
          employeeAhl.toFixed(2),
          (employeeAhl * 2).toFixed(2),
        ];
      });
    } else if (type === 'nita') {
      headers = ['PIN', 'Employee Name', 'Gross Pay', 'NITA Levy'];
      rows = payrollRows.map((row) => [
        row.employee.kraPin ?? '',
        `${row.employee.firstName} ${row.employee.lastName}`.trim(),
        asNumber(row.grossPay).toFixed(2),
        asNumber(row.nita).toFixed(2),
      ]);
    } else {
      headers = ['PIN', 'Employee Name', 'Gross Pay', 'SHIF Deduction'];
      rows = payrollRows.map((row) => [
        row.employee.kraPin ?? '',
        `${row.employee.firstName} ${row.employee.lastName}`.trim(),
        asNumber(row.grossPay).toFixed(2),
        asNumber(row.nhif).toFixed(2),
      ]);
    }

    const payload = {
      type,
      period: periodLabel,
      count: rows.length,
      headers,
      rows,
    };

    return respondWithReport({
      format,
      json: payload,
      title: `Statutory ${type.toUpperCase()} — ${periodLabel}`,
      sheetName: `${type.toUpperCase()} ${periodLabel}`,
      baseFilename: `statutory-${type}-${periodLabel}`,
      headers,
      rows,
      summaryLines: [`Type: ${type.toUpperCase()}`, `Period: ${periodLabel}`, `Records: ${rows.length}`],
    });
  });
}
