import {
  computeUnpaidLeaveDeduction,
  type LeaveRange,
} from './leave-deduction.js';

/** Tipo de salario del empleado (enum `SalaryType` de Prisma). */
export type SalaryType = 'MONTHLY' | 'HOURLY' | 'PER_PROJECT';

export interface PayrollAmounts {
  salaryType: SalaryType;
  baseSalary: number;
  extraHours: number;
  deductions: number;
  /** Bonos: suman al bruto antes de deducir (RN-PP-003). Por defecto 0. */
  bonuses?: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Total de la nómina según el tipo de salario (RN-ST-003/004), sin permisos:
 * - MONTHLY: baseSalary + extraHours - deductions
 * - HOURLY: baseSalary (tarifa por hora) × extraHours - deductions
 * - PER_PROJECT: baseSalary - deductions (extraHours no aplica)
 *
 * Nunca es negativo y se redondea a 2 decimales.
 */
export const computePayrollTotal = ({
  salaryType,
  baseSalary,
  extraHours,
  deductions,
  bonuses = 0,
}: PayrollAmounts): number => {
  let gross: number;
  switch (salaryType) {
    case 'MONTHLY':
      gross = baseSalary + extraHours;
      break;
    case 'HOURLY':
      gross = baseSalary * extraHours;
      break;
    case 'PER_PROJECT':
      gross = baseSalary;
      break;
  }
  return Math.max(0, round2(gross + bonuses - deductions));
};

export interface NetPaymentInput extends PayrollAmounts {
  /** Periodo `YYYY-MM`. */
  period: string;
  /** Permisos no remunerados aprobados del empleado. */
  leaves: LeaveRange[];
}

/**
 * Total final = total por tipo de salario − descuento por permisos no remunerados.
 *
 * El descuento por permisos (baseSalary/30 por día) solo aplica a MONTHLY.
 * Para HOURLY la baseSalary es una tarifa por hora, no un salario mensual, así
 * que el descuento diario no tiene sentido; para PER_PROJECT el importe es fijo
 * por proyecto. Decisión v1, pendiente de confirmar.
 */
export const computeNetPayment = (
  input: NetPaymentInput
): { totalPayment: number; leaveDeduction: number } => {
  const gross = computePayrollTotal(input);
  if (input.salaryType !== 'MONTHLY') {
    return { totalPayment: gross, leaveDeduction: 0 };
  }
  const { deduction } = computeUnpaidLeaveDeduction(
    input.baseSalary,
    input.period,
    input.leaves
  );
  return {
    totalPayment: Math.max(0, round2(gross - deduction)),
    leaveDeduction: deduction,
  };
};
