-- Events model hardening (tasks 2.4, 2.5, 2.6)

-- 2.4: updatedBy audit column + FK to users.id (nullable)
ALTER TABLE "events" ADD COLUMN "updatedBy" INTEGER;

-- Backfill: for rows already updated before this column existed, the best
-- available actor is the creator.
UPDATE "events" SET "updatedBy" = "createdBy" WHERE "updatedOn" IS NOT NULL;

ALTER TABLE "events"
  ADD CONSTRAINT "events_updatedBy_fkey"
  FOREIGN KEY ("updatedBy") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- 2.5: preserve the audit trail — registration_log rows must not be cascaded
-- away when an attendee row is deleted.
ALTER TABLE "registration_log" DROP CONSTRAINT "registration_log_attendeeId_fkey";

ALTER TABLE "registration_log"
  ADD CONSTRAINT "registration_log_attendeeId_fkey"
  FOREIGN KEY ("attendeeId") REFERENCES "attendees"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.6: drop redundant index — already covered by @@unique([eventId, userId])
DROP INDEX IF EXISTS "attendees_eventId_userId_idx";
