export const ProductOfferCreate = Joi.object({
  providerId: Joi.number().integer().min(1).max(2147483647).required(),
  price: Joi.number().precision(2).positive().required(),
  cost: Joi.number().precision(2).positive().required(),
  minOrderQuantity: Joi.number().integer().min(0).allow(null),
  leadTimeDays: Joi.number().integer().min(0).allow(null),
  isPrimary: Joi.boolean(),
  active: Joi.boolean(),
}).unknown(false);

export const ProductOfferUpdate = Joi.object({
  providerId: Joi.number().integer().min(1).max(2147483647).optional(),
  price: Joi.number().precision(2).positive(),
  cost: Joi.number().precision(2).positive(),
  minOrderQuantity: Joi.number().integer().min(0).allow(null),
  leadTimeDays: Joi.number().integer().min(0).allow(null),
  isPrimary: Joi.boolean(),
  active: Joi.boolean(),
})
  .min(1)
  .unknown(false);

import Joi from 'joi';

export const ProductsCreate = Joi.object({
  sku: Joi.string().max(16).required(),
  name: Joi.string().max(80).required(),
  productCategoryId: Joi.number().integer().min(1).max(2147483647).required(),
  productProviderId: Joi.number().integer().min(1).max(2147483647).optional(),
  price: Joi.number().precision(2).positive().required(),
  cost: Joi.number().precision(2).positive().required(),
  description: Joi.string().max(2000).allow(null, ''),
  productStatusId: Joi.number().integer().min(1).max(2147483647).required(),
  barCode: Joi.string().max(25).allow(null, ''),
  // Multi-provider offers (product-multi-provider-offers).
  offers: Joi.array().items(ProductOfferCreate),
  // Reorder hints (product-reorder-and-tax-fields): supplier MOQ and lead time.
  minOrderQuantity: Joi.number().integer().min(0).allow(null),
  leadTimeDays: Joi.number().integer().min(0).allow(null),
  // Tax rate in percent, 2 decimals max. Not applied to totals (no invoicing).
  taxRate: Joi.number().precision(2).min(0).max(100).allow(null),
}).or('productProviderId', 'offers');

export const ProductsFilters = Joi.object({
  name: Joi.string().min(1).max(80).allow(''),
  statusCode: Joi.string().min(3).max(3).allow(''),
  productProviderCode: Joi.string().min(3).max(3).allow(''),
  productCategoryCode: Joi.string().min(3).max(3).allow(''),
  limit: Joi.number().integer().min(1).max(100).optional(),
  page: Joi.number().integer().min(1).max(1000).optional(),
});

export const ProductsUpdate = Joi.object({
  sku: Joi.string().max(16).optional().min(1),
  name: Joi.string().max(80).optional().min(1),
  productCategoryId: Joi.number().integer().min(1).max(2147483647).optional(),
  productProviderId: Joi.number().integer().min(1).max(2147483647).optional(),
  price: Joi.number().precision(2).positive().optional(),
  cost: Joi.number().precision(2).positive().optional(),
  description: Joi.string().max(2000).optional().allow(null, ''),
  productStatusId: Joi.number().integer().min(1).max(2147483647).optional(),
  barCode: Joi.string().max(25).optional().allow(null, ''),
  minOrderQuantity: Joi.number().integer().min(0).optional().allow(null),
  leadTimeDays: Joi.number().integer().min(0).optional().allow(null),
  taxRate: Joi.number().precision(2).min(0).max(100).optional().allow(null),
  offers: Joi.array().items(ProductOfferUpdate),
});

export const ProductAttributes = Joi.array().items(
  Joi.object({
    id: Joi.number().integer().min(1).max(2147483647).optional(),
    name: Joi.string().max(50).required(),
    description: Joi.string().max(50).required(),
    createdOn: Joi.date().required(),
    productId: Joi.number().integer().min(1).max(2147483647).required(),
  })
);
