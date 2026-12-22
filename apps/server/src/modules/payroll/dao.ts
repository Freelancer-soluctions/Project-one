import { prisma, Prisma } from '../../config/db.js';
import { decryptResults } from '../../utils/prisma/prisma-query.js';
import type {
  CreatePayrollData,
  Payroll,
  PayrollDaoFilters,
  PayrollListRow,
  PayrollServiceResult,
  UpdatePayrollData,
} from './types.js';

/**
 * Get all payroll records with optional filters.
 *
 * @param {Object} filters - Optional filters for the query.
 * @param {number} [filters.employeeId] - Filter by employee ID.
 * @param {number} [filters.month] - Filter by month (1-12).
 * @param {number} [filters.year] - Filter by year.
 * @param {number} take - Number of records to retrieve.
 * @param {number} skip - Number of records to skip.
 * @returns {Promise<Object>} Object containing dataList and total count.
 */
export const getAllPayroll = async (
  filters: PayrollDaoFilters,
  take: number,
  skip: number
  // eslint-disable-next-line complexity
): Promise<PayrollServiceResult> => {
  const whereClauses: Prisma.Sql[] = [];

  if (filters.employeeId) {
    whereClauses.push(
      Prisma.sql`p."employeeId" = ${Number(filters.employeeId)}`
    );
  }

  // `month`/`year` son Int en el schema: ILIKE no aplica, la comparación es por igualdad.
  if (filters.month) {
    whereClauses.push(Prisma.sql`p."month" = ${Number(filters.month)}`);
  }
  if (filters.year) {
    whereClauses.push(Prisma.sql`p."year" = ${Number(filters.year)}`);
  }
  if (filters.paymentStatus) {
    whereClauses.push(
      Prisma.sql`p."paymentStatus"::text = ${filters.paymentStatus}`
    );
  }

  const whereSql = whereClauses.length
    ? Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`
    : Prisma.empty;

  const payrolls = await prisma.$queryRaw<PayrollListRow[]>`
     SELECT 
       p.*,
        e.name AS "employeeName",
        e."lastName" AS "employeeLastName",
       u.name AS "userPayrollCreatedName",
       uu.name AS "userPayrollUpdatedName"
     FROM "payroll" p
     LEFT JOIN "users" u ON p."createdBy" = u.id
     LEFT JOIN "users" uu ON p."updatedBy" = uu.id
     LEFT JOIN "employees" e ON p."employeeId" = e.id
     ${whereSql}
     ORDER BY p."createdOn" DESC
     LIMIT ${Number(take) || 10}
     OFFSET ${Number(skip) || 0}
   `;

  const dataList = decryptResults(payrolls);

  const total = await prisma.payroll.count({
    where: {
      ...(filters.employeeId &&
        Number.isFinite(Number(filters.employeeId)) &&
        Math.abs(Number(filters.employeeId)) <= 2147483647 && {
          employeeId: Number(filters.employeeId),
        }),

      // `month`/`year` son Int: la igualdad es la única forma válida en payrollWhereInput.
      ...(filters.month &&
        Number.isFinite(Number(filters.month)) &&
        Math.abs(Number(filters.month)) <= 2147483647 && {
          month: Number(filters.month),
        }),

      ...(filters.year &&
        Number.isFinite(Number(filters.year)) &&
        Math.abs(Number(filters.year)) <= 2147483647 && {
          year: Number(filters.year),
        }),

      ...(filters.paymentStatus && {
        paymentStatus: filters.paymentStatus,
      }),
    },
  });

  return { dataList, total };
};

/**
 * Create a new payroll record.
 *
 * @param {Object} data - Payroll data.
 * @param {string} data.month - Payroll month.
 * @param {string} data.year - Payroll year.
 * @param {string} data.baseSalary - Base salary amount.
 * @param {string} data.extraHours - Extra hours amount.
 * @param {string} data.deductions - Total deductions.
 * @param {string} data.totalPayment - Total payment amount.
 * @param {Date} data.createdOn - Creation timestamp.
 * @param {number} data.employeeId - Employee ID.
 * @param {number} data.createdBy - User ID who created the payroll.
 * @returns {Promise<Object>} Created payroll record with related data.
 */
export const createPayroll = async (
  data: CreatePayrollData
): Promise<Payroll> => {
  return await prisma.payroll.create({
    data: {
      month: data.month,
      year: data.year,
      baseSalary: data.baseSalary,
      extraHours: data.extraHours,
      deductions: data.deductions,
      totalPayment: data.totalPayment,
      ...(data.bonuses !== undefined && { bonuses: data.bonuses }),
      ...(data.imss !== undefined && { imss: data.imss }),
      ...(data.isr !== undefined && { isr: data.isr }),
      ...(data.infonavit !== undefined && { infonavit: data.infonavit }),
      ...(data.otherDeductions !== undefined && {
        otherDeductions: data.otherDeductions,
      }),
      createdOn: data.createdOn,

      employee: {
        connect: {
          id: data.employeeId,
        },
      },
      userPayrollCreated: {
        connect: {
          id: data.createdBy,
        },
      },
    },
  });
};

/**
 * Update a payroll record by ID.
 *
 * @param {number} id - Payroll ID.
 * @param {Object} data - Updated payroll data.
 * @param {string} [data.month] - Payroll month.
 * @param {string} [data.year] - Payroll year.
 * @param {string} [data.baseSalary] - Base salary amount.
 * @param {string} [data.extraHours] - Extra hours amount.
 * @param {string} [data.deductions] - Total deductions.
 * @param {string} [data.totalPayment] - Total payment amount.
 * @param {Date} [data.updatedOn] - Update timestamp.
 * @param {number} [data.employeeId] - Employee ID.
 * @param {number} [data.updatedBy] - User ID who updated the payroll.
 * @returns {Promise<Object>} Updated payroll record with related data.
 */
export const updatePayrollById = async (
  id: number | string,
  data: UpdatePayrollData
  // eslint-disable-next-line complexity
): Promise<Payroll> => {
  return await prisma.payroll.update({
    where: { id: parseInt(String(id), 10) },
    data: {
      ...(data.month !== undefined && { month: data.month }),
      ...(data.year !== undefined && { year: data.year }),
      ...(data.baseSalary !== undefined && { baseSalary: data.baseSalary }),
      ...(data.extraHours !== undefined && { extraHours: data.extraHours }),
      ...(data.deductions !== undefined && { deductions: data.deductions }),
      ...(data.totalPayment !== undefined && {
        totalPayment: data.totalPayment,
      }),
      ...(data.bonuses !== undefined && { bonuses: data.bonuses }),
      ...(data.imss !== undefined && { imss: data.imss }),
      ...(data.isr !== undefined && { isr: data.isr }),
      ...(data.infonavit !== undefined && { infonavit: data.infonavit }),
      ...(data.otherDeductions !== undefined && {
        otherDeductions: data.otherDeductions,
      }),
      ...(data.paymentStatus !== undefined && {
        paymentStatus: data.paymentStatus,
      }),
      ...(data.paymentDate !== undefined && { paymentDate: data.paymentDate }),
      ...(data.updatedOn !== undefined && { updatedOn: data.updatedOn }),
      ...(data.employeeId !== undefined && {
        employee: { connect: { id: data.employeeId } },
      }),
      ...(data.updatedBy !== undefined && {
        userPayrollUpdated: { connect: { id: data.updatedBy } },
      }),
    },
  });
};

/**
 * Delete a payroll record by ID.
 *
 * @param {number} id - Payroll ID.
 * @returns {Promise<Object>} Deleted payroll record.
 */
export const deletePayrollById = async (id: number): Promise<Payroll> => {
  return await prisma.payroll.delete({
    where: { id },
  });
};

/**
 * Lee un registro de nómina por id (null si no existe).
 *
 * @param {number} id - ID de la nómina.
 */
export const getPayrollById = async (id: number): Promise<Payroll | null> => {
  return await prisma.payroll.findUnique({ where: { id } });
};

/**
 * Tipo de salario del empleado (null si no existe). Lo usa payroll para elegir la
 * fórmula de cálculo (RN-ST-003/004).
 *
 * @param {number} employeeId - Empleado.
 */
export const findEmployeeSalaryType = async (
  employeeId: number
): Promise<string | null> => {
  const row = await prisma.employees.findUnique({
    where: { id: employeeId },
    select: { salaryType: true },
  });
  return row?.salaryType ?? null;
};
