import { NextRequest, NextResponse } from 'next/server';
import {
  assertReportsStaffRole,
  parseFormat,
  respondWithReport,
} from '@/app/api/reports/_shared';
import {
  buildClientStatement,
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
    const clients = await ctx.run((tx) =>
      tx.accountsClient.findMany({
        where: ctx.where(),
        select: {
          id: true,
          name: true,
          type: true,
          currency: true,
          contactEmail: true,
          invoices: {
            select: {
              invoiceNumber: true,
              issueDate: true,
              dueDate: true,
              vatRateBps: true,
              totalOverrideIncVat: true,
              lines: { select: { amountExVat: true } },
              allocations: { select: { amount: true } },
              creditNotes: { select: { totalIncVat: true } },
            },
          },
          clientPayments: {
            select: { receivedAt: true, amount: true, reference: true, method: true },
          },
        },
        orderBy: { name: 'asc' },
        take: 200,
      }),
    );

    const statements = clients.map((c) => buildClientStatement(c));
    const summary = sumAgeingBuckets(statements);
    const details = statements
      .filter((s) => s.ageing.total > 0)
      .map((s) => ({
        client: s.clientName,
        currency: s.currency,
        ...s.ageing,
      }));

    const headers = ['Client / bucket', 'Current', '1–30', '31–60', '61–90', '90+', 'Total'];
    const rows = [
      bucketRow('All debtors', summary),
      ...details.map((row) => bucketRow(row.client, row)),
    ];

    return respondWithReport({
      format,
      json: { summary, details, count: details.length },
      title: 'Receivables ageing',
      sheetName: 'Receivables',
      baseFilename: 'receivables-ageing',
      headers,
      rows,
      summaryLines: [
        `Outstanding debtors: ${summary.total}`,
        `Clients with balance: ${details.length}`,
      ],
    });
  });
}
