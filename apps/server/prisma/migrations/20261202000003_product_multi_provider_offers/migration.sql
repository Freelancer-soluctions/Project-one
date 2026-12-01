-- product-multi-provider-offers (expand phase).
-- Adds the productProviderOffer join entity, makes the legacy single-provider
-- link nullable and backfills one primary offer per existing product.

-- DropForeignKey
ALTER TABLE "products" DROP CONSTRAINT "products_productProviderId_fkey";

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "primaryOfferId" INTEGER,
ALTER COLUMN "productProviderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "productProviderOffer" (
    "id" SERIAL NOT NULL,
    "productId" INTEGER NOT NULL,
    "providerId" INTEGER NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "cost" DECIMAL(10,2) NOT NULL,
    "minOrderQuantity" INTEGER,
    "leadTimeDays" INTEGER,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdOn" TIMESTAMP(3) NOT NULL,
    "createdBy" INTEGER NOT NULL,
    "updatedOn" TIMESTAMP(3),
    "updatedBy" INTEGER,

    CONSTRAINT "productProviderOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "productProviderOffer_productId_isPrimary_idx" ON "productProviderOffer"("productId", "isPrimary");

-- CreateIndex
CREATE UNIQUE INDEX "productProviderOffer_productId_providerId_key" ON "productProviderOffer"("productId", "providerId");

-- CreateIndex
CREATE UNIQUE INDEX "products_primaryOfferId_key" ON "products"("primaryOfferId");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_productProviderId_fkey" FOREIGN KEY ("productProviderId") REFERENCES "productProviders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_primaryOfferId_fkey" FOREIGN KEY ("primaryOfferId") REFERENCES "productProviderOffer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productProviderOffer" ADD CONSTRAINT "productProviderOffer_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productProviderOffer" ADD CONSTRAINT "productProviderOffer_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "productProviders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productProviderOffer" ADD CONSTRAINT "productProviderOffer_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productProviderOffer" ADD CONSTRAINT "productProviderOffer_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill (RN-PO-005): one primary offer per product from the legacy link.
-- Idempotent: products that already have offers are skipped.
INSERT INTO "productProviderOffer" (
    "productId",
    "providerId",
    "price",
    "cost",
    "minOrderQuantity",
    "leadTimeDays",
    "isPrimary",
    "active",
    "createdOn",
    "createdBy"
)
SELECT
    p."id",
    p."productProviderId",
    p."price",
    p."cost",
    p."minOrderQuantity",
    p."leadTimeDays",
    true,
    true,
    p."createdOn",
    p."createdBy"
FROM "products" p
WHERE p."productProviderId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "productProviderOffer" o WHERE o."productId" = p."id"
  );

-- Point each product at the primary offer created above.
UPDATE "products" p
SET "primaryOfferId" = o."id"
FROM "productProviderOffer" o
WHERE o."productId" = p."id"
  AND o."isPrimary" = true
  AND p."primaryOfferId" IS NULL;
