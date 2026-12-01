import type { Prisma } from '@prisma/client';

/** Contratos del módulo `payroll` — autocontenidos (design §1-§2). */

/** Fila de `payroll`. */
export type Payroll = Prisma.payrollGetPayload<object>;

/** Fila del listado: `$queryRaw` (nómina + nombre del empleado y de los autores). */
export type PayrollListRow = Payroll & {
  employeeName: string | null;
  employeeLastName: string | null;
  userPayrollCreatedName: string | null;
  userPayrollUpdatedName: string | null;
};

/** Estado de pago (enum `payrollStatus`). */
export type PayrollPaymentStatusValue = 'DRAFT' | 'PAID' | 'CANCELLED';

/**
 * Montos opcionales de la nómina (cifrados en reposo). Se aceptan como número o
 * texto porque el service los normaliza con `String(...)` (VarChar(128)).
 */
export interface PayrollExtraAmounts {
  bonuses?: number | string | undefined;
  imss?: number | string | undefined;
  isr?: number | string | undefined;
  infonavit?: number | string | undefined;
  otherDeductions?: number | string | undefined;
}

/** Body de `POST /payroll`. `totalPayment` se acepta pero el servidor lo recalcula. */
export interface CreatePayrollInput extends PayrollExtraAmounts {
  employeeId: number;
  /** Columna Int del schema. */
  month: number;
  /** Columna Int del schema. */
  year: number;
  baseSalary: number | string;
  extraHours?: number | string | undefined;
  deductions: number | string;
  totalPayment?: number | string | undefined;
}

/**
 * Body de `PATCH /payroll/:id`. Los importes se declaran `string` porque el dao
 * los escribe tal cual en columnas VarChar(128) (mismo criterio que el schema).
 * El estado de pago NO es editable aquí: va por `PATCH /payroll/:id/status`.
 */
export interface UpdatePayrollInput {
  employeeId?: number;
  month?: number;
  year?: number;
  baseSalary?: string;
  extraHours?: string;
  deductions?: string;
  totalPayment?: string;
  bonuses?: string;
  imss?: string;
  isr?: string;
  infonavit?: string;
  otherDeductions?: string;
  /** Autor inyectado por el controller. */
  updatedBy?: number;
}

/** Filtros de `GET /payroll` (`req.safeQuery`). */
export interface PayrollFilters {
  employeeId?: number;
  month?: number;
  year?: number;
  paymentStatus?: PayrollPaymentStatusValue;
  page?: number;
  limit?: number;
}

/** Subconjunto de filtros que llega al dao (sin paginación). */
export type PayrollDaoFilters = Pick<
  PayrollFilters,
  'employeeId' | 'month' | 'year' | 'paymentStatus'
>;

/** Datos de creación ya normalizados por el service (importes + timestamps). */
export interface CreatePayrollData {
  employeeId: number;
  month: number;
  year: number;
  baseSalary: string;
  extraHours: string;
  deductions: string;
  totalPayment: string;
  bonuses?: string | undefined;
  imss?: string | undefined;
  isr?: string | undefined;
  infonavit?: string | undefined;
  otherDeductions?: string | undefined;
  createdOn: Date;
  createdBy: number;
}

/** Datos de actualización ya normalizados por el service (timestamp + autor). */
export type UpdatePayrollData = UpdatePayrollInput & {
  updatedOn?: Date;
  paymentStatus?: PayrollPaymentStatusValue;
  paymentDate?: Date | null;
};

/** Resultado paginado del listado de nóminas. */
export interface PayrollServiceResult {
  dataList: PayrollListRow[];
  total: number;
}
