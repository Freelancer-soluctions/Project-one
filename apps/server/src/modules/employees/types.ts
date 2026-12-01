import type { Prisma } from '@prisma/client';

/** Contratos de dominio del módulo `employees` — autocontenidos (design §1-§2). */

/** Fila de `employees`. */
export type Employee = Prisma.employeesGetPayload<object>;

/** Fila del listado: `$queryRaw` (empleado + catálogos + nombres de creador/editor). */
export type EmployeeListRow = Employee & {
  position: string | null;
  department: string | null;
  userEmployeeCreatedName: string | null;
  userEmployeeUpdatedName: string | null;
  /** Nombre del usuario vinculado (null si el empleado no tiene cuenta). */
  linkedUserName: string | null;
};

/** Body de `POST /employees/:id/link` (`employeeLinkUserSchema`). */
export interface LinkEmployeeUserInput {
  userId: number;
}

/** Body de `POST /employees/:id/create-account` (`employeeCreateAccountSchema`). */
export interface CreateEmployeeAccountInput {
  password: string;
  roleId: number;
}

/** Body de `POST /employees` + autor inyectado por el controller. */
export interface CreateEmployeeInput {
  name: string;
  lastName: string;
  dni: string;
  email: string;
  phone?: string;
  address?: string;
  startDate: Date;
  /** FK a `positions` (catálogo). */
  positionId: number;
  /** FK a `departments` (catálogo). */
  departmentId: number;
  /**
   * VarChar(128) en el schema Prisma. El Joi lo valida como número: la
   * inconsistencia es preexistente y queda fuera del alcance de este change
   * (aquí manda el schema, que es la fuente de verdad del tipo).
   */
  salary: string;
  /** Tipo de salario (RN-ST-001). Por defecto MONTHLY en la base. */
  salaryType?: 'MONTHLY' | 'HOURLY' | 'PER_PROJECT';
  createdBy: number;
}

/** Body de `PATCH /employees/:id` + autor inyectado por el controller. */
export interface UpdateEmployeeInput {
  name?: string;
  lastName?: string;
  dni?: string;
  email?: string;
  phone?: string;
  address?: string;
  startDate?: Date;
  positionId?: number;
  departmentId?: number;
  /** VarChar(128) en el schema Prisma (misma inconsistencia que en la creación). */
  salary?: string;
  salaryType?: 'MONTHLY' | 'HOURLY' | 'PER_PROJECT';
  updatedBy?: number;
}

/** Filtros de `GET /employees` (`req.safeQuery`). */
export interface EmployeeFilters {
  name?: string;
  lastName?: string;
  dni?: string;
  email?: string;
  departmentId?: number;
  positionId?: number;
  /** Con cuenta vinculada (true) o sin ella (false). */
  hasAccount?: boolean;
  page?: number;
  limit?: number;
}

/** Filtros que llegan al dao (sin paginación). */
export type EmployeeDaoFilters = Omit<EmployeeFilters, 'page' | 'limit'>;

/** Datos de creación ya normalizados por el service (timestamp). */
export type CreateEmployeeData = CreateEmployeeInput & { createdOn: Date };

/** Datos de actualización ya normalizados por el service (timestamp). */
export type UpdateEmployeeData = UpdateEmployeeInput & { updatedOn: Date };

/** Resultado paginado del listado de empleados. */
export interface EmployeeServiceResult {
  dataList: EmployeeListRow[];
  total: number;
}

/** Datos mínimos públicos del usuario vinculado (nunca incluye `password`). */
export interface LinkedUserSummary {
  id: number;
  name: string;
  email: string;
}

/** Resultado de `link`/`unlink`: empleado actualizado + usuario vinculado. */
export interface EmployeeWithLinkedUser extends Employee {
  user: LinkedUserSummary | null;
}

/** Datos para crear la cuenta de acceso de un empleado (ya hasheada). */
export interface CreateEmployeeAccountData {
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
