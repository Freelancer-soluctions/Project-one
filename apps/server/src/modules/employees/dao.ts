import { prisma, Prisma } from '../../config/db.js';
import { hashValue } from '../../common/crypto/index.js';
import { decryptResults } from '../../utils/prisma/prisma-query.js';
import { USER_STATUS_CODE } from '../../utils/constants/enums.js';
import { escapeLike } from '../../utils/sql/escapeLike.js';
import type {
  CreateEmployeeData,
  Employee,
  EmployeeDaoFilters,
  EmployeeListRow,
  EmployeeServiceResult,
  LinkedUserSummary,
  UpdateEmployeeData,
} from './types.js';

/**
 * Builds the raw SQL WHERE fragments for the employee list query.
 * Kept apart from getAllEmployees to keep both small and single-purpose.
 *
 * @param {Object} filters - Filter parameters (name, lastName, dni, email, departmentId, positionId).
 * @returns {Array<Object>} Prisma.sql fragments joined later with AND.
 */
const buildEmployeeWhereClauses = (
  filters: EmployeeDaoFilters
): Prisma.Sql[] => {
  const whereClauses: Prisma.Sql[] = [];

  // User text is escaped so `%` and `_` match literally (no wildcard widening).
  if (filters.name) {
    whereClauses.push(
      Prisma.sql`e."name" ILIKE ${`%${escapeLike(filters.name)}%`}`
    );
  }

  if (filters.lastName) {
    whereClauses.push(
      Prisma.sql`e."lastName" ILIKE ${`%${escapeLike(filters.lastName)}%`}`
    );
  }

  if (filters.dni) {
    whereClauses.push(
      Prisma.sql`e."dni_hash" ILIKE ${`%${escapeLike(hashValue(filters.dni))}%`}`
    );
  }

  if (filters.email) {
    whereClauses.push(
      Prisma.sql`e."email" ILIKE ${`%${escapeLike(filters.email)}%`}`
    );
  }

  if (filters.departmentId) {
    whereClauses.push(
      Prisma.sql`e."departmentId" = ${Number(filters.departmentId)}`
    );
  }

  if (filters.positionId) {
    whereClauses.push(
      Prisma.sql`e."positionId" = ${Number(filters.positionId)}`
    );
  }

  if (filters.hasAccount === true) {
    whereClauses.push(Prisma.sql`e."userId" IS NOT NULL`);
  } else if (filters.hasAccount === false) {
    whereClauses.push(Prisma.sql`e."userId" IS NULL`);
  }

  return whereClauses;
};

/**
 * Get all employees with optional filters.
 *
 * The list joins the `positions`/`departments` catalogs and aliases their
 * names as `position`/`department` so consumers keep a single stable shape.
 * Columns are listed explicitly (no `e.*`) to keep the aliases unambiguous.
 *
 * @param {Object} filters - Filter parameters.
 * @param {string} [filters.name] - Filter by employee name.
 * @param {string} [filters.lastName] - Filter by employee last name.
 * @param {string} [filters.dni] - Filter by employee DNI.
 * @param {string} [filters.email] - Filter by employee email.
 * @param {number} [filters.departmentId] - Filter by department catalog id.
 * @param {number} [filters.positionId] - Filter by position catalog id.
 * @param {number} take - Number of records to retrieve.
 * @param {number} skip - Number of records to skip.
 * @returns {Promise<Object>} Object containing dataList and total count.
 */
export const getAllEmployees = async (
  filters: EmployeeDaoFilters = {},
  take: number,
  skip: number
): Promise<EmployeeServiceResult> => {
  const whereClauses = buildEmployeeWhereClauses(filters);

  const whereSql = whereClauses.length
    ? Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`
    : Prisma.empty;

  const employees = await prisma.$queryRaw<EmployeeListRow[]>`
  SELECT
     e."id",
     e."name",
     e."lastName",
     e."dni_hash",
     e."dni",
     e."phone",
     e."email",
     e."address",
     e."startDate",
     e."positionId",
     e."departmentId",
     e."salary",
     e."salaryType",
     e."userId",
     e."createdBy",
     e."updatedBy",
     e."createdOn",
     e."updatedOn",
     p."name" AS "position",
     d."name" AS "department",
     u."name" AS "userEmployeeCreatedName",
     uu."name" AS "userEmployeeUpdatedName",
     uacc."name" AS "linkedUserName"
   FROM "employees" e
   LEFT JOIN "positions" p ON e."positionId" = p."id"
   LEFT JOIN "departments" d ON e."departmentId" = d."id"
   LEFT JOIN "users" u ON e."createdBy" = u.id
   LEFT JOIN "users" uu ON e."updatedBy" = uu.id
   LEFT JOIN "users" uacc ON e."userId" = uacc.id
   ${whereSql}
   ORDER BY e."createdOn" DESC
   LIMIT ${Number(take) || 10}
   OFFSET ${Number(skip) || 0}
 `;

  // A02 cryptographid failures (cifrado de datos sensibles)
  const dataList = decryptResults(employees);

  // Same WHERE fragment as the list query, so the total can never drift from it.
  const countRows = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT COUNT(*)::int AS "total"
    FROM "employees" e
    ${whereSql}
  `;
  const total = countRows[0]?.total ?? 0;

  return { dataList, total };
};

/**
 * Get all employees for UI filters.
 *
 * @returns {Promise<Array>} List of all employees.
 */
export const getAllEmployeesFilters = async (): Promise<Employee[]> => {
  return await prisma.employees.findMany();
};

/**
 * Create a new employee.
 *
 * @param {Object} data - Employee data.
 * @param {string} data.name - Employee name.
 * @param {string} data.lastName - Employee last name.
 * @param {string} data.dni - Employee DNI.
 * @param {string} data.email - Employee email.
 * @param {string} [data.phone] - Employee phone.
 * @param {string} [data.address] - Employee address.
 * @param {Date} data.startDate - Employee start date.
 * @param {number} data.positionId - Position catalog id.
 * @param {number} data.departmentId - Department catalog id.
 * @param {number} data.salary - Employee salary.
 * @param {number} data.createdBy - User ID who created the employee.
 * @returns {Promise<Object>} Created employee with related data.
 */
export const createEmployee = async (
  data: CreateEmployeeData
): Promise<Employee> => {
  return prisma.employees.create({
    data: {
      name: data.name,
      lastName: data.lastName,
      dni: data.dni,
      dni_hash: hashValue(data.dni!),
      email: data.email,
      ...(data.phone !== undefined && { phone: data.phone }),
      ...(data.address !== undefined && { address: data.address }),
      startDate: data.startDate,
      position: { connect: { id: data.positionId } },
      department: { connect: { id: data.departmentId } },
      salary: data.salary,
      ...(data.salaryType !== undefined && { salaryType: data.salaryType }),
      createdOn: data.createdOn,
      userEmployeeCreated: {
        connect: {
          id: data.createdBy,
        },
      },
    },
  });
};

/**
 * Update an employee by ID.
 *
 * @param {number} id - Employee ID.
 * @param {Object} data - Updated employee data.
 * @param {string} [data.name] - Employee name.
 * @param {string} [data.lastName] - Employee last name.
 * @param {string} [data.dni] - Employee DNI.
 * @param {string} [data.email] - Employee email.
 * @param {string} [data.phone] - Employee phone.
 * @param {string} [data.address] - Employee address.
 * @param {Date} [data.startDate] - Employee start date.
 * @param {number} [data.positionId] - Position catalog id.
 * @param {number} [data.departmentId] - Department catalog id.
 * @param {number} [data.salary] - Employee salary.
 * @param {number} data.updatedBy - User ID who updated the employee.
 * @returns {Promise<Object>} Updated employee with related data.
 */
export const updateEmployeeById = async (
  id: number,
  data: UpdateEmployeeData
): Promise<Employee> => {
  return prisma.employees.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.lastName !== undefined && { lastName: data.lastName }),
      // `dni_hash` solo se recalcula cuando el PATCH trae `dni`: hashear
      // `undefined` rompía cualquier actualización parcial (p. ej. cambiar
      // solo positionId/departmentId).
      ...(data.dni !== undefined && {
        dni: data.dni,
        dni_hash: hashValue(data.dni),
      }),
      ...(data.email !== undefined && { email: data.email }),
      ...(data.phone !== undefined && { phone: data.phone }),
      ...(data.address !== undefined && { address: data.address }),
      ...(data.startDate !== undefined && { startDate: data.startDate }),
      ...(data.positionId !== undefined && {
        position: { connect: { id: data.positionId } },
      }),
      ...(data.departmentId !== undefined && {
        department: { connect: { id: data.departmentId } },
      }),
      ...(data.salary !== undefined && { salary: data.salary }),
      ...(data.salaryType !== undefined && { salaryType: data.salaryType }),
      updatedOn: data.updatedOn,
      userEmployeeUpdated: {
        ...(data.updatedBy !== undefined && {
          connect: {
            id: data.updatedBy,
          },
        }),
      },
    },
  });
};

/**
 * Delete an employee by ID.
 *
 * @param {number} id - Employee ID.
 * @returns {Promise<Object>} Deleted employee.
 */
export const deleteEmployeeById = async (id: number): Promise<Employee> => {
  return prisma.employees.delete({
    where: { id },
  });
};

/**
 * Get an employee by id (scalar row, no relations).
 *
 * @param {number} id - Employee id.
 * @returns {Promise<Object|null>} The employee or null.
 */
export const getEmployeeById = async (id: number): Promise<Employee | null> => {
  return prisma.employees.findUnique({ where: { id } });
};

/**
 * Get the employee linked to a user id (1:1 relation).
 *
 * @param {number} userId - User id.
 * @returns {Promise<Object|null>} The employee or null when the user has no link.
 */
export const getEmployeeByUserId = async (
  userId: number
): Promise<Employee | null> => {
  return prisma.employees.findUnique({ where: { userId } });
};

/**
 * Get the public fields of a user (never `password`).
 *
 * @param {number} id - User id.
 * @returns {Promise<Object|null>} `{ id, name, email }` or null.
 */
export const getLinkedUserById = async (
  id: number
): Promise<LinkedUserSummary | null> => {
  return prisma.users.findUnique({
    where: { id },
    select: { id: true, name: true, email: true },
  });
};

/**
 * Look up a user by email (email is unique).
 *
 * @param {string} email - Email address.
 * @returns {Promise<Object|null>} `{ id }` or null.
 */
export const getUserIdByEmail = async (
  email: string
): Promise<{ id: number } | null> => {
  return prisma.users.findUnique({ where: { email }, select: { id: true } });
};

/**
 * Get a role by id.
 *
 * @param {number} id - Role id.
 * @returns {Promise<Object|null>} The role or null.
 */
export const getRoleById = async (
  id: number
): Promise<{ id: number; code: string } | null> => {
  return prisma.roles.findUnique({
    where: { id },
    select: { id: true, code: true },
  });
};

/**
 * Get an active user status row.
 *
 * @returns {Promise<Object|null>} The ACTIVE status (code C01) or null.
 */
export const getActiveUserStatus = async (): Promise<{
  id: number;
} | null> => {
  return prisma.userStatus.findUnique({
    where: { code: USER_STATUS_CODE.ACTIVE },
    select: { id: true },
  });
};

/**
 * Link an employee to a user account.
 *
 * @param {number} employeeId - Employee id.
 * @param {number} userId - User id.
 * @returns {Promise<Object>} The updated employee.
 */
export const linkEmployeeUser = async (
  employeeId: number,
  userId: number
): Promise<Employee> => {
  return prisma.employees.update({
    where: { id: employeeId },
    data: { userId },
  });
};

/**
 * Remove the user link of an employee.
 *
 * @param {number} employeeId - Employee id.
 * @returns {Promise<Object>} The updated employee.
 */
export const unlinkEmployeeUser = async (
  employeeId: number
): Promise<Employee> => {
  return prisma.employees.update({
    where: { id: employeeId },
    data: { userId: null },
  });
};

/**
 * Check whether a position catalog row exists.
 *
 * @param {number} id - Position ID.
 * @returns {Promise<boolean>} True when the position exists.
 */
export const positionExists = async (id: number): Promise<boolean> => {
  const count = await prisma.positions.count({ where: { id } });
  return count > 0;
};

/**
 * Check whether a department catalog row exists.
 *
 * @param {number} id - Department ID.
 * @returns {Promise<boolean>} True when the department exists.
 */
export const departmentExists = async (id: number): Promise<boolean> => {
  const count = await prisma.departments.count({ where: { id } });
  return count > 0;
};

/**
 * Create the user account for an employee and link it atomically.
 *
 * @param {number} employeeId - Employee id.
 * @param {Object} data - User fields derived from the employee.
 * @returns {Promise<Object>} Created user without the password.
 */
export const createEmployeeUserAccountAndLink = async (
  employeeId: number,
  data: {
    name: string;
    email: string;
    password: string;
    birthday: Date;
    roleId: number;
    statusId: number;
    socialSecurity: string;
    startDate: Date;
    state: string;
    telephone: string;
    zipcode: string;
    document: string;
    lastUpdatedBy: number;
  }
): Promise<{ id: number; name: string; email: string }> => {
  return prisma.$transaction(async (tx) => {
    const user = await tx.users.create({
      data: {
        name: data.name,
        email: data.email,
        password: data.password,
        birthday: data.birthday,
        roleId: data.roleId,
        statusId: data.statusId,
        socialSecurity: data.socialSecurity,
        startDate: data.startDate,
        state: data.state,
        telephone: data.telephone,
        zipcode: data.zipcode,
        document: data.document,
        lastUpdatedBy: data.lastUpdatedBy,
        lastUpdatedOn: new Date(),
      },
      select: { id: true, name: true, email: true },
    });
    await tx.employees.update({
      where: { id: employeeId },
      data: { userId: user.id },
    });
    return user;
  });
};

/**
 * Get users that are not linked to any employee (for account-options).
 *
 * @returns {Promise<Array>} Users without `employees.userId` reference.
 */
export const getUnlinkedUsers = async (): Promise<
  Array<{ id: number; name: string; email: string; roleCode: string }>
> => {
  const users = await prisma.users.findMany({
    where: { employeeAccount: null },
    select: {
      id: true,
      name: true,
      email: true,
      roles: { select: { code: true } },
    },
    orderBy: { name: 'asc' },
  });
  return users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    roleCode: user.roles.code,
  }));
};

/**
 * Get roles assignable when creating an employee account.
 *
 * @param {boolean} isAdmin - Whether the actor is an ADMIN.
 * @returns {Promise<Array>} Assignable roles.
 */
export const getAssignableRoles = async (
  isAdmin: boolean
): Promise<Array<{ id: number; code: string; description: string }>> => {
  return prisma.roles.findMany({
    where: isAdmin ? {} : { code: { not: 'C01' } },
    select: { id: true, code: true, description: true },
    orderBy: { code: 'asc' },
  });
};
