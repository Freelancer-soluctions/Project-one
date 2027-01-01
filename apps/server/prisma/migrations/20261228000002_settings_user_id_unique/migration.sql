-- Drop duplicate settings rows per user before adding the unique index.
-- Keep the newest row (highest id) for each userId.
DELETE FROM "settings" AS older
USING "settings" AS newer
WHERE older."userId" = newer."userId"
  AND older."id" < newer."id";

-- CreateIndex
CREATE UNIQUE INDEX "settings_userId_key" ON "settings"("userId");
