import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { withAccountsTenant } from '@/lib/accounts-tenant-api';
import { getAccountsAccess } from '@/lib/accounts-access';
import { computeInvoiceVatFromLines } from '@/lib/accounts-invoice-totals';
import { recomputeInvoiceStatusesForInvoiceIds } from '@/lib/accounts-invoice-allocation-status';
import { sumCreditTotalForInvoice, sumCreditTotalsByInvoiceIds } from '@/lib/accounts-credit-note-totals';
import { isMpesaMethod, matchMpesaReferences, unmatchedKes } from '@/lib/accounts/mpesa-reconciliation';
import { roundKes } from '@/lib/money';
import { reportApiError } from '@/lib/monitoring';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return withAccountsTenant(request, async (ctx) => {
    const access = await getAccountsAccess(ctx.staff.id, ctx.staff.role);
    const month = parseInt(request.nextUrl.searchParams.get('month') ?? '', 10);
    const year = parseInt(request.nextUrl.searchParams.get('year') ?? '', 10);
    const now = new Date();
    const filterMonth = Number.isFinite(month) && month >= 1 && month <= 12 ? month : now.getUTCMonth() + 1;
    const filterYear = Number.isFinite(year) && year >= 2000 ? year : now.getUTCFullYear();

    const [disbursementLines, clientPayments, invoices, creditByInvoice] = await ctx.run(async (tx) => {
      const lines = await tx.payrollDisbursementLine.findMany({
        where: {
          organizationId: ctx.organizationId,
          batch: { channel: 'mpesa' },
          payroll: { month: filterMonth, year: filterYear },
        },
        include: {
          batch: { select: { id: true, status: true } },
          payroll: { select: { month: true, year: true } },
          employee: { select: { firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      });

      const payments = await tx.accountsClientPayment.findMany({
        where: {
          organizationId: ctx.organizationId,
          receivedAt: {
            gte: new Date(Date.UTC(filterYear, filterMonth - 1, 1)),
            lt: new Date(Date.UTC(filterYear, filterMonth, 1)),
          },
        },
        include: {
          client: { select: { name: true } },
          allocations: { select: { amount: true } },
        },
        orderBy: { receivedAt: 'desc' },
        take: 500,
      });

      const openInvoices = await tx.accountsInvoice.findMany({
        where: {
          organizationId: ctx.organizationId,
          status: { in: ['unpaid', 'partial'] },
        },
        include: {
          lines: true,
          allocations: { select: { amount: true } },
          accountsClient: { select: { id: true, name: true } },
        },
        orderBy: { issueDate: 'desc' },
        take: 200,
      });

      const creditByInvoice = await sumCreditTotalsByInvoiceIds(
        tx,
        openInvoices.map((inv) => inv.id),
      );
      return [lines, payments, openInvoices, creditByInvoice] as const;
    });

    const mpesaReceipts = clientPayments.filter((p) => isMpesaMethod(p.method));
    const matches = matchMpesaReferences(
      disbursementLines.map((l) => ({ lineId: l.id, providerRef: l.providerRef })),
      mpesaReceipts.map((p) => ({ paymentId: p.id, reference: p.reference })),
    );

    const matchedLineIds = new Set(matches.values());
    const openInvoiceRows = invoices.map((inv) => {
      const { totalIncVat } = computeInvoiceVatFromLines(inv.lines, inv.vatRateBps);
      const allocated = inv.allocations.reduce((s, a) => s + Number(a.amount), 0);
      const credited = creditByInvoice.get(inv.id) ?? 0;
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        clientId: inv.clientId,
        clientName: inv.accountsClient.name,
        balanceDue: unmatchedKes(totalIncVat, allocated + credited),
      };
    });

    return NextResponse.json({
      period: { month: filterMonth, year: filterYear },
      canManagePayments: access.canManagePayments,
      disbursements: disbursementLines.map((l) => ({
        lineId: l.id,
        batchId: l.batch.id,
        batchStatus: l.batch.status,
        payrollMonth: l.payroll.month,
        payrollYear: l.payroll.year,
        employeeName: `${l.employee.firstName} ${l.employee.lastName}`.trim(),
        amount: roundKes(Number(l.amount)),
        phone: l.phone,
        providerRef: l.providerRef,
        status: l.status,
        reconciled: Boolean(l.reconciledAt) || (l.providerRef ? matchedLineIds.has(l.id) : false),
        reconciledAt: l.reconciledAt?.toISOString() ?? null,
      })),
      receipts: mpesaReceipts.map((p) => {
        const allocated = p.allocations.reduce((s, a) => s + Number(a.amount), 0);
        const amount = roundKes(Number(p.amount));
        return {
          paymentId: p.id,
          clientId: p.clientId,
          clientName: p.client.name,
          receivedAt: p.receivedAt.toISOString().slice(0, 10),
          amount,
          reference: p.reference,
          method: p.method,
          allocatedTotal: roundKes(allocated),
          unmatchedBalance: unmatchedKes(amount, allocated),
          matchedDisbursementLineId: matches.get(p.id) ?? null,
        };
      }),
      openInvoices: openInvoiceRows.filter((row) => row.balanceDue > 0),
      summary: {
        disbursementCount: disbursementLines.length,
        receiptCount: mpesaReceipts.length,
        matchedPairs: matches.size,
        unreconciledDisbursements: disbursementLines.filter(
          (l) => !l.reconciledAt && !(l.providerRef && matchedLineIds.has(l.id)),
        ).length,
      },
    });
  });
}

export async function POST(request: NextRequest) {
  return withAccountsTenant(request, async (ctx) => {
    const access = await getAccountsAccess(ctx.staff.id, ctx.staff.role);
    if (!access.canManagePayments) {
      return NextResponse.json({ error: 'You do not have permission to reconcile M-Pesa.' }, { status: 403 });
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim() : '';

    try {
      if (action === 'mark-disbursement') {
        const lineId = typeof body.lineId === 'string' ? body.lineId.trim() : '';
        const reconciled = body.reconciled !== false;
        if (!lineId) return NextResponse.json({ error: 'lineId is required.' }, { status: 400 });

        const updated = await ctx.run(async (tx) => {
          const line = await tx.payrollDisbursementLine.findFirst({
            where: { id: lineId, organizationId: ctx.organizationId },
            select: { id: true },
          });
          if (!line) return null;
          return tx.payrollDisbursementLine.update({
            where: { id: lineId },
            data: { reconciledAt: reconciled ? new Date() : null },
            select: { id: true, reconciledAt: true },
          });
        });
        if (!updated) return NextResponse.json({ error: 'Disbursement line not found.' }, { status: 404 });
        return NextResponse.json({
          ok: true,
          lineId: updated.id,
          reconciledAt: updated.reconciledAt?.toISOString() ?? null,
        });
      }

      if (action === 'allocate') {
        const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
        const invoiceId = typeof body.invoiceId === 'string' ? body.invoiceId.trim() : '';
        if (!paymentId || !invoiceId) {
          return NextResponse.json({ error: 'paymentId and invoiceId are required.' }, { status: 400 });
        }

        const result = await ctx.run(async (tx) => {
          const payment = await tx.accountsClientPayment.findFirst({
            where: { id: paymentId, organizationId: ctx.organizationId },
            include: { allocations: true },
          });
          if (!payment) throw Object.assign(new Error('PAYMENT_NOT_FOUND'), { code: 'PAYMENT_NOT_FOUND' });

          const invoice = await tx.accountsInvoice.findFirst({
            where: { id: invoiceId, organizationId: ctx.organizationId },
            include: { lines: true, allocations: true },
          });
          if (!invoice) throw Object.assign(new Error('INVOICE_NOT_FOUND'), { code: 'INVOICE_NOT_FOUND' });
          if (invoice.clientId !== payment.clientId) {
            throw Object.assign(new Error('CLIENT_MISMATCH'), { code: 'CLIENT_MISMATCH' });
          }

          const paymentUnmatched = unmatchedKes(
            Number(payment.amount),
            payment.allocations.reduce((s, a) => s + Number(a.amount), 0),
          );
          const { totalIncVat } = computeInvoiceVatFromLines(invoice.lines, invoice.vatRateBps);
          const already = invoice.allocations.reduce((s, a) => s + Number(a.amount), 0);
          const credited = await sumCreditTotalForInvoice(tx, invoice.id);
          const invoiceBalance = unmatchedKes(totalIncVat, already + credited);
          const requested =
            body.amount != null ? roundKes(body.amount as number | string) : Math.min(paymentUnmatched, invoiceBalance);
          const amount = roundKes(Math.min(requested, paymentUnmatched, invoiceBalance));
          if (amount <= 0) {
            throw Object.assign(new Error('NOTHING_TO_ALLOCATE'), { code: 'NOTHING_TO_ALLOCATE' });
          }

          await tx.accountsInvoicePaymentAllocation.create({
            data: {
              organizationId: ctx.organizationId,
              paymentId: payment.id,
              invoiceId: invoice.id,
              amount: new Prisma.Decimal(amount),
            },
          });
          await recomputeInvoiceStatusesForInvoiceIds(tx, [invoice.id]);
          return { amount };
        });

        return NextResponse.json({ ok: true, allocated: result.amount });
      }

      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    } catch (error: unknown) {
      const code = (error as { code?: string }).code;
      if (code === 'PAYMENT_NOT_FOUND') return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 });
      if (code === 'INVOICE_NOT_FOUND') return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 });
      if (code === 'CLIENT_MISMATCH') {
        return NextResponse.json({ error: 'Invoice belongs to a different billing client.' }, { status: 400 });
      }
      if (code === 'NOTHING_TO_ALLOCATE') {
        return NextResponse.json({ error: 'Nothing left to allocate on this receipt or invoice.' }, { status: 400 });
      }
      await reportApiError({
        route: 'POST /api/accounts/mpesa-reconciliation',
        message: error instanceof Error ? error.message : String(error),
      });
      return NextResponse.json({ error: 'Failed to update reconciliation.' }, { status: 500 });
    }
  });
}
