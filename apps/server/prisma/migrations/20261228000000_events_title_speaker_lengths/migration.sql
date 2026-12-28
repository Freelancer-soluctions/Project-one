-- Events model hardening (task 7.2, design D11)
-- Widen title (50 → 100) and speaker (20 → 50) so full titles and speaker
-- names fit. VARCHAR widening is metadata-only in PostgreSQL (no rewrite).

ALTER TABLE "events" ALTER COLUMN "title" TYPE VARCHAR(100);
ALTER TABLE "events" ALTER COLUMN "speaker" TYPE VARCHAR(50);
