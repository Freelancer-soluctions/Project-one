import { describe, it, expect } from 'vitest';
import { ENCRYPTED_FIELDS } from './encription-prisma-middleware.js';
import { SENSITIVE_FIELDS } from '../utils/prisma/prisma-query.js';

const PAYROLL_MONETARY = [
  'baseSalary',
  'extraHours',
  'deductions',
  'totalPayment',
  'bonuses',
  'imss',
  'isr',
  'infonavit',
  'otherDeductions',
];

describe('cifrado en reposo de nómina (RN-PP-005, task 3.1)', () => {
  it('encrypts every payroll monetary field under both model casings', () => {
    for (const model of ['Payroll', 'payroll']) {
      for (const field of PAYROLL_MONETARY) {
        expect(ENCRYPTED_FIELDS[model]).toContain(field);
      }
    }
  });

  it('decrypts every payroll monetary field on read (SENSITIVE_FIELDS)', () => {
    for (const field of PAYROLL_MONETARY) {
      expect(SENSITIVE_FIELDS).toContain(field);
    }
  });
});
