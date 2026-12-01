import * as productsDao from './dao.js';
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
export const createOne = async (userId: number, data: ProductInput) => {
  const newProduct: ProductCreateData = {
    sku: String(data.sku),
    name: String(data.name),
    productCategoryId: Number(data.productCategoryId),
    productProviderId: Number(data.productProviderId),
    price: Number(data.price),
    cost: Number(data.cost),
    stock: Number(data.stock),
    description: data.description ? String(data.description) : null,
    productStatusId: Number(data.productStatusId),
    barCode: data.barCode ? String(data.barCode) : null, // Opcional
    minOrderQuantity:
      data.minOrderQuantity === undefined ||
      data.minOrderQuantity === null ||
      data.minOrderQuantity === ''
        ? null
        : Number(data.minOrderQuantity),
    leadTimeDays:
      data.leadTimeDays === undefined ||
      data.leadTimeDays === null ||
      data.leadTimeDays === ''
        ? null
        : Number(data.leadTimeDays),
    taxRate:
      data.taxRate === undefined || data.taxRate === null || data.taxRate === ''
        ? 0
        : Number(data.taxRate),
    createdOn: new Date(),
    createdBy: Number(userId),
  };

  return productsDao.createRow(newProduct);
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
