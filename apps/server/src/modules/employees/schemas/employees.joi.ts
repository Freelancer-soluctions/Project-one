import Joi from 'joi';

export const employeeFiltersSchema = Joi.object({
  name: Joi.string().max(100).allow(''),
  lastName: Joi.string().max(100).allow(''),
  dni: Joi.string().max(10).allow(''),
  email: Joi.string().email().allow(''),
  departmentId: Joi.number().integer().positive().max(2147483647),
  positionId: Joi.number().integer().positive().max(2147483647),
  // true = con cuenta vinculada, false = sin cuenta (employee-user-linkage).
  hasAccount: Joi.boolean(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  page: Joi.number().integer().min(1).max(1000).optional(),
});

export const employeeCreateSchema = Joi.object({
  name: Joi.string().max(100).required(),
  lastName: Joi.string().max(100).required(),
  dni: Joi.string().max(10).required(),
  email: Joi.string().email().required(),
  phone: Joi.string().max(15).allow(''),
  address: Joi.string().max(120).allow(''),
  startDate: Joi.date().required(),
  positionId: Joi.number().integer().positive().max(2147483647).required(),
  departmentId: Joi.number().integer().positive().max(2147483647).required(),
  salary: Joi.number().precision(2).positive().required(),
  salaryType: Joi.string().valid('MONTHLY', 'HOURLY', 'PER_PROJECT').optional(),
});

/** Body de POST /employees/:id/link (employee-user-linkage). */
export const employeeLinkUserSchema = Joi.object({
  userId: Joi.number().integer().positive().max(2147483647).required(),
});

/** Body de POST /employees/:id/create-account (employee-user-linkage). */
export const employeeCreateAccountSchema = Joi.object({
  password: Joi.string().min(8).max(100).required(),
  roleId: Joi.number().integer().positive().max(2147483647).required(),
});

export const employeeUpdateSchema = Joi.object({
  name: Joi.string().max(100).optional().min(1),
  lastName: Joi.string().max(100).optional().min(1),
  dni: Joi.string().max(10).optional().min(1),
  email: Joi.string().email().optional().min(1),
  phone: Joi.string().max(15).optional().min(1),
  address: Joi.string().max(120).optional().min(1),
  startDate: Joi.date().optional(),
  positionId: Joi.number().integer().positive().max(2147483647).optional(),
  departmentId: Joi.number().integer().positive().max(2147483647).optional(),
  salary: Joi.number().precision(2).positive().optional(),
  salaryType: Joi.string().valid('MONTHLY', 'HOURLY', 'PER_PROJECT').optional(),
});
