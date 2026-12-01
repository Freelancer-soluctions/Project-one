import {
  getAllEmployees as getAllEmployeesDao,
  getAllEmployeesFilters as getAllEmployeesFiltersDao,
  createEmployee as createEmployeeDao,
  updateEmployeeById as updateEmployeeByIdDao,
  deleteEmployeeById as deleteEmployeeByIdDao,
  positionExists as positionExistsDao,
  departmentExists as departmentExistsDao,
  getEmployeeById as getEmployeeByIdDao,
  getEmployeeByUserId as getEmployeeByUserIdDao,
  getLinkedUserById as getLinkedUserByIdDao,
  getUserIdByEmail as getUserIdByEmailDao,
  getRoleById as getRoleByIdDao,
  getActiveUserStatus as getActiveUserStatusDao,
  linkEmployeeUser as linkEmployeeUserDao,
  unlinkEmployeeUser as unlinkEmployeeUserDao,
  createEmployeeUserAccountAndLink as createEmployeeUserAccountAndLinkDao,
  getUnlinkedUsers as getUnlinkedUsersDao,
  getAssignableRoles as getAssignableRolesDao,
} from './dao.js';
import type {
  CreateEmployeeInput,
  Employee,
  EmployeeFilters,
  EmployeeServiceResult,
  EmployeeWithLinkedUser,
  LinkEmployeeUserInput,
  CreateEmployeeAccountInput,
  UpdateEmployeeInput,
} from './types.js';
import { getSafePagination } from '../../utils/pagination/pagination.js';
import { encryptPassword } from '../../utils/bcrypt/encrypt.js';
import ClientError from '../../utils/responses&Errors/errors.js';
import { ROLESCODES } from '../../utils/constants/enums.js';

/**
 * Ensures every referenced catalog id exists (spec RN-EC-005: invalid
 * positionId/departmentId → 400, not the 409 that the raw FK violation maps
 * to in the global error handler).
 *
 * @param {Object} data - Employee payload with optional catalog ids.
 * @throws {ClientError} 400 when a referenced catalog row does not exist.
 */
const assertCatalogsExist = async (data: {
  positionId?: number | null;
  departmentId?: number | null;
}): Promise<void> => {
  if (data.positionId === null || data.departmentId === null) {
    throw new ClientError('Catalog ids cannot be null', 400);
  }
  if (data.positionId != null && !(await positionExistsDao(data.positionId))) {
    throw new ClientError('Position not found', 400);
  }
  if (
    data.departmentId != null &&
    !(await departmentExistsDao(data.departmentId))
  ) {
    throw new ClientError('Department not found', 400);
  }
};

/**
 * Get all employees with optional filters.
 *
 * @param {Object} filters - Optional filters for the query.
 * @param {number} [filters.page] - Page number for pagination.
 * @param {number} [filters.limit] - Number of items per page.
 * @param {string} [filters.name] - Filter by employee name.
 * @param {string} [filters.email] - Filter by employee email.
 * @param {number} [filters.positionId] - Filter by position catalog id.
 * @param {number} [filters.departmentId] - Filter by department catalog id.
 * @returns {Promise<Object>} Paginated list of employees with metadata.
 * @throws {Error} When pagination parameters are missing or invalid.
 */
export const getAllEmployees = async (
  filters: EmployeeFilters
): Promise<EmployeeServiceResult> => {
  const { take, skip } = getSafePagination({
    page: filters.page,
    limit: filters.limit,
  });

  if (!take || take <= 0) {
    throw new Error('Pagination is required');
  }
  return getAllEmployeesDao(filters, take, skip);
};

/**
 * Get all employees for UI filters.
 *
 * @returns {Promise<Array>} List of all employees.
 */
export const getAllEmployeesFilters = async (): Promise<Employee[]> => {
  return getAllEmployeesFiltersDao();
};

/**
 * Create a new employee.
 *
 * @param {Object} data - Employee data.
 * @param {string} data.name - Employee name.
 * @param {string} data.email - Employee email address.
 * @param {string} data.phone - Employee phone number.
 * @param {number} data.positionId - Position catalog id.
 * @param {number} data.departmentId - Department catalog id.
 * @param {number} data.salary - Employee salary.
 * @param {Date} data.hireDate - Employee hire date.
 * @param {number} data.createdBy - User ID who created the employee.
 * @returns {Promise<Object>} Created employee.
 */
export const createEmployee = async (
  data: CreateEmployeeInput
): Promise<Employee> => {
  await assertCatalogsExist(data);

  const dataEmployee = {
    ...data,
    createdOn: new Date(),
  };
  return createEmployeeDao(dataEmployee);
};

/**
 * Update an employee by ID.
 *
 * @param {number} id - Employee ID.
 * @param {Object} data - Updated employee data.
 * @param {string} [data.name] - Employee name.
 * @param {string} [data.email] - Employee email address.
 * @param {string} [data.phone] - Employee phone number.
 * @param {number} [data.positionId] - Position catalog id.
 * @param {number} [data.departmentId] - Department catalog id.
 * @param {number} [data.salary] - Employee salary.
 * @param {number} data.updatedBy - User ID who updated the employee.
 * @returns {Promise<Object>} Updated employee.
 */
export const updateEmployeeById = async (
  id: number | string,
  data: UpdateEmployeeInput
): Promise<Employee> => {
  await assertCatalogsExist(data);

  const dataEmployee = {
    ...data,
    updatedOn: new Date(),
  };
  return updateEmployeeByIdDao(Number(id), dataEmployee);
};

/**
 * Delete an employee by ID.
 *
 * @param {number} id - Employee ID.
 * @returns {Promise<Object>} Deleted employee.
 */
export const deleteEmployeeById = async (
  id: number | string
): Promise<Employee> => {
  return deleteEmployeeByIdDao(Number(id));
};

/**
 * Get the employee record of the authenticated user (self-service, RN-EU-005/6).
 *
 * @param {number} userId - Authenticated user id (from the verified token).
 * @returns {Promise<Object>} The employee linked to the user.
 * @throws {ClientError} 404 when the user has no linked employee.
 */
export const getEmployeeMe = async (
  userId: number
): Promise<Omit<Employee, 'salary' | 'dni' | 'dni_hash'>> => {
  const employee = await getEmployeeByUserIdDao(userId);
  if (!employee) {
    throw new ClientError('No employee linked to the authenticated user', 404);
  }
  const safe = { ...employee };
  delete (safe as Partial<Employee>).salary;
  delete (safe as Partial<Employee>).dni;
  delete (safe as Partial<Employee>).dni_hash;
  return safe as Omit<Employee, 'salary' | 'dni' | 'dni_hash'>;
};

/**
 * Link an employee to an existing user account (RN-EU-001/2/3/8).
 *
 * @param {number} employeeId - Employee id.
 * @param {Object} data - `{ userId }` validated by Joi.
 * @returns {Promise<Object>} Employee with the linked user (no password).
 * @throws {ClientError} 404 employee/user missing; 409 already linked.
 */
export const linkEmployeeUser = async (
  employeeId: number,
  data: LinkEmployeeUserInput
): Promise<EmployeeWithLinkedUser> => {
  const employee = await getEmployeeByIdDao(employeeId);
  if (!employee) throw new ClientError('Employee not found', 404);

  const user = await getLinkedUserByIdDao(data.userId);
  if (!user) throw new ClientError('User not found', 404);

  // 1:1 (RN-EU-003): un usuario no puede quedar vinculado a dos empleados.
  const linkedEmployee = await getEmployeeByUserIdDao(data.userId);
  if (linkedEmployee && linkedEmployee.id !== employeeId) {
    throw new ClientError('User is already linked to another employee', 409);
  }
  if (employee.userId != null && employee.userId !== data.userId) {
    throw new ClientError('Employee already has a different linked user', 409);
  }

  let updated: Employee;
  try {
    updated = await linkEmployeeUserDao(employeeId, data.userId);
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2002') {
      throw new ClientError('User is already linked to another employee', 409);
    }
    throw error;
  }
  return { ...updated, user };
};

/**
 * Remove the user link of an employee (RN-EU-002).
 *
 * @param {number} employeeId - Employee id.
 * @returns {Promise<Object>} Employee with `userId: null` and `user: null`.
 * @throws {ClientError} 404 when the employee does not exist.
 */
export const unlinkEmployeeUser = async (
  employeeId: number
): Promise<EmployeeWithLinkedUser> => {
  const employee = await getEmployeeByIdDao(employeeId);
  if (!employee) throw new ClientError('Employee not found', 404);

  const updated = await unlinkEmployeeUserDao(employeeId);
  return { ...updated, user: null };
};

/**
 * Create a user account for an employee and link it (RN-EU-009/10/11).
 *
 * The `users` table requires fields an employee does not carry (birthday,
 * state, zipcode…); they are derived from the employee record with neutral
 * fallbacks. Password is hashed with bcrypt and never returned.
 *
 * @param {number} employeeId - Employee id.
 * @param {Object} data - `{ password, roleId }` validated by Joi.
 * @param {number} createdBy - Authenticated user id.
 * @returns {Promise<Object>} Created user without the password.
 * @throws {ClientError} 404 employee missing; 409 already linked / email in use; 400 invalid role.
 */
export const createEmployeeUserAccount = async (
  employeeId: number,
  data: CreateEmployeeAccountInput,
  createdBy: number,
  actorRoleCode?: string
): Promise<{ id: number; name: string; email: string }> => {
  const employee = await getEmployeeByIdDao(employeeId);
  if (!employee) throw new ClientError('Employee not found', 404);
  if (employee.userId != null) {
    throw new ClientError('Employee already has a linked user', 409);
  }

  const existingUser = await getUserIdByEmailDao(employee.email);
  if (existingUser) throw new ClientError('Email already in use', 409);

  const role = await getRoleByIdDao(data.roleId);
  if (!role) throw new ClientError('Role not found', 400);
  if (role.code === ROLESCODES.ADMIN && actorRoleCode !== ROLESCODES.ADMIN) {
    throw new ClientError('Only an ADMIN can assign the ADMIN role', 403);
  }

  const activeStatus = await getActiveUserStatusDao();
  if (!activeStatus) throw new ClientError('Active user status not found', 400);

  let user: { id: number; name: string; email: string };
  try {
    user = await createEmployeeUserAccountAndLinkDao(employeeId, {
      name: `${employee.name} ${employee.lastName}`.trim(),
      email: employee.email,
      password: await encryptPassword(data.password),
      birthday: employee.startDate,
      roleId: role.id,
      statusId: activeStatus.id,
      socialSecurity: employee.dni,
      startDate: employee.startDate,
      state: '',
      telephone: employee.phone ?? '',
      zipcode: '',
      document: employee.dni,
      lastUpdatedBy: createdBy,
    });
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2002') {
      throw new ClientError('Email already in use', 409);
    }
    throw error;
  }

  return user;
};

export const getEmployeeAccountOptions = async (
  actorRoleCode: string
): Promise<{
  users: Array<{ id: number; name: string; email: string; roleCode: string }>;
  roles: Array<{ id: number; code: string; description: string }>;
}> => {
  const users = await getUnlinkedUsersDao();
  const roles = await getAssignableRolesDao(actorRoleCode === ROLESCODES.ADMIN);
  return { users, roles };
};
