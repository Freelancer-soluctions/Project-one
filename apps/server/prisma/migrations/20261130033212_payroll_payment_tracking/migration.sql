-- CreateEnum
CREATE TYPE "payrollStatus" AS ENUM ('DRAFT', 'PAID', 'CANCELLED');

-- AlterTable
ALTER TABLE "payroll" ADD COLUMN     "bonuses" VARCHAR(128),
ADD COLUMN     "imss" VARCHAR(128),
ADD COLUMN     "infonavit" VARCHAR(128),
ADD COLUMN     "isr" VARCHAR(128),
ADD COLUMN     "otherDeductions" VARCHAR(128),
ADD COLUMN     "paymentDate" TIMESTAMP(3),
ADD COLUMN     "paymentStatus" "payrollStatus" NOT NULL DEFAULT 'DRAFT';
