-- AlterTable
ALTER TABLE "products" ADD COLUMN     "leadTimeDays" INTEGER,
ADD COLUMN     "minOrderQuantity" INTEGER,
ADD COLUMN     "taxRate" DECIMAL(5,2);
