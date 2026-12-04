-- Add unitCost column to stock table (schema drift fix).

ALTER TABLE "stock" ADD COLUMN IF NOT EXISTS "unitCost" DECIMAL(10, 2);
