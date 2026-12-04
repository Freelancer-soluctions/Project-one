import * as productsDao from './dao.js';
import { prisma } from '../../config/db.js';
import ClientError from '../../utils/responses&Errors/errors.js';
import { getSafePagination } from '../../utils/pagination/pagination.js';
import type {
  ProductAttributeRecord,
  ProductAttributeInput,
  ProductCategoryRecord,
  ProductCreateData,
  ProductInput,
  ProductsPage,
  ProductsQuery,
  ProductProviderRecord,
  ProductStatusRecord,
  ProductUpdateData,
} from './types.js';

/**
 * Get all products from the database with optional filters.
 *
 * @param {Object} params - The parameters for filtering products.
 * @param {string} params.name - The name filter.
 * @param {string} params.productProviderCode - The product provider code filter.
 * @param {string} params.productCategoryCode - The product category code filter.
 * @param {string} params.statusCode - The status code filter.
 * @param {number} params.limit - Filter by limit.
 * @param {number} params.page - Filter by page.
 * @returns {Promise<Object>} A paginated list of products matching the filters.
 * @throws {Error} When pagination parameters are missing or invalid.
 */
export const getAllProducts = async ({
  name,
  productProviderCode,
  productCategoryCode,
  statusCode,
  limit,
  page,
}: ProductsQuery): Promise<ProductsPage> => {
  const { take, skip } = getSafePagination({ page, limit });

  if (!take || take <= 0) {
    throw new Error('Pagination is required');
  }
  return await productsDao.getAllProducts(
    name,
    productProviderCode,
    productCategoryCode,
    statusCode,
    take,
    skip
  );
};

/**
 * Get all products for UI filters.
 *
 * @returns {Promise<Array>} A list of all products.
 */
export const getAllProductsFilters = async () => {
  return await productsDao.getAllProductsFilters();
};

/**
 * Create a new product in the database.
 *
 * @param {number} userId - The ID of the user creating the product.
 * @param {Object} data - The data for the new product.
 * @param {string} data.sku - The unique SKU of the product (max 16 characters).
 * @param {string} data.name - The name of the product (max 80 characters).
 * @param {number} data.productCategoryId - The ID of the product category.
 * @param {number} data.productProviderId - The ID of the product provider.
 * @param {number} data.price - The price of the product (decimal with 2 decimal places).
 * @param {number} data.cost - The cost of the product (decimal with 2 decimal places).
 * @param {number} data.stock - The initial stock quantity (integer, min 0).
 * @param {string} data.description - The product description (max 2000 characters).
 * @param {number} data.productStatusId - The ID of the product status.
 * @param {string} [data.barCode] - The optional barcode of the product (max 25 characters).
 * @returns {Promise<Object>} The created product.
 */

const createProductOffers = async (
  productId: number,
  userId: number,
  offers: Array<Record<string, unknown>>,
  data: ProductInput,
  primaryOffer: unknown
) => {
  const legacyProviderId =
    !offers.length && data.productProviderId != null
      ? Number(data.productProviderId)
      : null;
  const offersToCreate = offers.length
    ? offers
    : legacyProviderId != null
      ? [
          {
            providerId: legacyProviderId,
            price: data.price,
            cost: data.cost,
            minOrderQuantity: data.minOrderQuantity,
            leadTimeDays: data.leadTimeDays,
            isPrimary: true,
            active: true,
          },
        ]
      : [];

  if (!offersToCreate.length) return;

  await prisma.$transaction(async (tx) => {
    let primaryId: number | null = null;
    for (const o of offersToCreate) {
      const createdOffer = await tx.productProviderOffer.create({
        data: {
          productId,
          providerId: Number(o['providerId']),
          price: Number(o['price']),
          cost: Number(o['cost']),
          minOrderQuantity:
            o['minOrderQuantity'] === undefined ||
            o['minOrderQuantity'] === null ||
            o['minOrderQuantity'] === ''
              ? null
              : Number(o['minOrderQuantity']),
          leadTimeDays:
            o['leadTimeDays'] === undefined ||
            o['leadTimeDays'] === null ||
            o['leadTimeDays'] === ''
              ? null
              : Number(o['leadTimeDays']),
          isPrimary: Boolean(o['isPrimary'] ?? o === primaryOffer),
          active: (o['active'] as boolean | undefined) ?? true,
          createdOn: new Date(),
          createdBy: Number(userId),
        },
      });
      if (createdOffer.isPrimary) primaryId = createdOffer.id;
    }
    if (primaryId != null) {
      const primary =
        offersToCreate.find(
          (o) => (o as Record<string, unknown>)['isPrimary']
        ) ?? offersToCreate[0];
      await tx.products.update({
        where: { id: productId },
        data: {
          primaryOfferId: primaryId,
          productProviderId: Number(
            (primary as Record<string, unknown>)['providerId']
          ),
          price: Number((primary as Record<string, unknown>)['price']),
          cost: Number((primary as Record<string, unknown>)['cost']),
        },
      });
    }
  });
};

const toNumberOrNull = (v: unknown): number | null => {
  if (v === undefined || v === null || v === '') return null;
  return Number(v);
};

const buildProductCreateData = (
  data: ProductInput,
  offers: Array<Record<string, unknown>>,
  primaryOffer: Record<string, unknown> | null
): ProductCreateData => ({
  sku: String(data.sku),
  name: String(data.name),
  productCategoryId: Number(data.productCategoryId),
  productProviderId: offers.length
    ? Number((primaryOffer as Record<string, unknown> | null)?.['providerId'])
    : data.productProviderId != null
      ? Number(data.productProviderId)
      : null,
  price: offers.length
    ? Number(
        (primaryOffer as Record<string, unknown> | null)?.['price'] ??
          data.price
      )
    : Number(data.price),
  cost: offers.length
    ? Number(
        (primaryOffer as Record<string, unknown> | null)?.['cost'] ?? data.cost
      )
    : Number(data.cost),
  stock: Number(data.stock),
  description: data.description ? String(data.description) : null,
  productStatusId: Number(data.productStatusId),
  barCode: data.barCode ? String(data.barCode) : null,
  minOrderQuantity: toNumberOrNull(data.minOrderQuantity),
  leadTimeDays: toNumberOrNull(data.leadTimeDays),
  taxRate:
    data.taxRate === undefined || data.taxRate === null || data.taxRate === ''
      ? 0
      : Number(data.taxRate),
  createdOn: new Date(),
  createdBy: 0,
});

export const createOne = async (userId: number, data: ProductInput) => {
  const offers = Array.isArray(data.offers) ? data.offers : [];
  const primaryOffer =
    offers.find((o) => o.isPrimary) ?? (offers.length ? offers[0] : null);

  const newProduct = buildProductCreateData(
    data,
    offers,
    (primaryOffer ?? null) as Record<string, unknown> | null
  );
  newProduct.createdBy = Number(userId);

  const created = await productsDao.createRow(newProduct);
  await createProductOffers(
    created.id,
    userId,
    offers,
    data,
    (primaryOffer ?? null) as Record<string, unknown> | null
  );
  return created;
};

/**
 * Update an existing product in the database by its ID.
 *
 * @param {number} userId - The ID of the user updating the product.
 * @param {number} id - The ID of the product to update.
 * @param {Object} data - The updated data for the product.
 * @param {string} data.statusCode - The updated status code of the product.
 * @returns {Promise<Object>} The updated product.
 */

export const updateById = async (
  userId: number,
  id: number | string,
  data: ProductUpdateData
) => {
  const rowId = Number(id);
  const product = {
    ...data,
    updatedOn: new Date(),
    updatedBy: Number(userId),
  };

  return productsDao.updateRow(product, { id: rowId });
};

/**
 * Delete a product from the database by its ID.
 *
 * @param {number} id - The ID of the product to delete.
 * @returns {Promise<Object>} The result of the deletion.
 */
export const deleteById = async (id: number | string) => {
  const rowId = Number(id);
  return productsDao.deleteRow({ id: rowId });
};

/**
 * Partially update an existing product in the database by its ID.
 *
 * @param {number} userId - The ID of the user updating the product.
 * @param {number} id - The ID of the product to update.
 * @param {Object} data - The partial data for the product.
 * @returns {Promise<Object>} The updated product.
 */
export const patchById = async (
  userId: number,
  id: number | string,
  data: ProductUpdateData
) => {
  const rowId = Number(id);
  const product = {
    ...data,
    updatedOn: new Date(),
    updatedBy: Number(userId),
  };

  return productsDao.updateRow(product, { id: rowId });
};

/**
 * Get all available product statuses from the database.
 *
 * @returns {Promise<Array>} A list of all product statuses.
 */

export const getAllProductStatus = async (): Promise<ProductStatusRecord[]> => {
  const data = await productsDao.getAllProductStatus();
  return data;
};

/**
 * Get all available product categories from the database.
 *
 * @returns {Promise<Array>} A list of all product categories.
 */

export const getAllProductCategories = async (): Promise<
  ProductCategoryRecord[]
> => {
  const data = await productsDao.getAllProductCategories();
  return data;
};

/**
 * Get all available product providers from the database.
 *
 * @returns {Promise<Array>} A list of all product providers.
 */

export const getAllProductProviders = async (): Promise<
  ProductProviderRecord[]
> => {
  const data = await productsDao.getAllProductProviders();
  return data;
};

/**
 * Get all attributes for a product by its ID.
 *
 * @param {number} id - The ID of the product.
 * @returns {Promise<Array>} A list of attributes for the specified product.
 */

export const getAllProductAttributesByProductId = async (
  id: number | string
): Promise<ProductAttributeRecord[]> => {
  const rowId = Number(id);
  const data = await productsDao.getAllProductAttributesByProductId({
    productId: rowId,
  });
  return data;
};

/**
 * Create new product attributes in the database.
 *
 * @param {Object} data - The data for the product attributes.
 * @returns {Promise<Object>} The created product attributes.
 */

export const saveProductAttributes = async (data: ProductAttributeInput[]) => {
  return productsDao.saveProductAttributes(data);
};

/**
 * Delete a product attribute from the database by its ID.
 *
 * @param {number} id - The ID of the product attribute to delete.
 * @returns {Promise<Object>} The result of the deletion.
 */
export const deleteProductsAttributeById = async (id: number | string) => {
  const rowId = Number(id);
  return productsDao.deleteProductsAttributeById({ id: rowId });
};

export const getProductOffers = async (productId: number) =>
  productsDao.getProductOffers(productId);

export const createProductOffer = async (
  productId: number,
  data: Record<string, unknown>,
  userId: number
) => {
  try {
    const offer = await productsDao.createProductOffer({
      productId,
      providerId: Number(data['providerId']),
      price: Number(data['price']),
      cost: Number(data['cost']),
      minOrderQuantity: data['minOrderQuantity'] as number | null,
      leadTimeDays: data['leadTimeDays'] as number | null,
      isPrimary: (data['isPrimary'] as boolean | undefined) ?? false,
      active: (data['active'] as boolean | undefined) ?? true,
      createdBy: userId,
    });
    if (offer.isPrimary) {
      await prisma.products.update({
        where: { id: productId },
        data: {
          primaryOfferId: offer.id,
          productProviderId: offer.providerId,
          price: offer.price,
          cost: offer.cost,
        },
      });
    }
    return offer;
  } catch (error: unknown) {
    const err = error as { code?: string; message?: string };
    if (
      err?.code === 'P2002' ||
      String(err?.message || '').includes('Unique constraint')
    )
      throw new ClientError('Offer already exists for this provider', 409);
    throw error;
  }
};

export const deleteProductOffer = async (id: number, productId: number) => {
  const result = await productsDao.deleteProductOffer(id, productId);
  if (!result || result.count === 0) {
    throw new ClientError('Offer not found', 404);
  }
};

export const setPrimaryProductOffer = async (
  productId: number,
  offerId: number,
  userId: number
) => {
  return productsDao.setPrimaryProductOffer(productId, offerId, userId);
};
