import { z } from 'zod';

import { getZodErrorMessage } from '@/utils/zod-i18n-map';

const currentYear = new Date().getFullYear();

export const PayrollSchema = z
  .object({
    salaryType: z.enum(['MONTHLY', 'HOURLY', 'PER_PROJECT']).default('MONTHLY'),
    employeeId: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z
        .number({
          error: getZodErrorMessage('zod.payroll.employeeId.required'),
        })
        .int()
        .positive({
          error: getZodErrorMessage('zod.payroll.employeeId.positive'),
        })
    ),
    month: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z
        .number({ error: getZodErrorMessage('zod.payroll.month.required') })
        .int()
        .min(1, { error: getZodErrorMessage('zod.payroll.month.invalid') })
        .max(12, { error: getZodErrorMessage('zod.payroll.month.invalid') })
    ),
    year: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z
        .number({ error: getZodErrorMessage('zod.payroll.year.required') })
        .int()
        .min(2000, { error: getZodErrorMessage('zod.payroll.year.min') })
        .max(currentYear + 1, {
          error: getZodErrorMessage('zod.payroll.year.max', {
            count: currentYear + 1,
          }),
        })
    ),
    baseSalary: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z
        .number({
          error: getZodErrorMessage('zod.payroll.baseSalary.required'),
        })
        .positive({
          error: getZodErrorMessage('zod.payroll.baseSalary.positive'),
        })
    ),
    extraHours: z.preprocess(
      (val) => (val === '' || val == null ? undefined : Number(val)),
      z
        .number({
          error: getZodErrorMessage('zod.payroll.extraHours.invalid'),
        })
        .nonnegative({
          error: getZodErrorMessage('zod.payroll.extraHours.nonnegative'),
        })
        .optional()
    ),
    deductions: z.preprocess(
      (val) => (val === '' ? 0 : Number(val)), // Default to 0 if empty
      z
        .number({
          error: getZodErrorMessage('zod.payroll.deductions.invalid'),
        })
        .nonnegative({
          error: getZodErrorMessage('zod.payroll.deductions.nonnegative'),
        })
        .optional()
        .default(0)
    ),
    totalPayment: z.preprocess(
      (val) =>
        val === '' || val == null || Number.isNaN(val)
          ? undefined
          : Number(val),
      z
        .number({
          error: getZodErrorMessage('zod.payroll.totalPayment.required'),
        })
        .positive({
          error: getZodErrorMessage('zod.payroll.totalPayment.positive'),
        })
        .optional()
    ),
    bonuses: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z.number().nonnegative().optional()
    ),
    imss: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z.number().nonnegative().optional()
    ),
    isr: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z.number().nonnegative().optional()
    ),
    infonavit: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z.number().nonnegative().optional()
    ),
    otherDeductions: z.preprocess(
      (val) => (val === '' ? undefined : Number(val)),
      z.number().nonnegative().optional()
    ),
    paymentStatus: z.enum(['DRAFT', 'PAID', 'CANCELLED']).optional(),
  })
  .refine(
    (data) => {
      // extraHours es obligatorio cuando el empleado es HOURLY (RN-ST-003).
      // El tipo se deriva de dataEmployees en el diálogo; aquí solo validamos el campo.
      if (data.salaryType === 'HOURLY' && data.extraHours == null) {
        return false;
      }
      return true;
    },
    {
      message: getZodErrorMessage('zod.payroll.extraHours.requiredForHourly'),
      path: ['extraHours'],
    }
  )
  .refine(
    (data) => {
      const parts = [data.imss, data.isr, data.infonavit, data.otherDeductions];
      if (parts.every((v) => v == null)) return true;
      const sum = parts.reduce((acc, v) => acc + (v ?? 0), 0);
      return Math.abs(sum - (data.deductions ?? 0)) <= 0.005;
    },
    {
      message: getZodErrorMessage('zod.payroll.deductions.breakdownMismatch'),
      path: ['deductions'],
    }
  )
  .passthrough(); // Allows other fields not defined in the schema
