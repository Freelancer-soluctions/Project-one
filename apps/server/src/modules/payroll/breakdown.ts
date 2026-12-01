import ClientError from '../../utils/responses&Errors/errors.js';

export interface DeductionBreakdown {
  deductions: number;
  imss?: number | undefined;
  isr?: number | undefined;
  infonavit?: number | undefined;
  otherDeductions?: number | undefined;
}

const TOLERANCE = 0.005;

/**
 * Devuelve la suma del desglose si NO cuadra con `deductions`; null si cuadra o si no
 * hay desglose (compatibilidad con nóminas anteriores, D5). Lo usan el Joi y el service.
 */
export const breakdownMismatch = (input: DeductionBreakdown): number | null => {
  const parts = [input.imss, input.isr, input.infonavit, input.otherDeductions];
  if (parts.every((v) => v === undefined || v === null)) return null;

  const sum = parts.reduce<number>((acc, v) => acc + (v ?? 0), 0);
  return Math.abs(sum - input.deductions) > TOLERANCE ? sum : null;
};

/**
 * Si se envía algún campo del desglose, `deductions` debe ser exactamente la suma
 * de imss + isr + infonavit + otherDeductions (RN-PP-007).
 *
 * @throws {ClientError} 400 si el total no cuadra con el desglose.
 */
export const assertDeductionBreakdown = (input: DeductionBreakdown): void => {
  const sum = breakdownMismatch(input);
  if (sum !== null) {
    throw new ClientError(
      `deductions must equal the sum of the breakdown (imss + isr + infonavit + otherDeductions = ${Math.round(sum * 100) / 100})`,
      400
    );
  }
};
