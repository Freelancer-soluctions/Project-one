import {
  getAllEmployees as getAllEmployeesService,
  getAllEmployeesFilters as getAllEmployeesFiltersService,
  createEmployee as createEmployeeService,
  updateEmployeeById as updateEmployeeByIdService,
  deleteEmployeeById as deleteEmployeeByIdService,
  getEmployeeMe as getEmployeeMeService,
  getEmployeeAccountOptions as getEmployeeAccountOptionsService,
  linkEmployeeUser as linkEmployeeUserService,
  unlinkEmployeeUser as unlinkEmployeeUserService,
  createEmployeeUserAccount as createEmployeeUserAccountService,
} from './service.js';
import handleCatchErrorAsync from '../../utils/responses&Errors/handleCatchErrorAsync.js';
import globalResponse from '../../utils/responses&Errors/globalResponse.js';
import type {
  CreateEmployeeInput,
  EmployeeFilters,
  LinkEmployeeUserInput,
  CreateEmployeeAccountInput,
  UpdateEmployeeInput,
} from './types.js';

/**
 * Get all employees with optional filters.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.safeQuery - Safe query parameters with filters
 * @param {number} [req.safeQuery.page] - Page number for pagination
 * @param {number} [req.safeQuery.limit] - Number of items per page
 * @param {string} [req.safeQuery.name] - Filter by employee name
 * @param {string} [req.safeQuery.email] - Filter by employee email
 * @param {number} [req.safeQuery.positionId] - Filter by position catalog id
 * @param {number} [req.safeQuery.departmentId] - Filter by department catalog id
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Returns paginated list of employees
 */
export const getAllEmployees = handleCatchErrorAsync(async (req, res) => {
  // Cast único de la query validada por Joi
  const filters = req.safeQuery as EmployeeFilters;
  const employees = await getAllEmployeesService(filters);
  globalResponse(res, 200, employees);
});

/**
 * Get all employees for UI filters.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Returns list of all employees
 */
export const getAllEmployeesFilters = handleCatchErrorAsync(
  async (req, res) => {
    const employees = await getAllEmployeesFiltersService();
    globalResponse(res, 200, employees);
  }
);

/**
 * Create a new employee.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.body - Request body containing employee data
 * @param {string} req.body.name - Employee name
 * @param {string} req.body.email - Employee email address
 * @param {string} req.body.phone - Employee phone number
 * @param {number} req.body.positionId - Position catalog id
 * @param {number} req.body.departmentId - Department catalog id
 * @param {number} req.body.salary - Employee salary
 * @param {Date} req.body.hireDate - Employee hire date
 * @param {string} req.userId - Authenticated user ID from token verification
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Creates new employee and returns employee object
 */
export const createEmployee = handleCatchErrorAsync(async (req, res) => {
  // Cast único del body validado por Joi
  const body = req.body as Omit<CreateEmployeeInput, 'createdBy'>;
  const employee = await createEmployeeService({
    ...body,
    createdBy: req.userId as number,
  });
  globalResponse(res, 201, employee);
});

/**
 * Update an employee by ID.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - Request parameters
 * @param {string} req.params.id - Employee ID from URL
 * @param {Object} req.body - Request body containing employee data to update
 * @param {string} [req.body.name] - Employee name
 * @param {string} [req.body.email] - Employee email address
 * @param {string} [req.body.phone] - Employee phone number
 * @param {number} [req.body.positionId] - Position catalog id
 * @param {number} [req.body.departmentId] - Department catalog id
 * @param {number} [req.body.salary] - Employee salary
 * @param {string} req.userId - Authenticated user ID from token verification
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Updates employee and returns updated employee object
 */
export const updateEmployeeById = handleCatchErrorAsync(async (req, res) => {
  // Cast único del body validado por Joi
  const body = req.body as Omit<UpdateEmployeeInput, 'updatedBy'>;
  const employee = await updateEmployeeByIdService(Number(req.params['id']), {
    ...body,
    updatedBy: req.userId as number,
  });
  globalResponse(res, 200, employee);
});

/**
 * Delete an employee by ID.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - Request parameters
 * @param {string} req.params.id - Employee ID from URL
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Deletes employee and returns confirmation message
 */
export const deleteEmployeeById = handleCatchErrorAsync(async (req, res) => {
  await deleteEmployeeByIdService(Number(req.params['id']));
  globalResponse(res, 200, { message: 'Employee deleted successfully' });
});

/**
 * Get the employee record of the authenticated user (self-service).
 *
 * @param {Object} req - The HTTP request object.
 * @param {string} req.userId - Authenticated user ID from token verification
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Returns the employee linked to the token user (404 if none)
 */
export const getEmployeeMe = handleCatchErrorAsync(async (req, res) => {
  const employee = await getEmployeeMeService(req.userId as number);
  globalResponse(res, 200, employee);
});

export const getEmployeeAccountOptions = handleCatchErrorAsync(
  async (req, res) => {
    const options = await getEmployeeAccountOptionsService(
      req.userRole as string
    );
    globalResponse(res, 200, options);
  }
);

/**
 * Link an employee to an existing user account.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - Request parameters
 * @param {string} req.params.id - Employee ID from URL
 * @param {Object} req.body - Request body validated by Joi
 * @param {number} req.body.userId - User ID to link
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Returns the employee with the linked user
 */
export const linkEmployeeUser = handleCatchErrorAsync(async (req, res) => {
  const body = req.body as LinkEmployeeUserInput;
  const employee = await linkEmployeeUserService(
    Number(req.params['id']),
    body
  );
  globalResponse(res, 200, employee);
});

/**
 * Remove the user link of an employee.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - Request parameters
 * @param {string} req.params.id - Employee ID from URL
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Returns the employee with `userId: null`
 */
export const unlinkEmployeeUser = handleCatchErrorAsync(async (req, res) => {
  const employee = await unlinkEmployeeUserService(Number(req.params['id']));
  globalResponse(res, 200, employee);
});

/**
 * Create a user account for an employee and link it.
 *
 * @param {Object} req - The HTTP request object.
 * @param {Object} req.params - Request parameters
 * @param {string} req.params.id - Employee ID from URL
 * @param {Object} req.body - Request body validated by Joi
 * @param {string} req.body.password - Plain password (hashed before persisting)
 * @param {number} req.body.roleId - Role assigned to the new account
 * @param {string} req.userId - Authenticated user ID from token verification
 * @param {Object} res - The HTTP response object.
 * @returns {Promise<void>} Returns the created user without the password
 */
export const createEmployeeUserAccount = handleCatchErrorAsync(
  async (req, res) => {
    const body = req.body as CreateEmployeeAccountInput;
    const user = await createEmployeeUserAccountService(
      Number(req.params['id']),
      body,
      req.userId as number,
      req.userRole as string
    );
    globalResponse(res, 201, user);
  }
);
