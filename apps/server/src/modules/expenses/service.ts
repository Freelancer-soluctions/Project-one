import {
  getAllExpenses as getAllExpensesDao,
  createExpense as createExpenseDao,
  deleteExpenseById as deleteExpenseByIdDao,
  patchExpenseById as patchExpenseByIdDao,
  providerExists as providerExistsDao,
} from './dao.js';
import type {
  CreateExpenseInput,
  Expense,
  ExpenseFilters,
  ExpenseDaoFilters,
  ExpenseServiceResult,
  UpdateExpenseInput,
} from './types.js';
import { getSafePagination } from '../../utils/pagination/pagination.js';
import ClientError from '../../utils/responses&Errors/errors.js';

/**
 * A referenced supplier must exist. Checked here so an unknown id is a 400
 * instead of the 409 the raw FK violation maps to in the global error handler.
 *
 * @param {number|null|undefined} providerId - Supplier id from the payload.
 * @throws {ClientError} 400 when the supplier does not exist.
 */
const assertProviderExists = async (
  providerId: number | null | undefined
): Promise<void> => {
  if (providerId != null && !(await providerExistsDao(providerId))) {
    throw new ClientError('Provider not found', 400);
  }
};

/**
 * Retrieves all expenses based on optional filters.
 *
 * @param {Object} filters - The parameters for filtering the expenses.
 * @param {string} [filters.category] - Filter by expense category.
 * @param {string} [filters.description] - Filter by description.
 * @param {number} filters.limit - Filter by limit.
 * @param {number} filters.page - Filter by page.
 * @returns {Promise<Object>} A paginated list of expenses matching the filters.
 * @throws {Error} When pagination parameters are missing or invalid.
 */
export const getAllExpenses = async (
  filters: ExpenseFilters
): Promise<ExpenseServiceResult> => {
  const { take, skip } = getSafePagination({
    page: filters.page,
    limit: filters.limit,
  });

  if (!take || take <= 0) {
    throw new Error('Pagination is required');
  }
  return getAllExpensesDao(filters as ExpenseDaoFilters, take, skip);
};

/**
 * Creates a new expense in the database.
 *
 * @param {Object} data - The data for the new expense.
 * @param {number|null} [data.providerId] - Supplier id; must exist.
 * @param {number} userId - The ID of the user creating the expense.
 * @returns {Promise<Object>} The created expense.
 * @throws {ClientError} 400 when the supplier does not exist.
 */
export const createExpense = async (
  data: CreateExpenseInput,
  userId: number
): Promise<Expense> => {
  await assertProviderExists(data.providerId);

  return createExpenseDao({
    ...data,
    createdOn: new Date(),
    createdBy: userId,
  });
};

/**
 * Deletes an expense from the database by its ID.
 *
 * @param {string|number} id - The ID of the expense to delete.
 * @returns {Promise<Object>} The result of the deletion.
 */
export const deleteExpenseById = async (
  id: number | string
): Promise<Expense> => {
  return deleteExpenseByIdDao(Number(id));
};

/**
 * Partially update an expense in the database by its ID.
 *
 * @param {string|number} id - The ID of the expense to update.
 * @param {Object} data - The partial data for the expense to update.
 * @param {number|null} [data.providerId] - Supplier id; must exist when not null.
 * @param {number} userId - The ID of the user updating the expense.
 * @returns {Promise<Object>} The updated expense.
 * @throws {ClientError} 400 when the supplier does not exist.
 */
export const patchExpenseById = async (
  id: number | string,
  data: UpdateExpenseInput,
  userId: number
): Promise<Expense> => {
  await assertProviderExists(data.providerId);

  return patchExpenseByIdDao(Number(id), {
    ...data,
    updatedOn: new Date(),
    updatedBy: userId,
  });
};
