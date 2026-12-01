-- expenses-payment-supplier-receipt-decimal: pre-check before migration
-- 20261202000000_expenses_payment_supplier_receipt_decimal.
--
-- Run on the target database BEFORE `migrate deploy`. The cast
-- DOUBLE PRECISION -> NUMERIC(18,2) fails for NaN/Infinity and for magnitudes
-- >= 10^16. Expected result: every count is 0.

SELECT
  count(*) FILTER (WHERE "total" = 'NaN'::float8)                    AS nan_rows,
  count(*) FILTER (WHERE "total" IN ('Infinity'::float8, '-Infinity'::float8)) AS infinite_rows,
  count(*) FILTER (WHERE abs("total") >= 1e16)                       AS out_of_range_rows,
  count(*) FILTER (WHERE "total" <> round("total"::numeric, 2)::float8) AS rounded_rows
FROM "expenses";

-- rounded_rows is informational: those rows keep their value rounded half-up to 2 decimals.
