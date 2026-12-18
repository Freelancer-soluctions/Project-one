import Joi from 'joi';

// {{ Expense Schemas START }}
const expenseCategoryEnumValues = [
  'RENTAL',
  'UTILITIES',
  'SALARIES',
  'SUPPLIES',
  'TRANSPORT',
  'MAINTENANCE',
  'MARKETING',
  'SOFTWARE',
  'PROFESSIONAL_SERVICES',
  'TAXES',
  'BANK_FEES',
  'TRAVEL',
  'TRAINING',
  'OTHER',
];

// Reuses the Prisma `paymentMethod` enum (schema.prisma).
const paymentMethodEnumValues = ['CASH', 'CARD', 'TRANSFER', 'OTHER'];

// Receipt is a URL to the payment evidence; file upload is out of scope (v1).
const receiptUrlSchema = Joi.string()
  .uri({ scheme: ['http', 'https'] })
  .max(2048);

export const expenseFiltersSchema = Joi.object({
  description: Joi.string().max(255).allow('').optional(),
  category: Joi.string().max(100).allow('').optional(),
  paymentMethod: Joi.string()
    .valid(...paymentMethodEnumValues)
    .allow('')
    .optional(),
  providerId: Joi.number()
    .integer()
    .positive()
    .max(2147483647)
    .allow('')
    .optional(),
  // Optional date filters
  fromDate: Joi.date().iso().optional(),
  toDate: Joi.date().iso().min(Joi.ref('fromDate')).optional(),
  // Optional total range filters
  minTotal: Joi.number().min(0).optional(),
  maxTotal: Joi.number()
    .when('minTotal', {
      is: Joi.exist(),
      then: Joi.number().min(Joi.ref('minTotal')),
      otherwise: Joi.number().min(0),
    })
    .optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  page: Joi.number().integer().min(1).max(1000).optional(),
});

export const expenseCreateSchema = Joi.object({
  description: Joi.string().max(255).required(),
  total: Joi.number().precision(2).positive().required(), // .positive() ensures it's > 0
  category: Joi.string()
    .valid(...expenseCategoryEnumValues)
    .required(),
  paymentMethod: Joi.string()
    .valid(...paymentMethodEnumValues)
    .allow(null)
    .optional(),
  providerId: Joi.number()
    .integer()
    .positive()
    .max(2147483647)
    .allow(null)
    .optional(),
  receiptUrl: receiptUrlSchema.allow('', null).optional(),
});

export const expenseUpdateSchema = Joi.object({
  description: Joi.string().max(255).allow(null, ''),
  total: Joi.number().precision(2).positive(),
  category: Joi.string()
    .valid(...expenseCategoryEnumValues)
    .allow(null, ''),
  paymentMethod: Joi.string()
    .valid(...paymentMethodEnumValues)
    .allow(null),
  providerId: Joi.number().integer().positive().max(2147483647).allow(null),
  receiptUrl: receiptUrlSchema.allow('', null),
}).min(1);
// {{ Expense Schemas END }}
