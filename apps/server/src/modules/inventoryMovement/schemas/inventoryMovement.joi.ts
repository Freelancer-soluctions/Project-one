import Joi from 'joi';

// Inventory Movement Schemas
export const inventoryMovementFiltersSchema = Joi.object({
  productId: Joi.number().integer().positive().max(100000).optional(),
  warehouseId: Joi.number().integer().positive().max(100000).optional(),
  type: Joi.string()
    .valid('ENTRY', 'EXIT', 'TRANSFERENCE', 'ADJUSTMENT')
    .optional(),
  startDate: Joi.date().iso().optional(),
  endDate: Joi.date().iso().min(Joi.ref('startDate')).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  page: Joi.number().integer().min(1).max(1000).optional(),
});

export const inventoryMovementCreateSchema = Joi.object({
  productId: Joi.number().integer().positive().max(100000).required(),
  warehouseId: Joi.number().integer().positive().max(100000).required(),
  quantity: Joi.number().integer().positive().max(100000).required(),
  type: Joi.string()
    .valid('ENTRY', 'EXIT', 'TRANSFERENCE', 'ADJUSTMENT')
    .required(),
  reason: Joi.string().max(200).optional(),
  purchaseId: Joi.number().integer().positive().max(100000).optional(),
  saleId: Joi.number().integer().positive().max(100000).optional(),
});

export const inventoryMovementUpdateSchema = Joi.object({
  productId: Joi.number().integer().positive().max(100000).optional(),
  warehouseId: Joi.number().integer().positive().max(100000).optional(),
  quantity: Joi.number().integer().positive().max(100000).optional(),
  type: Joi.string()
    .valid('ENTRY', 'EXIT', 'TRANSFERENCE', 'ADJUSTMENT')
    .optional(),
  reason: Joi.string().max(200).optional(),
  purchaseId: Joi.number().integer().positive().max(100000).optional(),
  saleId: Joi.number().integer().positive().max(100000).optional(),
});
