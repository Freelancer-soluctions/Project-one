import * as payrollDao from './dao.js';
import type {
  CreatePayrollData,
  CreatePayrollInput,
  Payroll,
  PayrollFilters,
  PayrollPaymentStatusValue,
  PayrollServiceResult,
  UpdatePayrollInput,
} from './types.js';
import { getSafePagination } from '../../utils/pagination/pagination.js';
import { findApprovedUnpaidVacations } from '../vacation/dao.js';
import { periodBounds } from './leave-deduction.js';
import { computeNetPayment, type SalaryType } from './compute.js';
import { assertDeductionBreakdown } from './breakdown.js';
import {
  assertValidPayrollTransition,
  type PayrollPaymentStatus,
} from '../../utils/lifecycle/payroll.js';
import ClientError from '../../utils/responses&Errors/errors.js';

/** Campos que obligan a recalcular el total al actualizar. */
const TOTAL_INPUT_FIELDS = [
  'baseSalary',
  'extraHours',
  'deductions',
  'bonuses',
  'employeeId',
  'month',
  'year',
] as const;

/** Campos del desglose de deducciones (RN-PP-004). */
const BREAKDOWN_FIELDS = [
  'imss',
  'isr',
  'infonavit',
  'otherDeductions',
] as const;

/** Convierte un importe guardado/enviado a número; ausente o vacío → 0. */
const toNumber = (value: unknown): number => {
  if (value === undefined || value === null || value === '') return 0;
  return Number(value);
};

/** Convierte un importe opcional a texto para la columna cifrada; ausente → undefined. */
const toOptionalText = (value: unknown): string | undefined => {
  if (value === undefined || value === null) return undefined;
  return String(value);
};

const toPeriod = (year: number, month: number): string =>
  `${year}-${String(month).padStart(2, '0')}`;

/** Tipo de salario del empleado; 404 si no existe. */
const requireSalaryType = async (employeeId: number): Promise<SalaryType> => {
  const salaryType = await payrollDao.findEmployeeSalaryType(employeeId);
  if (!salaryType) {
    throw new ClientError('Employee not found', 404);
  }
  return salaryType as SalaryType;
};

/** Permisos no remunerados aprobados del empleado dentro del periodo. */
const loadUnpaidLeaves = (employeeId: number, period: string) => {
  const { start, end } = periodBounds(period);
  return findApprovedUnpaidVacations(employeeId, start, end);
};

/**
 * Get all payroll records with optional filters.
 *
 * @param {Object} filters - Optional filters for the query.
 * @param {number} [filters.page] - Page number for pagination.
 * @param {number} [filters.limit] - Number of items per page.
 * @param {number} [filters.employeeId] - Filter by employee ID.
 * @param {number} [filters.month] - Filter by month.
 * @param {number} [filters.year] - Filter by year.
 * @param {string} [filters.paymentStatus] - Filter by payment status.
 * @returns {Promise<Object>} Paginated list of payroll records with metadata.
 * @throws {Error} When pagination parameters are missing or invalid.
 */
export const getAllPayroll = async (
  filters: PayrollFilters
): Promise<PayrollServiceResult> => {
  const { take, skip } = getSafePagination({
    page: filters.page,
    limit: filters.limit,
  });

  if (!take || take <= 0) {
    throw new Error('Pagination is required');
  }
  return await payrollDao.getAllPayroll(filters, take, skip);
};

/**
 * Create a new payroll record. El total lo calcula el servidor (RN-ST-006) incluyendo
 * los bonos (RN-PP-003). Si hay desglose de deducciones, debe cuadrar (RN-PP-007).
 *
 * @param {Object} data - Payroll data.
 * @param {number} userId - User ID who created the payroll.
 * @returns {Promise<Object>} Created payroll record.
 * @throws {ClientError} 404 empleado inexistente; 400 HOURLY sin extraHours o desglose inconsistente.
 */
export const createPayroll = async (
  data: CreatePayrollInput,
  userId: number
): Promise<Payroll> => {
  const employeeId = Number(data.employeeId);
  const salaryType = await requireSalaryType(employeeId);

  if (
    salaryType === 'HOURLY' &&
    (data.extraHours as number | undefined) === undefined
  ) {
    throw new ClientError('extraHours is required for HOURLY employees', 400);
  }

  const deductions = Number(data.deductions);
  assertDeductionBreakdown({
    deductions,
    imss: data.imss === undefined ? undefined : Number(data.imss),
    isr: data.isr === undefined ? undefined : Number(data.isr),
    infonavit:
      data.infonavit === undefined ? undefined : Number(data.infonavit),
    otherDeductions:
      data.otherDeductions === undefined
        ? undefined
        : Number(data.otherDeductions),
  });

  const period = toPeriod(data.year, data.month);
  const leaves = await loadUnpaidLeaves(employeeId, period);
  const baseSalary = Number(data.baseSalary);
  const extraHours = toNumber(data.extraHours);
  const bonuses = toNumber(data.bonuses);
  const { totalPayment } = computeNetPayment({
    salaryType,
    baseSalary,
    extraHours,
    deductions,
    bonuses,
    period,
    leaves,
  });

  // Payload explícito: nunca se reenvía el body (el totalPayment del cliente no entra).
  const payroll: CreatePayrollData = {
    employeeId,
    month: data.month,
    year: data.year,
    baseSalary: String(baseSalary),
    extraHours: String(extraHours),
    deductions: String(deductions),
    totalPayment: String(totalPayment),
    bonuses: toOptionalText(data.bonuses),
    imss: toOptionalText(data.imss),
    isr: toOptionalText(data.isr),
    infonavit: toOptionalText(data.infonavit),
    otherDeductions: toOptionalText(data.otherDeductions),
    createdOn: new Date(),
    createdBy: userId,
  };
  return await payrollDao.createPayroll(payroll);
};

/**
 * Delete a payroll record by ID.
 *
 * @param {number} id - Payroll ID.
 * @returns {Promise<Object>} Deleted payroll record.
 */
export const deletePayrollById = async (
  id: number | string
): Promise<Payroll> => {
  return await payrollDao.deletePayrollById(Number(id));
};

/**
 * Partially update a payroll record by ID. Si cambia algún importe, empleado o
 * periodo, el total se recalcula con los valores efectivos (guardados + enviados).
 * El `totalPayment` del body se ignora (RN-ST-006). Si el desglose o deductions cambian,
 * se valida que cuadren con los valores efectivos (RN-PP-007).
 *
 * @param {number} id - Payroll ID.
 * @param {Object} data - Partial payroll data to update.
 * @param {number} userId - ID of the user performing the update.
 * @returns {Promise<Object>} Updated payroll record.
 * @throws {ClientError} 404 si la nómina o el empleado no existen; 400 si no cuadra.
 */
export const updatePayrollByIdPartial = async (
  id: number | string,
  data: UpdatePayrollInput,
  userId: number
): Promise<Payroll> => {
  // El total del cliente nunca llega a la base.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { totalPayment: _clientTotal, ...input } = data;
  const base = { ...input, updatedOn: new Date(), updatedBy: userId };

  const affectsTotal = TOTAL_INPUT_FIELDS.some((k) => input[k] !== undefined);
  const affectsBreakdown =
    input.deductions !== undefined ||
    BREAKDOWN_FIELDS.some((k) => input[k] !== undefined);
  if (!affectsTotal && !affectsBreakdown) {
    return await payrollDao.updatePayrollById(id, base);
  }

  const stored = await payrollDao.getPayrollById(Number(id));
  if (!stored) {
    throw new ClientError('Payroll not found', 404);
  }

  const effectiveOptional = (
    key: (typeof BREAKDOWN_FIELDS)[number]
  ): number | undefined => {
    const raw = input[key] ?? stored[key];
    return raw === undefined || raw === null ? undefined : Number(raw);
  };
  const effectiveDeductions = Number(input.deductions ?? stored.deductions);
  if (affectsBreakdown) {
    assertDeductionBreakdown({
      deductions: effectiveDeductions,
      imss: effectiveOptional('imss'),
      isr: effectiveOptional('isr'),
      infonavit: effectiveOptional('infonavit'),
      otherDeductions: effectiveOptional('otherDeductions'),
    });
  }

  if (!affectsTotal) {
    return await payrollDao.updatePayrollById(id, base);
  }

  const employeeId = Number(input.employeeId ?? stored.employeeId);
  const salaryType = await requireSalaryType(employeeId);
  const month = input.month ?? stored.month;
  const year = input.year ?? stored.year;
  const period = toPeriod(year, month);
  const baseSalary = Number(input.baseSalary ?? stored.baseSalary);
  const extraHours = toNumber(input.extraHours ?? stored.extraHours);
  const bonuses = toNumber(input.bonuses ?? stored.bonuses);

  const leaves = await loadUnpaidLeaves(employeeId, period);
  const { totalPayment } = computeNetPayment({
    salaryType,
    baseSalary,
    extraHours,
    deductions: effectiveDeductions,
    bonuses,
    period,
    leaves,
  });

  return await payrollDao.updatePayrollById(id, {
    ...base,
    baseSalary: String(baseSalary),
    extraHours: String(extraHours),
    deductions: String(effectiveDeductions),
    totalPayment: String(totalPayment),
  });
};

/**
 * Cambia el estado de pago de una nómina (RN-PP-001/002). Solo DRAFT→PAID y
 * DRAFT→CANCELLED; PAID y CANCELLED son terminales. Al pasar a PAID se sella `paymentDate`.
 * Repetir el estado actual no escribe nada.
 *
 * @param {number|string} id - Payroll ID.
 * @param {PayrollPaymentStatus} paymentStatus - Estado solicitado.
 * @param {number} userId - Usuario autenticado.
 * @returns {Promise<Object>} Nómina con el estado resultante.
 * @throws {ClientError} 404 si no existe; 400 si la transición no está permitida.
 */
export const transitionPayrollStatus = async (
  id: number | string,
  paymentStatus: PayrollPaymentStatusValue,
  userId: number
): Promise<Payroll> => {
  const stored = await payrollDao.getPayrollById(Number(id));
  if (!stored) {
    throw new ClientError('Payroll not found', 404);
  }

  const from = stored.paymentStatus as PayrollPaymentStatus;
  assertValidPayrollTransition(from, paymentStatus);
  if (from === paymentStatus) {
    return stored;
  }

  return await payrollDao.updatePayrollById(id, {
    paymentStatus,
    ...(paymentStatus === 'PAID' && { paymentDate: new Date() }),
    updatedOn: new Date(),
    updatedBy: userId,
  });
};
