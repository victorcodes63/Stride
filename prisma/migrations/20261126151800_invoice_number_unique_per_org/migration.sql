-- Invoice numbers are sequential per organisation, not globally across the cell.
DROP INDEX IF EXISTS "AccountsInvoice_invoiceNumber_key";

CREATE UNIQUE INDEX IF NOT EXISTS "AccountsInvoice_organizationId_invoiceNumber_key"
  ON "AccountsInvoice"("organizationId", "invoiceNumber");
