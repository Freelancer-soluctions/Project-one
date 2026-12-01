-- expenses-payment-supplier-receipt-decimal
--  1. total: DOUBLE PRECISION -> NUMERIC(18,2). ROUND(...,2) makes the half-up
--     2-decimal rounding explicit instead of relying on the implicit cast.
--     Run apps/server/prisma/review/expenses-decimal-pre-check.sql first: NaN or
--     values >= 10^16 cannot be stored and make this statement fail.
--  2. Nullable payment method, supplier FK and receipt URL.

ALTER TABLE "expenses"
  ALTER COLUMN "total" SET DATA TYPE DECIMAL(18,2) USING ROUND("total"::numeric, 2);

ALTER TABLE "expenses"
  ADD COLUMN "paymentMethod" "paymentMethod",
  ADD COLUMN "providerId" INTEGER,
  ADD COLUMN "receiptUrl" VARCHAR(2048);

CREATE INDEX "expenses_providerId_idx" ON "expenses"("providerId");

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_providerId_fkey"
  FOREIGN KEY ("providerId") REFERENCES "productProviders"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
