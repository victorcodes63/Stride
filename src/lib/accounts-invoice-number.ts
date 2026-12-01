import type { Prisma } from '@prisma/client';

/** Second key for pg_advisory_xact_lock(hashtext(orgId), ns) — org-scoped invoice sequence. */
const ACCOUNTS_INVOICE_NUMBER_LOCK = 424242;

export async function peekNextAccountsInvoiceNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<number> {
  const maxInvoiceNumber = await tx.accountsInvoice.aggregate({
    where: { organizationId },
    _max: { invoiceNumber: true },
  });
  return (maxInvoiceNumber._max.invoiceNumber ?? 0) + 1;
}

/**
 * Next invoice number for this organisation (all clients share one sequence).
 * Call inside the same transaction as the insert.
 */
export async function allocateNextAccountsInvoiceNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<number> {
  // Prisma binds JS numbers as bigint; pg_advisory_xact_lock(int, int) needs integers.
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(
      hashtext(${organizationId})::integer,
      ${ACCOUNTS_INVOICE_NUMBER_LOCK}::integer
    )
  `;
  return peekNextAccountsInvoiceNumber(tx, organizationId);
}
