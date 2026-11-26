import type { Prisma } from '@prisma/client';
import { computeInvoiceVatFromLines } from '@/lib/accounts-invoice-totals';
import { GL_ACCOUNT_CODES } from '@/lib/accounting/default-coa';
import { postJournal } from '@/lib/accounting/post-journal';
import { buildPayrollJournal } from '@/lib/payroll-gl';
import { roundKes } from '@/lib/money';

type Tx = Prisma.TransactionClient;

export async function postPayrollBatchToGl(
  tx: Tx,
  input: {
    organizationId: string;
    sourceId: string;
    date: Date;
    createdByUserId?: string | null;
    records: Array<{
      grossPay: unknown;
      netPay: unknown;
      paye: unknown;
      nssf: unknown;
      nhif: unknown;
      ahl: unknown;
      nita: unknown;
    }>;
  },
) {
  const journal = buildPayrollJournal(
    input.records.map((row) => ({
      grossPay: Number(row.grossPay ?? 0),
      netPay: Number(row.netPay ?? 0),
      paye: Number(row.paye ?? 0),
      nssf: Number(row.nssf ?? 0),
      nhif: Number(row.nhif ?? 0),
      ahl: Number(row.ahl ?? 0),
      nita: Number(row.nita ?? 0),
    })),
    { groupByCostCenter: false, date: input.date.toISOString().slice(0, 10) },
  );

  return postJournal(tx, {
    organizationId: input.organizationId,
    date: input.date,
    sourceType: 'payroll_batch',
    sourceId: input.sourceId,
    createdByUserId: input.createdByUserId,
    lines: journal.lines.map((line) => ({
      accountCode: line.accountCode,
      description: line.description,
      debit: line.debit,
      credit: line.credit,
    })),
  });
}

export async function postInvoiceToGl(
  tx: Tx,
  organizationId: string,
  invoiceId: string,
  createdByUserId?: string | null,
) {
  const invoice = await tx.accountsInvoice.findFirst({
    where: { id: invoiceId, organizationId },
    select: {
      id: true,
      invoiceNumber: true,
      issueDate: true,
      vatRateBps: true,
      totalOverrideIncVat: true,
      lines: { select: { amountExVat: true } },
    },
  });
  if (!invoice) return { posted: false, skipped: true, transactionId: null };

  const vat = computeInvoiceVatFromLines(invoice.lines, invoice.vatRateBps);
  const total = invoice.totalOverrideIncVat ? roundKes(Number(invoice.totalOverrideIncVat)) : vat.totalIncVat;
  const vatAmount = vat.vatAmount;
  const revenue = roundKes(total - vatAmount);
  const description = `Invoice #${invoice.invoiceNumber}`;

  return postJournal(tx, {
    organizationId,
    date: invoice.issueDate,
    sourceType: 'accounts_invoice',
    sourceId: invoice.id,
    createdByUserId,
    lines: [
      { accountCode: GL_ACCOUNT_CODES.accountsReceivable, description, debit: total, credit: 0 },
      { accountCode: GL_ACCOUNT_CODES.revenue, description, debit: 0, credit: revenue },
      { accountCode: GL_ACCOUNT_CODES.vatOutput, description, debit: 0, credit: vatAmount },
    ],
  });
}

export async function postVendorBillToGl(
  tx: Tx,
  organizationId: string,
  billId: string,
  createdByUserId?: string | null,
) {
  const bill = await tx.accountsVendorBill.findFirst({
    where: { id: billId, organizationId },
    select: {
      id: true,
      billRef: true,
      issueDate: true,
      vatRateBps: true,
      lines: { select: { amountExVat: true } },
    },
  });
  if (!bill) return { posted: false, skipped: true, transactionId: null };

  const vat = computeInvoiceVatFromLines(bill.lines, bill.vatRateBps);
  const description = bill.billRef ? `Vendor bill ${bill.billRef}` : `Vendor bill ${bill.id.slice(0, 8)}`;

  return postJournal(tx, {
    organizationId,
    date: bill.issueDate,
    sourceType: 'accounts_vendor_bill',
    sourceId: bill.id,
    createdByUserId,
    lines: [
      { accountCode: GL_ACCOUNT_CODES.operatingExpense, description, debit: vat.subtotalExVat, credit: 0 },
      { accountCode: GL_ACCOUNT_CODES.vatInput, description, debit: vat.vatAmount, credit: 0 },
      { accountCode: GL_ACCOUNT_CODES.accountsPayable, description, debit: 0, credit: vat.totalIncVat },
    ],
  });
}
