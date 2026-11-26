import { NextRequest, NextResponse } from 'next/server';
import {
  assertReportsStaffRole,
  parseFormat,
  respondWithReport,
} from '@/app/api/reports/_shared';
import {
  buildVendorStatement,
  sumAgeingBuckets,
  type AgeingBuckets,
} from '@/lib/accounts/statements';
import { withTenant } from '@/lib/tenant-api';

export const dynamic = 'force-dynamic';

function bucketRow(label: string, ageing: AgeingBuckets): Array<string | number> {
  return [label, ageing.current, ageing.days1_30, ageing.days31_60, ageing.days61_90, ageing.over90, ageing.total];
}

export async function GET(request: NextRequest) {
  return withTenant(request, async (ctx) => {
    const denied = assertReportsStaffRole(ctx.staff);
    if (denied) return denied;
    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'Database not configured.' }, { status: 503 });
    }

    const format = parseFormat(request);
    const vendors = await ctx.run((tx) =>
      tx.accountsVendor.findMany({
        where: ctx.where(),
        select: {
          id: true,
          name: true,
          currency: true,
          contactEmail: true,
          bills: {
            select: {
              billRef: true,
              issueDate: true,
              dueDate: true,
              vatRateBps: true,
              lines: { select: { amountExVat: true } },
              allocations: { select: { amount: true } },
            },
          },
          payments: {
            select: { paidAt: true, amount: true, reference: true, method: true },
          },
        },
        orderBy: { name: 'asc' },
        take: 200,
      }),
    );

    const statements = vendors.map((v) => buildVendorStatement(v));
    const summary = sumAgeingBuckets(statements);
    const details = statements
      .filter((s) => s.ageing.total > 0)
      .map((s) => ({
        vendor: s.vendorName,
        currency: s.currency,
        ...s.ageing,
      }));

    const headers = ['Vendor / bucket', 'Current', '1–30', '31–60', '61–90', '90+', 'Total'];
    const rows = [
      bucketRow('All creditors', summary),
      ...details.map((row) => bucketRow(row.vendor, row)),
    ];

    return respondWithReport({
      format,
      json: { summary, details, count: details.length },
      title: 'Payables ageing',
      sheetName: 'Payables',
      baseFilename: 'payables-ageing',
      headers,
      rows,
      summaryLines: [
        `Outstanding creditors: ${summary.total}`,
        `Vendors with balance: ${details.length}`,
      ],
    });
  });
}
