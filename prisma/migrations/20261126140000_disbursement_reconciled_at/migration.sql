-- Additive: finance can mark payroll M-Pesa lines reconciled without rewriting amounts.
ALTER TABLE "PayrollDisbursementLine" ADD COLUMN IF NOT EXISTS "reconciledAt" TIMESTAMP(3);
