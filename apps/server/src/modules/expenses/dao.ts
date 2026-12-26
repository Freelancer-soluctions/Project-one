import { prisma, Prisma } from '../../config/db.js';
import { escapeLike } from '../../utils/sql/escapeLike.js';
import type {
  CreateExpenseData,
  Expense,
  ExpenseDaoFilters,
  ExpenseListRow,
  ExpenseServiceResult,
  UpdateExpenseData,
} from './types.js';

/**
 * Get all expenses with optional filters.
 *
 * The list joins the supplier (`productProviders`) and aliases its name as
 * `providerName`. The list and the count share one WHERE definition so the
 * total can never drift from the rows returned.
 *
 * @param {Object} filters - Filter parameters.
 * @param {string} [filters.description] - Filter by expense description (case-insensitive, literal).
 * @param {string} [filters.category] - Filter by expense category.
 * @param {number} take - Number of records to retrieve.
 * @param {number} skip - Number of records to skip.
 * @returns {Promise<Object>} Object containing dataList and total count.
 */
export const getAllExpenses = async (
  filters: ExpenseDaoFilters = {},
  take: number,
  skip: number
): Promise<ExpenseServiceResult> => {
  const whereClauses: Prisma.Sql[] = [];

  if (filters.description) {
    whereClauses.push(
      Prisma.sql`e."description" ILIKE ${`%${escapeLike(filters.description)}%`}`
    );
  }
  if (filters.category) {
    // `category` es un enum (expenseCategory): ILIKE no aplica, igualdad en texto plano.
    whereClauses.push(
      Prisma.sql`e."category"::text = ${filters.category}::text`
    );
  }
  if (filters.paymentMethod) {
    if (filters.paymentMethod === null) {
      whereClauses.push(Prisma.sql`e."paymentMethod" IS NULL`);
    } else {
      whereClauses.push(
        Prisma.sql`e."paymentMethod"::text = ${filters.paymentMethod}::text`
      );
    }
  }
  if (filters.providerId) {
    if (filters.providerId === null) {
      whereClauses.push(Prisma.sql`e."providerId" IS NULL`);
    } else {
      whereClauses.push(
        Prisma.sql`e."providerId" = ${Number(filters.providerId)}`
      );
    }
  }

  const whereSql = whereClauses.length
    ? Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`
    : Prisma.empty;

  const expenses = await prisma.$queryRaw<ExpenseListRow[]>`
    SELECT
      e.*,
      u.name AS "userExpenseCreatedName",
      uu.name AS "userExpenseUpdatedName",
      p.name AS "providerName"
    FROM "expenses" e
    LEFT JOIN "users" u ON e."createdBy" = u.id
    LEFT JOIN "users" uu ON e."updatedBy" = uu.id
    LEFT JOIN "productProviders" p ON e."providerId" = p.id
    ${whereSql}
    ORDER BY e."createdOn" DESC
    LIMIT ${take}
    OFFSET ${skip}
  `;

  const countRows = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT COUNT(*)::int AS "total"
    FROM "expenses" e
    ${whereSql}
  `;
  const total = countRows[0]?.total ?? 0;

  return { dataList: expenses, total };
};

/**
 * Check whether a supplier (productProviders row) exists.
 *
 * @param {number} id - Supplier ID.
 * @returns {Promise<boolean>} True when the supplier exists.
 */
export const providerExists = async (id: number): Promise<boolean> => {
  const count = await prisma.productProviders.count({ where: { id } });
  return count > 0;
};

/**
 * Create a new expense.
 *
 * @param {Object} data - Expense data (total is stored as Decimal(18,2), half-up).
 * @param {number} data.createdBy - User ID who created the expense.
 * @returns {Promise<Object>} Created expense.
 */
export const createExpense = async (
  data: CreateExpenseData
): Promise<Expense> => {
  return prisma.expenses.create({
    data: {
      description: data.description,
      total: data.total,
      category: data.category,
      ...(data.paymentMethod != null && { paymentMethod: data.paymentMethod }),
      ...(data.receiptUrl != null &&
        data.receiptUrl !== '' && { receiptUrl: data.receiptUrl }),
      ...(data.receiptUrl === '' && { receiptUrl: null }),
      ...(data.providerId != null && {
        expenseProvider: { connect: { id: data.providerId } },
      }),
      createdOn: data.createdOn,
      userExpenseCreated: {
        connect: {
          id: data.createdBy,
        },
      },
    },
  });
};

/**
 * Delete an expense by ID.
 *
 * @param {number} id - Expense ID.
 * @returns {Promise<Object>} Deleted expense.
 */
export const deleteExpenseById = async (id: number): Promise<Expense> => {
  return prisma.expenses.delete({
    where: { id },
  });
};

/**
 * Patch an expense by ID (only update provided fields).
 *
 * A `null` providerId unlinks the supplier; `null` paymentMethod/receiptUrl clears them.
 *
 * @param {number} id - Expense ID.
 * @param {Object} data - Partial expense data to update.
 * @returns {Promise<Object>} Updated expense.
 */
export const patchExpenseById = async (
  id: number,
  data: UpdateExpenseData
): Promise<Expense> => {
  const updateData: Prisma.expensesUpdateInput = {};

  if (data.description !== undefined) {
    updateData.description = data.description;
  }

  if (data.total !== undefined) {
    updateData.total = data.total;
  }

  if (data.category !== undefined) {
    updateData.category = data.category;
  }

  if (data.paymentMethod !== undefined) {
    updateData.paymentMethod = data.paymentMethod;
  }

  if (data.receiptUrl !== undefined) {
    updateData.receiptUrl = data.receiptUrl === '' ? null : data.receiptUrl;
  }

  if (data.providerId !== undefined) {
    updateData.expenseProvider =
      data.providerId === null
        ? { disconnect: true }
        : { connect: { id: data.providerId } };
  }

  // Always update the timestamp and user if provided
  if (data.updatedOn !== undefined) {
    updateData.updatedOn = data.updatedOn;
  }

  if (data.updatedBy !== undefined) {
    updateData.userExpenseUpdated = {
      connect: {
        id: data.updatedBy,
      },
    };
  }

  return prisma.expenses.update({
    where: { id },
    data: updateData,
  });
};
