import { z } from 'zod';

import { getZodErrorMessage } from '@/utils/zod-i18n-map';

export const ProductsSchema = z
  .object({
    sku: z
      .string()
      .max(16)
      .min(1, {
        error: getZodErrorMessage('zod.products.sku.empty'),
        path: ['sku'],
      }),
    name: z
      .string()
      .max(80, {
        error: getZodErrorMessage('zod.products.name.maxLength'),
        path: ['name'],
      })
      .min(1, {
        error: getZodErrorMessage('zod.products.name.empty'),
        path: ['name'],
      }),
    category: z.custom((val) => val && val.id, {
      error: getZodErrorMessage('zod.products.category.required'),
    }),
    status: z.custom((val) => val && val.id, {
      error: getZodErrorMessage('zod.products.status.required'),
    }),
    provider: z.custom((val) => val && val.id, {
      error: getZodErrorMessage('zod.products.provider.required'),
    }),
    price: z
      .string()
      .min(1, {
        error: getZodErrorMessage('zod.products.price.empty'),
        path: ['price'],
      })
      .transform((val) => Number(val))
      .pipe(
        z
          .number()
          .positive({
            error: getZodErrorMessage('zod.products.price.positive'),
          })
          .multipleOf(0.01, {
            error: getZodErrorMessage('zod.products.price.multipleOf'),
          })
      ),
    cost: z
      .string()
      .min(1, {
        error: getZodErrorMessage('zod.products.cost.empty'),
        path: ['cost'],
      })
      .transform((val) => Number(val))
      .pipe(
        z
          .number()
          .positive({ error: getZodErrorMessage('zod.products.cost.positive') })
          .multipleOf(0.01, {
            error: getZodErrorMessage('zod.products.cost.multipleOf'),
          })
      ),
    minOrderQuantity: z
      .string()
      .optional()
      .transform((val) =>
        val === '' || val === undefined ? undefined : Number(val)
      )
      .pipe(
        z
          .number()
          .int({
            error: getZodErrorMessage(
              'zod.products.min_order_quantity.integer'
            ),
          })
          .min(0, {
            error: getZodErrorMessage('zod.products.min_order_quantity.min'),
          })
          .optional()
      ),
    leadTimeDays: z
      .string()
      .optional()
      .transform((val) =>
        val === '' || val === undefined ? undefined : Number(val)
      )
      .pipe(
        z
          .number()
          .int({
            error: getZodErrorMessage('zod.products.lead_time_days.integer'),
          })
          .min(0, {
            error: getZodErrorMessage('zod.products.lead_time_days.min'),
          })
          .optional()
      ),
    taxRate: z
      .string()
      .optional()
      .transform((val) =>
        val === '' || val === undefined ? undefined : Number(val)
      )
      .pipe(
        z
          .number()
          .min(0, { error: getZodErrorMessage('zod.products.tax_rate.min') })
          .max(100, { error: getZodErrorMessage('zod.products.tax_rate.max') })
          .multipleOf(0.01, {
            error: getZodErrorMessage('zod.products.tax_rate.multipleOf'),
          })
          .optional()
      ),
    offers: z
      .array(
        z.object({
          providerId: z.number().int().positive(),
          price: z.number().positive(),
          cost: z.number().positive(),
          minOrderQuantity: z.number().int().min(0).optional().nullable(),
          leadTimeDays: z.number().int().min(0).optional().nullable(),
          isPrimary: z.boolean().optional(),
          active: z.boolean().optional(),
        })
      )
      .optional(),
  })
  .passthrough();

const attributeSchema = z
  .object({
    createdOn: z.date().or(z.string().transform((val) => new Date(val))), // Fecha válida
    name: z
      .string()
      .min(1, {
        error: getZodErrorMessage('zod.products.attributes.name.empty'),
        path: ['name'],
      })
      .max(50, {
        error: getZodErrorMessage('zod.products.attributes.name.maxLength'),
        path: ['name'],
      }),
    description: z
      .string()
      .min(1, {
        error: getZodErrorMessage('zod.products.attributes.description.empty'),
        path: ['description'],
      })
      .max(100, {
        error: getZodErrorMessage(
          'zod.products.attributes.description.maxLength'
        ),
        path: ['description'],
      }), // Puede estar vacío
    save: z.boolean().optional(), // `save` es opcional
  })
  .passthrough();

export const attributesSchema = z.object({
  attributes: z.array(attributeSchema).min(1, {
    error: getZodErrorMessage('zod.products.attributes.minItems'),
    path: ['attributes'],
  }),
});
