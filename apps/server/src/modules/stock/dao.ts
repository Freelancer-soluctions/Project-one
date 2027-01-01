import { prisma, Prisma } from '../../config/db.js';
import type {
  StockAlerts,
  StockCreateData,
  StockListFilters,
  StockRecord,
  StockUpdateData,
} from './types.js';

/**
 * Get all stock entries with optional filters.
 *
 * @param {number} productId - Product ID to filter by.
 * @param {number} warehouseId - Warehouse ID to filter by.
 * @param {string} lot - Lot number to filter by.
 * @param {string} unitMeasure - Unit measure to filter by.
 * @param {number} take - Number of records to retrieve.
 * @param {number} skip - Number of records to skip.
 * @returns {Promise<Object>} Object containing dataList and total count.
 */
export const getAllStock = async ({
  productId,
  warehouseId,
  lot,
  unitMeasure,
  stocksExpirated,
  stocksLow,
  take,
  skip,
}: StockListFilters) => {
  const stocks = await prisma.$queryRaw(
    Prisma.sql`
      SELECT s.*, 
        u.name AS "userStockCreatedName",
        uu.name AS "userStockUpdatedName",
        p.name AS "productName",
        p.price AS "productPrice",
        p.cost AS "productCost",
        w.name AS "warehouseName",

        CASE 
          WHEN s."expirationDate" IS NULL THEN NULL
          WHEN s."expirationDate" < CURRENT_DATE THEN 'EXPIRED'
          ELSE 'NOT EXPIRED'
        END AS "expirationStatus",
        (s."quantity" * COALESCE(s."unitCost", p."cost")) AS "totalCost"

      FROM "stock" s
      LEFT JOIN "users" u ON s."createdBy" = u.id
      LEFT JOIN "users" uu ON s."updatedBy" = uu.id
      LEFT JOIN "products" p ON s."productId" = p.id
      LEFT JOIN "warehouse" w ON s."warehouseId" = w.id

      WHERE 
        (
          ${productId ? Number(productId) : null}::int IS NULL 
          OR s."productId" = ${productId ? Number(productId) : null}::int
        )
        AND (
          ${warehouseId ? Number(warehouseId) : null}::int IS NULL 
          OR s."warehouseId" = ${warehouseId ? Number(warehouseId) : null}::int
        )
        AND (
          ${lot || ''} = '' 
          OR s."lot" ILIKE ${'%' + (lot || '') + '%'}
        )
        AND (
          ${unitMeasure || ''} = '' 
          OR s."unitMeasure" = NULLIF(${unitMeasure || ''}, '')::"unitMeasureStock"
        )
        AND (
          (
            ${Boolean(stocksExpirated)}::boolean = FALSE 
            OR s."expirationDate" IS NULL 
            OR s."expirationDate" < CURRENT_DATE
          )
          AND (
            ${Boolean(stocksLow)}::boolean = FALSE 
            OR s."quantity" < s."minimum"
          )
        )
        ORDER BY s."createdOn" DESC
        LIMIT ${take}
        OFFSET ${skip}
    `
  );

  return stocks;
};

/**
 * Get stock by product ID.
 *
 * @param {number} id - Product ID.
 * @returns {Promise<Object>} Stock entry for the specified product.
 */
export const getStockByProductId = async (id: number) => {
  // `productId` NO es único en el schema (un producto puede tener stock en varios
  // almacenes), así que `findUnique` no es válido: se usa `findFirst`.
  return prisma.stock.findFirst({
    where: { productId: id },
  });
};

/**
 * Get all stock alerts.
 *
 * @returns {Promise<Object>} Stock alerts including expired and low stock counts.
 */
export const getStockAlerts = async (): Promise<StockAlerts> => {
  const stockAlerts = await prisma.$queryRaw`
   SELECT 
      CAST(COUNT(CASE WHEN s."expirationDate" < CURRENT_DATE THEN 1 END) AS INTEGER) AS "expired",
      CAST(COUNT(CASE WHEN s."quantity" < s."minimum" THEN 1 END) AS INTEGER) AS "lowStock"  
    FROM "stock" s
  `;

  const { expired, lowStock } = (
    stockAlerts as Array<{ expired: number; lowStock: number }>
  )[0] as {
    expired: number;
    lowStock: number;
  };
  return { expired, lowStock };
};

/**
 * Create a new stock entry.
 *
 * @param {Object} data - Stock entry data.
 * @returns {Promise<Object>} Created stock entry.
 */
export const createStock = async (
  data: StockCreateData
): Promise<StockRecord> => {
  const stock = await prisma.stock.create({
    data: {
      quantity: data.quantity,
      minimum: data.minimum,
      ...(data.maximum !== undefined && { maximum: data.maximum }),
      ...(data.lot !== undefined && { lot: data.lot }),
      unitMeasure: data.unitMeasure,
      ...(data.expirationDate !== undefined && {
        expirationDate: data.expirationDate,
      }),
      ...(data.unitCost !== undefined && { unitCost: data.unitCost }),

      createdOn: data.createdOn,
      warehouse: {
        connect: {
          id: data.warehouseId,
        },
      },
      product: {
        connect: {
          id: data.productId,
        },
      },
      userStockCreated: {
        connect: {
          id: data.createdBy,
        },
      },
    },
  });
  return stock;
};

/**
 * Update a stock entry by conditions.
 *
 * @param {Object} data - Updated stock data.
 * @param {Object} where - Query conditions.
 * @returns {Promise<Object>} Updated stock entry.
 */
export const updateStock = async (
  data: StockUpdateData,
  where: Prisma.stockWhereUniqueInput
): Promise<StockRecord> => {
  const stock = await prisma.stock.update({
    where,
    data: {
      ...(data.quantity !== undefined && { quantity: data.quantity }),
      ...(data.minimum !== undefined && { minimum: data.minimum }),
      ...(data.maximum !== undefined && { maximum: data.maximum }),
      ...(data.lot !== undefined && { lot: data.lot }),
      ...(data.unitMeasure !== undefined && {
        unitMeasure: data.unitMeasure,
      }),
      ...(data.expirationDate !== undefined && {
        expirationDate: data.expirationDate,
      }),
      ...(data.unitCost !== undefined && { unitCost: data.unitCost }),
      updatedOn: data.updatedOn,
      ...(data.warehouseId !== undefined && {
        warehouse: {
          connect: {
            id: data.warehouseId,
          },
        },
      }),
      ...(data.productId !== undefined && {
        product: {
          connect: {
            id: data.productId,
          },
        },
      }),
      userStockUpdated: {
        connect: {
          id: data.updatedBy,
        },
      },
    },
  });

  return stock;
};

/**
 * Delete a stock entry by conditions.
 *
 * @param {Object} where - Query conditions.
 * @returns {Promise<Object>} Deleted stock entry.
 */
export const deleteStock = async (
  where: Prisma.stockWhereUniqueInput
): Promise<StockRecord> => {
  const stock = await prisma.stock.delete({
    where,
  });

  return stock;
};

/**
 * Registra una salida de stock condicional y atómica: sólo descuenta si hay
 * existencias suficientes (`quantity >= amount`). Si el UPDATE afecta 0 filas
 * no hay stock suficiente y se rechaza (previene oversell bajo concurrencia).
 */
export const registerExit = async (
  stockId: number,
  quantity: number
): Promise<void> => {
  await prisma.$transaction(async (tx) => {
    const result = await tx.stock.updateMany({
      where: { id: stockId, quantity: { gte: quantity } },
      data: { quantity: { decrement: quantity } },
    });
    if (result.count === 0) {
      throw new Error('Insufficient stock');
    }
  });
};
