import { prisma, Prisma } from '../../config/db.js';
import { decryptResults } from '../../utils/prisma/prisma-query.js';
import type {
  PermissionOption,
  Role,
  UpdateUserInput,
  User,
  UserCreateData,
  UserDaoFilters,
  UserListRow,
  UserPermitsResult,
  UserServiceResult,
  UserStatusOption,
  UserStatusRow,
  UserWithDetails,
  UserWithRoleAndPermits,
  UserWithRoles,
} from './types.js';

/**
 * Get all users with optional filters
 * @param {Object} filters - Optional filters for the query
 * @param {string} [filters.name] - Filter by user name
 * @param {string} [filters.email] - Filter by user email
 * @param {number} take- take to filter by
 * @param {number} skip - skip to filter by
 * @returns {Promise<Array>} List of users with their related data
 */
export const getAllUsers = async (
  filters: UserDaoFilters = {},
  take: number,
  skip: number
): Promise<UserServiceResult> => {
  const whereClauses = [];

  if (filters.name) {
    // El fragmento usaba el alias `c` (tabla `clients`); en esta query la tabla
    // `users` es `u`, así que la sentencia no se aplicaba y ademas era SQL inválido.
    whereClauses.push(Prisma.sql`u."name" ILIKE ${'%' + filters.name + '%'}`);
  }

  if (filters.email) {
    whereClauses.push(Prisma.sql`u."email" ILIKE ${filters.email}::text`);
  }

  if (filters.status) {
    whereClauses.push(Prisma.sql`s."code" = ${filters.status}::text`);
  }

  const whereSql = whereClauses.length
    ? Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`
    : Prisma.empty;

  const users = await prisma.$queryRaw<UserListRow[]>`
   SELECT 
      u.*,
      uu.name AS "lastUpdatedByName",
      s.description AS "statusDescription",
      s.code AS "statusCode",
      s.id AS "statusId",
      r.description AS "roleDescription",
      r.code AS "roleCode",
      r.id AS "roleId"
    FROM "users" u
    LEFT JOIN "users" uu ON u."lastUpdatedBy" = uu.id
    LEFT JOIN "userStatus" s ON u."statusId" = s.id
    LEFT JOIN "roles" r ON u."roleId" = r.id
    ${whereSql}
    ORDER BY u."startDate" DESC
    LIMIT ${take}
    OFFSET ${skip}

  `;

  // A02 cryptographid failures (cifrado de datos sensibles)
  const dataList = decryptResults(users);

  const total = await prisma.users.count({
    where: {
      ...(filters.name && {
        name: {
          contains: filters.name,
          mode: 'insensitive', // equivale a ILIKE
        },
      }),

      ...(filters.email && {
        email: {
          contains: filters.email,
          mode: 'insensitive', // equivale a ILIKE
        },
      }),

      ...(filters.status && {
        userStatus: {
          code: filters.status,
        },
      }),
    },
  });
  return { dataList, total };
};

/**
 * Get user role by user ID.
 *
 * @param {number} id - User ID.
 * @returns {Promise<Object|null>} User object with role and permissions or null if not found.
 */
export const getUserRoleByUserId = async (
  id: number
): Promise<UserWithRoleAndPermits | null> => {
  const user = await prisma.users.findUnique({
    where: {
      id,
    },
    include: {
      roles: true,

      permits: {
        include: {
          permissions: true,
        },
      },
    },
  });
  return Promise.resolve(user);
};

/**
 * Get users by status.
 *
 * @param {string} status - Status code to filter users by.
 * @returns {Promise<Array>} Array of user objects containing id and name.
 */
export const getUsersByStatus = async (
  status: string
): Promise<UserStatusOption[]> => {
  return prisma.users.findMany({
    where: {
      userStatus: {
        code: status,
      },
    },
    select: {
      id: true,
      name: true,
    },
  });
};

/**
 * Retrieves all available user permissions from the database.
 *
 * @param {number} id - User ID.
 * @returns {Promise<Object>} Object containing allPermissions and user data.
 */

export const getAllUserPermits = async (
  id: number
): Promise<UserPermitsResult> => {
  const allPermissions: PermissionOption[] = await prisma.permissions.findMany({
    select: {
      id: true,
      description: true,
      code: true,
    },
    orderBy: { code: 'asc' },
  });

  const user = await prisma.users.findUnique({
    where: { id },
    include: {
      permits: true,
    },
  });
  return Promise.resolve({ allPermissions, user });
};

/**
 * Retrieves all available users statuses from the database.
 *
 * @returns {Promise<Array>} A list of users statuses.
 */

export const getAllUsersStatus = async (): Promise<UserStatusRow[]> => {
  const status = await prisma.userStatus.findMany();
  return Promise.resolve(status);
};

/**
 * Retrieves all available users roles from the database.
 *
 * @returns {Promise<Array>} A list of users roles.
 */

export const getAllUsersRoles = async (): Promise<Role[]> => {
  const roles = await prisma.roles.findMany();
  return Promise.resolve(roles);
};

/**
 * Create a new user.
 * The password should be hashed before calling this function (e.g., in the service layer).
 *
 * @param {Object} data - User data.
 * @param {string} data.name - User's name.
 * @param {string} data.email - User's email (must be unique).
 * @param {string} data.password - User's hashed password.
 * @param {Date} data.birthday - User's birthday.
 * @param {number} data.roleId - ID of the user's role.
 * @param {number} data.statusId - ID of the user's status.
 * @param {number} data.lastUpdatedBy - ID of the user creating this user record.
 * @param {string} data.socialSecurity - User's social security number.
 * @param {Date} data.startDate - User's start date.
 * @param {string} data.telephone - User's telephone number.
 * @param {string} data.zipcode - User's zipcode.
 * @param {string} [data.address] - User's address (optional).
 * @param {string} [data.city] - User's city (optional).
 * @param {boolean} [data.isAdmin=false] - Whether the user is an admin (optional).
 * @param {string} [data.picture] - URL to user's picture (optional).
 * @param {string} [data.document] - User's document identifier (optional).
 * @param {string} [data.state] - User's state (optional).
 * @returns {Promise<Object>} The created user object.
 *
 * NOTA (migración TS): las claves `userPermitId` y `refreshToken` se eliminaron del payload:
 * no existen en el modelo `users` del schema Prisma (`permits` es la relación con `userPermits`
 * y `refreshTokens` la relación con el modelo `refreshToken`), por lo que Prisma rechazaba la
 * llamada completa con `Unknown argument`. Se restaura así la creación de usuarios.
 */
export const createUser = async (
  data: UserCreateData
): Promise<UserWithDetails> => {
  return prisma.users.create({
    data: {
      name: data.name,
      email: data.email,
      password: data.password, // Assume password is pre-hashed
      ...(data.address !== undefined && { address: data.address }),
      birthday: data.birthday,
      ...(data.city !== undefined && { city: data.city }),
      ...(data.isAdmin !== undefined && { isAdmin: data.isAdmin }),
      ...(data.picture !== undefined && { picture: data.picture }),
      ...(data.document !== undefined && { document: data.document }),
      lastUpdatedBy: data.lastUpdatedBy,
      lastUpdatedOn: new Date(),
      roleId: data.roleId,
      socialSecurity: data.socialSecurity,
      startDate: data.startDate,
      // `state` es obligatorio en el schema y el input lo declara opcional:
      // gap preexistente de POST /users, se preserva el runtime.
      state: data.state as string,
      statusId: data.statusId,
      telephone: data.telephone,
      zipcode: data.zipcode,
      // Prisma will handle connecting to roles, userStatus, userPermits via FKs (roleId, statusId, userPermitId)
    },
    include: {
      roles: true,
      userStatus: true,
      permits: true,
    },
  });
};

/**
 * Update an existing user by ID.
 * The password, if provided, should be hashed before calling this function.
 *
 * @param {number} id - The ID of the user to update.
 * @param {Object} data - Data to update for the user.
 * @param {number} data.lastUpdatedBy - ID of the user performing the update.
 * @param {string} [data.name] - User's name.
 * @param {string} [data.email] - User's email (must be unique).
 * @param {string} [data.password] - User's hashed password.
 * @param {Date} [data.birthday] - User's birthday.
 * @param {number} [data.roleId] - ID of the user's role.
 * @param {number} [data.statusId] - ID of the user's status.
 * @param {number} [data.userPermitId] - ID of the user's permit settings.
 * @param {string} [data.socialSecurity] - User's social security number.
 * @param {Date} [data.startDate] - User's start date.
 * @param {string} [data.telephone] - User's telephone number.
 * @param {string} [data.zipcode] - User's zipcode.
 * @param {string} [data.address] - User's address.
 * @param {string} [data.city] - User's city.
 * @param {boolean} [data.isAdmin] - Whether the user is an admin.
 * @param {string} [data.picture] - URL to user's picture.
 * @param {string} [data.document] - User's document identifier.
 * @param {string} [data.state] - User's state.
 * @param {string} [data.refreshToken] - User's refresh token.
 *
 * @returns {Promise<Object>} The updated user object.
 */
/**
 * Builds the scalar (non-relation) fields of the user update payload.
 * Only includes fields that were provided (PATCH partial).
 *
 * @param {Object} data - Patch payload from the service layer.
 * @returns {Object} Scalar fields for prisma.users.update.
 */
const buildUserScalarFields = (data: UpdateUserInput) => ({
  ...(data.name !== undefined && { name: data.name }),
  ...(data.email !== undefined && { email: data.email }),
  ...(data.address !== undefined && { address: data.address }),
  ...(data.city !== undefined && { city: data.city }),
  ...(data.isAdmin !== undefined && { isAdmin: data.isAdmin }),
  ...(data.picture !== undefined && { picture: data.picture }),
  ...(data.document !== undefined && { document: data.document }),
  ...(data.lastUpdatedBy !== undefined && {
    lastUpdatedBy: data.lastUpdatedBy,
  }),
  ...(data.lastUpdatedOn !== undefined && {
    lastUpdatedOn: data.lastUpdatedOn,
  }),
  ...(data.socialSecurity !== undefined && {
    socialSecurity: data.socialSecurity,
  }),
  ...(data.state !== undefined && { state: data.state }),
  ...(data.telephone !== undefined && { telephone: data.telephone }),
  ...(data.zipcode !== undefined && { zipcode: data.zipcode }),
});

/**
 * Builds the relation updates of the user update payload (status, roles and
 * the deleteMany+create pattern for permits driven by the permissions array).
 *
 * @param {Object} data - Patch payload from the service layer.
 * @returns {Object} Relation fields for prisma.users.update.
 */
const buildUserRelationFields = (data: UpdateUserInput) => ({
  ...(data.statusId !== undefined && {
    userStatus: {
      connect: { id: data.statusId },
    },
  }),
  ...(data.roleId !== undefined && {
    roles: {
      connect: { id: data.roleId },
    },
  }),
  ...(data.permissions !== undefined && {
    permits: {
      deleteMany: {},
      ...(data.permissions.length > 0 && {
        create: data.permissions.map((permissionId) => ({
          permissions: { connect: { id: parseInt(String(permissionId), 10) } },
        })),
      }),
    },
  }),
});

export const updateUserById = async (
  id: string | number,
  data: UpdateUserInput
): Promise<User> => {
  return prisma.users.update({
    where: { id: parseInt(String(id), 10) },
    data: {
      // Scalar fields — only include if provided (PATCH partial)
      ...buildUserScalarFields(data),
      // foreign keys + permissions
      ...buildUserRelationFields(data),
    },
  });
};

/**
 * Delete a user by ID.
 *
 * @param {number} id - The ID of the user to delete.
 * @returns {Promise<Object>} The deleted user object.
 */
export const deleteUserById = async (id: string | number): Promise<User> => {
  return prisma.users.delete({
    where: { id: parseInt(String(id), 10) },
  });
};

/**
 * Get a user by email.
 * Useful for checking if an email already exists or for login purposes.
 *
 * @param {string} email - The email of the user to retrieve.
 * @returns {Promise<Object|null>} The user object or null if not found.
 */
export const getUserByEmail = async (
  email: string
): Promise<UserWithDetails | null> => {
  return prisma.users.findUnique({
    where: { email },
    include: {
      roles: true,
      userStatus: true,
      permits: true,
    },
  });
};

/**
 * Get a registered user by email.
 * Checks if an email is already registered in the system.
 *
 * @param {string} email - The email to check.
 * @returns {Promise<Object>} User object if registered, empty object if not.
 */
export const getUserRegisteredByEmail = async (
  email: string
): Promise<UserWithRoles | Record<string, never>> => {
  const userExist = await prisma.users.findUnique({
    where: {
      email,
    },
    include: {
      roles: true,
    },
  });
  // email registered
  return userExist ? Promise.resolve(userExist) : Promise.resolve({});
};

/**
 * Get user role by role code.
 *
 * @param {string} code - Role code (e.g., 'ADMIN', 'USER').
 * @returns {Promise<Object|null>} User role object or null if not found.
 */
export const getUserRoleByCode = async (code: string): Promise<Role | null> => {
  const rolUser = await prisma.roles.findUnique({
    where: {
      code,
    },
  });
  return Promise.resolve(rolUser);
};
// ya no es necesario se pasa token a una tabla independiente
// /**
//  * Get user by refresh token.
//  *
//  * @param {string} refreshToken - The refresh token to search for.
//  * @returns {Promise<Object>} The user associated with the token.
//  */
// export const getUserByToken = async (refreshToken) => {
//   const user = await prisma.users.findUnique({
//     where: { refreshToken },
//     include: { roles: true }
//   })

//   return Promise.resolve(user)
// }
