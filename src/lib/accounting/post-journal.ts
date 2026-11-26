import { Decimal } from '@prisma/client/runtime/library';
import type { Prisma } from '@prisma/client';
import { DEFAULT_CHART_OF_ACCOUNTS } from '@/lib/accounting/default-coa';
import { roundKes } from '@/lib/money';

type Tx = Prisma.TransactionClient;

export type JournalLineInput = {
  accountCode: string;
  description: string;
  debit: number;
  credit: number;
};

function round2(n: number): number {
  return roundKes(n);
}

export async function ensureDefaultChartOfAccounts(tx: Tx, organizationId: string): Promise<void> {
  const existing = await tx.chartOfAccount.findMany({
    where: { organizationId },
    select: { code: true },
  });
  const have = new Set(existing.map((row) => row.code));
  const missing = DEFAULT_CHART_OF_ACCOUNTS.filter((account) => !have.has(account.code));
  if (missing.length === 0) return;
  await tx.chartOfAccount.createMany({
    data: missing.map((account) => ({
      organizationId,
      code: account.code,
      name: account.name,
      category: account.category,
      isSystem: account.isSystem,
      isActive: true,
      currency: 'KES',
    })),
    skipDuplicates: true,
  });
}

export async function alreadyPosted(
  tx: Tx,
  organizationId: string,
  sourceType: string,
  sourceId: string,
): Promise<boolean> {
  const row = await tx.generalLedgerEntry.findFirst({
    where: { organizationId, sourceType, sourceId },
    select: { id: true },
  });
  return Boolean(row);
}

export async function postJournal(
  tx: Tx,
  input: {
    organizationId: string;
    date: Date;
    sourceType: string;
    sourceId: string;
    createdByUserId?: string | null;
    lines: JournalLineInput[];
  },
): Promise<{ posted: boolean; skipped: boolean; transactionId: string | null }> {
  if (await alreadyPosted(tx, input.organizationId, input.sourceType, input.sourceId)) {
    return { posted: false, skipped: true, transactionId: null };
  }

  await ensureDefaultChartOfAccounts(tx, input.organizationId);

  const lines = input.lines
    .map((line) => ({
      ...line,
      debit: round2(Math.max(0, line.debit)),
      credit: round2(Math.max(0, line.credit)),
    }))
    .filter((line) => line.debit !== 0 || line.credit !== 0);

  if (lines.length === 0) return { posted: false, skipped: true, transactionId: null };

  const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (Math.abs(debit - credit) >= 0.005) {
    throw new Error(`Journal does not balance (debit ${debit} credit ${credit}).`);
  }

  const codes = [...new Set(lines.map((l) => l.accountCode))];
  const accounts = await tx.chartOfAccount.findMany({
    where: { organizationId: input.organizationId, code: { in: codes } },
    select: { id: true, code: true },
  });
  const byCode = new Map(accounts.map((a) => [a.code, a.id]));
  for (const code of codes) {
    if (!byCode.has(code)) {
      throw new Error(`Chart of accounts is missing code ${code}.`);
    }
  }

  const transactionId = `${input.sourceType}:${input.sourceId}`;
  await tx.generalLedgerEntry.createMany({
    data: lines.map((line) => ({
      organizationId: input.organizationId,
      accountId: byCode.get(line.accountCode)!,
      transactionId,
      date: input.date,
      description: line.description,
      debit: new Decimal(line.debit),
      credit: new Decimal(line.credit),
      reference: input.sourceId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      createdByUserId: input.createdByUserId ?? null,
    })),
  });

  return { posted: true, skipped: false, transactionId };
}
