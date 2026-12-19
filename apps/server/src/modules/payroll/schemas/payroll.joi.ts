import Joi from 'joi';
import { breakdownMismatch } from '../breakdown.js';

export const payrollFiltersSchema = Joi.object({
  employeeId: Joi.number().integer().allow(''),
  month: Joi.number().integer().min(1).max(12).allow(''),
  year: Joi.number().integer().min(1900).max(2100).allow(''),
  paymentStatus: Joi.string().valid('DRAFT', 'PAID', 'CANCELLED').allow(''),
  limit: Joi.number().integer().min(1).max(100).optional(),
  page: Joi.number().integer().min(1).max(1000).optional(),
});

const monetary = () => Joi.number().precision(2).min(0);

// Desglose de deducciones y bonos (RN-PP-003/004). Cifrados en reposo.
const extraMonetaryFields = {
  bonuses: monetary().optional(),
  imss: monetary().optional(),
  isr: monetary().optional(),
  infonavit: monetary().optional(),
  otherDeductions: monetary().optional(),
};

export const payrollCreateSchema = Joi.object({
  employeeId: Joi.number().integer().min(1).max(2147483647).required(),
  month: Joi.number().integer().min(1).max(12).required(),
  year: Joi.number().integer().min(1900).max(2100).required(),
  baseSalary: Joi.number().precision(2).positive().required(),
  // extraHours es obligatorio solo para HOURLY: lo valida el service según el tipo del empleado.
  extraHours: Joi.number().precision(2).min(0).optional(),
  deductions: Joi.number().precision(2).min(0).required(),
  // totalPayment se acepta por compatibilidad pero se ignora: lo calcula el servidor (RN-ST-006).
  totalPayment: Joi.number().precision(2).optional(),
  ...extraMonetaryFields,
})
  // RN-PP-007: si hay desglose, deductions debe ser su suma.
  .custom((value, helpers) => {
    const sum = breakdownMismatch(value);
    if (sum !== null) {
      return helpers.message({
        custom: `deductions must equal the sum of the breakdown (imss + isr + infonavit + otherDeductions = ${Math.round(sum * 100) / 100})`,
      });
    }
    return value;
  });

export const payrollUpdateSchema = Joi.object({
  employeeId: Joi.number().integer().min(1),
  month: Joi.number().integer().min(1).max(12),
  year: Joi.number().integer().min(1900).max(2100),
  baseSalary: Joi.number().precision(2).min(1),
  extraHours: Joi.number().precision(2).min(0),
  deductions: Joi.number().precision(2).min(0),
  // Ignorado: el total se recalcula en el servidor (RN-ST-006).
  totalPayment: Joi.number().precision(2).optional(),
  ...extraMonetaryFields,
}).min(1);

/** Cambio de estado de pago (`PATCH /payroll/:id/status`). RN-PP-001/002. */
export const payrollStatusSchema = Joi.object({
  paymentStatus: Joi.string().valid('DRAFT', 'PAID', 'CANCELLED').required(),
});
