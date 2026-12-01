import ClientError from '../responses&Errors/errors.js';

/**
 * Ciclo de pago de la nómina (capability `payroll-payment-tracking`,
 * RN-PP-001/002). Mismo patrón que `sale`/`purchase` (salePurchase.ts).
 */

export const PAYROLL_PAYMENT_STATUSES = ['DRAFT', 'PAID', 'CANCELLED'] as const;

export type PayrollPaymentStatus = (typeof PAYROLL_PAYMENT_STATUSES)[number];

/**
 * DRAFT se puede pagar o cancelar. PAID y CANCELLED son terminales.
 */
const ALLOWED_TRANSITIONS: Record<
  PayrollPaymentStatus,
  readonly PayrollPaymentStatus[]
> = {
  DRAFT: ['PAID', 'CANCELLED'],
  PAID: [],
  CANCELLED: [],
};

/**
 * Valida una transición de pago. Repetir el estado actual es un no-op idempotente
 * (no sella la fecha de pago dos veces).
 *
 * @param {PayrollPaymentStatus} from - Estado persistido.
 * @param {PayrollPaymentStatus} to - Estado solicitado.
 * @throws {ClientError} 400 si la transición no está permitida.
 */
export const assertValidPayrollTransition = (
  from: PayrollPaymentStatus,
  to: PayrollPaymentStatus
): void => {
  if (from === to) return;
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw new ClientError(
      `Invalid payroll status transition from ${from} to ${to}`,
      400
    );
  }
};
