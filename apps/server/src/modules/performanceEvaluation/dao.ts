import { prisma, Prisma } from '../../config/db.js';
import type {
  CreatePerformanceEvaluationData,
  PerformanceEvaluation,
  PerformanceEvaluationDaoFilters,
  PerformanceEvaluationListRow,
  PerformanceEvaluationServiceResult,
  UpdatePerformanceEvaluationData,
} from './types.js';

/**
 * Normalizes an inclusive `endDate` filter to the end of that UTC day
 * (23:59:59.999). Joi parses `toDate=YYYY-MM-DD` as UTC midnight, so a plain
 * `<=` would drop every evaluation on the last day (same criterion as
 * `events/exportService.ts` `normalizeEndDate`).
 */
const normalizeEndDate = (value: string | Date): Date => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return date;
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );
};

/**
 * Get all performance evaluations with optional filters.
 *
 * @param {Object} filters - Optional filters for the query.
 * @param {string} [filters.employeeId] - Filter by employee ID.
 * @param {string} [filters.startDate] - Filter by start date (inclusive).
 * @param {string} [filters.endDate] - Filter by end date (inclusive, normalized to end-of-day UTC).
 * @param {number} take - Number of records to retrieve.
 * @param {number} skip - Number of records to skip.
 * @returns {Promise<Object>} Object containing dataList and total count.
 */
export const getAllPerformanceEvaluations = async (
  filters: PerformanceEvaluationDaoFilters = {},
  take: number,
  skip: number
): Promise<PerformanceEvaluationServiceResult> => {
  const whereClauses: Prisma.Sql[] = [];

  if (filters.employeeId) {
    whereClauses.push(
      Prisma.sql`pe."employeeId" = ${Number(filters.employeeId)}`
    );
  }

  if (filters.startDate) {
    whereClauses.push(Prisma.sql`pe."date" >= ${new Date(filters.startDate)}`);
  }

  if (filters.endDate) {
    whereClauses.push(
      Prisma.sql`pe."date" <= ${normalizeEndDate(filters.endDate)}`
    );
  }

  const whereSql = whereClauses.length
    ? Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`
    : Prisma.empty;

  const evaluations = await prisma.$queryRaw<PerformanceEvaluationListRow[]>`
    SELECT 
      pe.*,
      e.name AS "employeeName",
      u.name AS "userPerformanceCreatedName",
      uu.name AS "userPerformanceUpdatedName"
    FROM "performanceEvaluation" pe
    LEFT JOIN "employees" e ON pe."employeeId" = e.id
    LEFT JOIN "users" u ON pe."createdBy" = u.id
    LEFT JOIN "users" uu ON pe."updatedBy" = uu.id
    ${whereSql}
    ORDER BY pe."date" DESC
    LIMIT ${take}
    OFFSET ${skip}
  `;

  const dateFilter: Prisma.DateTimeFilter = {
    ...(filters.startDate && { gte: new Date(filters.startDate) }),
    ...(filters.endDate && { lte: normalizeEndDate(filters.endDate) }),
  };

  const total = await prisma.performanceEvaluation.count({
    where: {
      ...(filters.employeeId && {
        employeeId: Number(filters.employeeId),
      }),
      ...(Object.keys(dateFilter).length > 0 && { date: dateFilter }),
    },
  });
  return { dataList: evaluations, total };
};

/**
 * Create a new performance evaluation.
 *
 * @param {Object} data - Performance evaluation data.
 * @param {number} data.employeeId - Employee ID.
 * @param {Date} data.date - Evaluation date.
 * @param {number} data.calification - Evaluation score.
 * @param {string} data.comments - Evaluation comments.
 * @param {number} data.createdBy - User ID who created the evaluation.
 * @param {Date} data.creationOn - Creation timestamp.
 * @returns {Promise<Object>} Created performance evaluation with related data.
 */
export const createPerformanceEvaluation = async (
  data: CreatePerformanceEvaluationData
): Promise<PerformanceEvaluation> => {
  const evaluation = await prisma.performanceEvaluation.create({
    data: {
      date: data.date,
      calification: data.calification,
      ...(data.comments !== undefined && { comments: data.comments }),
      createdOn: data.createdOn,
      employee: {
        connect: { id: data.employeeId },
      },
      userPerformanceEvaluationCreated: {
        connect: { id: data.createdBy },
      },
    },
  });
  return evaluation;
};

/**
 * Partially update a performance evaluation by ID.
 *
 * @param {number} id - Performance evaluation ID.
 * @param {Object} data - Partial update data.
 * @returns {Promise<Object>} Updated performance evaluation.
 */
export const patchPerformanceEvaluationById = async (
  id: number,
  data: UpdatePerformanceEvaluationData
): Promise<PerformanceEvaluation> => {
  const updateData: Prisma.performanceEvaluationUpdateInput = {};
  if (data.date !== undefined) updateData.date = data.date;
  if (data.calification !== undefined)
    updateData.calification = data.calification;
  if (data.comments !== undefined) updateData.comments = data.comments;
  if (data.updatedOn !== undefined) updateData.updatedOn = data.updatedOn;
  if (data.employeeId !== undefined) {
    updateData.employee = { connect: { id: data.employeeId } };
  }
  if (data.updatedBy !== undefined) {
    updateData.userPerformanceEvaluationUpdated = {
      connect: { id: data.updatedBy },
    };
  }

  return prisma.performanceEvaluation.update({
    where: { id: Number(id) },
    data: updateData,
  });
};

/**
 * Delete a performance evaluation by ID.
 *
 * @param {number} id - Performance evaluation ID.
 * @returns {Promise<Object>} Deleted performance evaluation.
 */
export const deletePerformanceEvaluationById = async (
  id: number
): Promise<PerformanceEvaluation> => {
  const evaluation = await prisma.performanceEvaluation.delete({
    where: { id },
  });
  return evaluation;
};
