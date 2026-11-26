-- Additive: persist quantity, unit, and unit price on invoice and credit-note lines.
-- Existing rows keep quantity 1 with a null unit price (read as unit price = amountExVat).
ALTER TABLE "AccountsInvoiceLine" ADD COLUMN IF NOT EXISTS "quantity" DECIMAL(12,3) NOT NULL DEFAULT 1;
ALTER TABLE "AccountsInvoiceLine" ADD COLUMN IF NOT EXISTS "unit" TEXT;
ALTER TABLE "AccountsInvoiceLine" ADD COLUMN IF NOT EXISTS "unitPriceExVat" DECIMAL(14,2);

ALTER TABLE "AccountsCreditNoteLine" ADD COLUMN IF NOT EXISTS "quantity" DECIMAL(12,3) NOT NULL DEFAULT 1;
ALTER TABLE "AccountsCreditNoteLine" ADD COLUMN IF NOT EXISTS "unit" TEXT;
ALTER TABLE "AccountsCreditNoteLine" ADD COLUMN IF NOT EXISTS "unitPriceExVat" DECIMAL(14,2);
