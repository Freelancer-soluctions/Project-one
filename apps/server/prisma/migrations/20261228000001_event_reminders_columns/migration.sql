-- Event reminders (change `add-event-reminders`, tasks 1.1–1.2)
-- Flag-based reminders: 24h and 1h windows tracked on the event row.
ALTER TABLE "events"
  ADD COLUMN "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "reminder24hSentAt" TIMESTAMP(3),
  ADD COLUMN "reminder1hSentAt" TIMESTAMP(3);

-- Per-user opt-out (nullable: NULL/true = reminders enabled, false = opt-out).
ALTER TABLE "settings"
  ADD COLUMN "remindersEnabled" BOOLEAN DEFAULT true;
