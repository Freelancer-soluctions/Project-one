-- CreateEnum
CREATE TYPE "SalaryType" AS ENUM ('MONTHLY', 'HOURLY', 'PER_PROJECT');

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "salaryType" "SalaryType" NOT NULL DEFAULT 'MONTHLY';
