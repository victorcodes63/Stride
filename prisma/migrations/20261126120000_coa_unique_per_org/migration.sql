-- Chart of account codes are unique per tenant, not globally.
DROP INDEX IF EXISTS "ChartOfAccount_code_key";

CREATE UNIQUE INDEX IF NOT EXISTS "ChartOfAccount_organizationId_code_key"
  ON "ChartOfAccount"("organizationId", "code");

CREATE INDEX IF NOT EXISTS "ChartOfAccount_organizationId_idx"
  ON "ChartOfAccount"("organizationId");
