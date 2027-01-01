-- Events model hardening (task 2.1)
-- Backfill invalid registration_log.changedBy references to NULL to preserve
-- audit rows before adding the foreign key to users.id.
UPDATE "registration_log" rl
SET "changedBy" = NULL
WHERE rl."changedBy" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "users" u WHERE u."id" = rl."changedBy"
  );

-- Add nullable FK registration_log.changedBy -> users.id
ALTER TABLE "registration_log"
  ADD CONSTRAINT "registration_log_changedBy_fkey"
  FOREIGN KEY ("changedBy") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
