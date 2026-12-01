import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./dao.js', () => ({
  createPayroll: vi.fn(),
  getAllPayroll: vi.fn(),
  updatePayrollById: vi.fn(),
  deletePayrollById: vi.fn(),
  getPayrollById: vi.fn(),
  findEmployeeSalaryType: vi.fn(),
}));

vi.mock('../vacation/dao.js', () => ({
  findApprovedUnpaidVacations: vi.fn(),
}));

import * as payrollDao from './dao.js';
import * as vacationDao from '../vacation/dao.js';
import {
  createPayroll,
  updatePayrollByIdPartial,
  transitionPayrollStatus,
} from './service.js';

const feb2026Leave = [
  {
    startDate: new Date('2026-02-01T00:00:00Z'),
    endDate: new Date('2026-02-03T00:00:00Z'),
  },
];

const createInput = (overrides: Record<string, unknown> = {}) =>
  ({
    employeeId: 1,
    month: 2,
    year: 2026,
    baseSalary: 3000,
    extraHours: 0,
    deductions: 0,
    totalPayment: 1,
    ...overrides,
  }) as never;

describe('createPayroll — total calculado por el servidor (RN-ST-003/004/006)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(payrollDao.createPayroll).mockResolvedValue({} as never);
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue('MONTHLY');
    vi.mocked(vacationDao.findApprovedUnpaidVacations).mockResolvedValue(
      [] as never
    );
  });

  it('MONTHLY: baseSalary + extraHours - deductions; the client totalPayment is ignored', async () => {
    await createPayroll(
      createInput({
        baseSalary: 3000,
        extraHours: 100,
        deductions: 200,
        totalPayment: 999999,
      }),
      9
    );

    expect(payrollDao.createPayroll).toHaveBeenCalledWith(
      expect.objectContaining({ totalPayment: '2900' })
    );
  });

  it('MONTHLY subtracts approved unpaid leave of the period', async () => {
    vi.mocked(vacationDao.findApprovedUnpaidVacations).mockResolvedValue(
      feb2026Leave as never
    );

    await createPayroll(createInput(), 9);

    expect(vacationDao.findApprovedUnpaidVacations).toHaveBeenCalledWith(
      1,
      new Date('2026-02-01T00:00:00.000Z'),
      new Date('2026-02-28T00:00:00.000Z')
    );
    expect(payrollDao.createPayroll).toHaveBeenCalledWith(
      expect.objectContaining({ totalPayment: '2700' })
    );
  });

  it('HOURLY: baseSalary (rate) × extraHours - deductions, and extraHours is required', async () => {
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue('HOURLY');

    await createPayroll(createInput({ baseSalary: 5, extraHours: 10 }), 9);

    expect(payrollDao.createPayroll).toHaveBeenCalledWith(
      expect.objectContaining({ totalPayment: '50' })
    );
  });

  it('HOURLY without extraHours is rejected with 400', async () => {
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue('HOURLY');

    await expect(
      createPayroll(createInput({ baseSalary: 5, extraHours: undefined }), 9)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(payrollDao.createPayroll).not.toHaveBeenCalled();
  });

  it('HOURLY with null extraHours is rejected with 400', async () => {
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue('HOURLY');

    await expect(
      createPayroll(createInput({ baseSalary: 5, extraHours: null }), 9)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(payrollDao.createPayroll).not.toHaveBeenCalled();
  });

  it('PER_PROJECT: baseSalary - deductions, extraHours ignored', async () => {
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue(
      'PER_PROJECT'
    );

    await createPayroll(
      createInput({ baseSalary: 1500, extraHours: 40, deductions: 100 }),
      9
    );

    expect(payrollDao.createPayroll).toHaveBeenCalledWith(
      expect.objectContaining({ totalPayment: '1400' })
    );
  });

  it('an employee that does not exist is rejected with 404', async () => {
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue(null);

    await expect(createPayroll(createInput(), 9)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(payrollDao.createPayroll).not.toHaveBeenCalled();
  });
});

describe('updatePayrollByIdPartial — recálculo desde los valores guardados', () => {
  const stored = {
    id: 7,
    employeeId: 1,
    month: 2,
    year: 2026,
    baseSalary: '3000',
    extraHours: '0',
    deductions: '0',
    totalPayment: '2700',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue(stored as never);
    vi.mocked(payrollDao.updatePayrollById).mockResolvedValue({} as never);
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue('MONTHLY');
    vi.mocked(vacationDao.findApprovedUnpaidVacations).mockResolvedValue(
      feb2026Leave as never
    );
  });

  it('changing extraHours recalculates from the stored values and the unpaid leave', async () => {
    await updatePayrollByIdPartial(7, { extraHours: 100 } as never, 9);

    expect(payrollDao.updatePayrollById).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ totalPayment: '2800' })
    );
  });

  it('a client totalPayment in the body is ignored', async () => {
    await updatePayrollByIdPartial(7, { totalPayment: 1 } as never, 9);

    expect(payrollDao.getPayrollById).not.toHaveBeenCalled();
    const arg = vi.mocked(payrollDao.updatePayrollById).mock
      .calls[0]?.[1] as Record<string, unknown>;
    expect(arg).not.toHaveProperty('totalPayment');
  });

  it('changing the period recalculates the unpaid leave for the new period', async () => {
    await updatePayrollByIdPartial(7, { month: 3 } as never, 9);

    expect(vacationDao.findApprovedUnpaidVacations).toHaveBeenCalledWith(
      1,
      new Date('2026-03-01T00:00:00.000Z'),
      new Date('2026-03-31T00:00:00.000Z')
    );
  });

  it('an update that touches neither amounts nor period does not recalculate', async () => {
    await updatePayrollByIdPartial(7, { deductions: undefined } as never, 9);

    expect(payrollDao.getPayrollById).not.toHaveBeenCalled();
  });

  it('a missing payroll record is rejected with 404', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue(null);

    await expect(
      updatePayrollByIdPartial(7, { extraHours: 1 } as never, 9)
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe('bonos y desglose en el service (RN-PP-003/004/007)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(payrollDao.createPayroll).mockResolvedValue({} as never);
    vi.mocked(payrollDao.findEmployeeSalaryType).mockResolvedValue('MONTHLY');
    vi.mocked(vacationDao.findApprovedUnpaidVacations).mockResolvedValue(
      [] as never
    );
  });

  it('persists bonuses and the breakdown as strings and adds bonuses to totalPayment', async () => {
    await createPayroll(
      createInput({ bonuses: 500, deductions: 50, imss: 30, isr: 20 }),
      9
    );

    expect(payrollDao.createPayroll).toHaveBeenCalledWith(
      expect.objectContaining({
        bonuses: '500',
        imss: '30',
        isr: '20',
        totalPayment: '3450',
      })
    );
  });

  it('rejects an inconsistent breakdown on create with 400 and writes nothing', async () => {
    await expect(
      createPayroll(createInput({ deductions: 100, imss: 30, isr: 20 }), 9)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(payrollDao.createPayroll).not.toHaveBeenCalled();
  });

  it('recalculates totalPayment when bonuses change on update (stored record without bonuses = 0)', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue({
      id: 7,
      employeeId: 1,
      month: 2,
      year: 2026,
      baseSalary: '3000',
      extraHours: '0',
      deductions: '0',
      totalPayment: '2700',
    } as never);
    vi.mocked(payrollDao.updatePayrollById).mockResolvedValue({} as never);
    vi.mocked(vacationDao.findApprovedUnpaidVacations).mockResolvedValue(
      feb2026Leave as never
    );

    await updatePayrollByIdPartial(7, { bonuses: '200' } as never, 9);

    expect(payrollDao.updatePayrollById).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ totalPayment: '2900' })
    );
  });

  it('rejects an update whose breakdown does not match the effective deductions (400)', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue({
      id: 7,
      employeeId: 1,
      month: 2,
      year: 2026,
      baseSalary: '3000',
      extraHours: '0',
      deductions: '0',
      totalPayment: '3000',
    } as never);

    await expect(
      updatePayrollByIdPartial(7, { imss: '10' } as never, 9)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(payrollDao.updatePayrollById).not.toHaveBeenCalled();
  });
});

describe('transición de estado de pago (RN-PP-001/002)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(payrollDao.updatePayrollById).mockResolvedValue({} as never);
  });

  it('DRAFT → PAID sets paymentStatus=PAID and stamps paymentDate', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue({
      id: 7,
      paymentStatus: 'DRAFT',
    } as never);

    await transitionPayrollStatus(7, 'PAID', 9);

    const arg = vi.mocked(payrollDao.updatePayrollById).mock
      .calls[0]?.[1] as Record<string, unknown>;
    expect(arg['paymentStatus']).toBe('PAID');
    expect(arg['paymentDate']).toBeInstanceOf(Date);
    expect(arg['updatedBy']).toBe(9);
  });

  it('DRAFT → CANCELLED leaves paymentDate unset', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue({
      id: 7,
      paymentStatus: 'DRAFT',
    } as never);

    await transitionPayrollStatus(7, 'CANCELLED', 9);

    const arg = vi.mocked(payrollDao.updatePayrollById).mock
      .calls[0]?.[1] as Record<string, unknown>;
    expect(arg['paymentStatus']).toBe('CANCELLED');
    expect(arg['paymentDate']).toBeUndefined();
  });

  it('PAID → CANCELLED is rejected with 400 and nothing is written', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue({
      id: 7,
      paymentStatus: 'PAID',
    } as never);

    await expect(
      transitionPayrollStatus(7, 'CANCELLED', 9)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(payrollDao.updatePayrollById).not.toHaveBeenCalled();
  });

  it('re-sending the current status is an idempotent no-op (no second write)', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue({
      id: 7,
      paymentStatus: 'PAID',
    } as never);

    await transitionPayrollStatus(7, 'PAID', 9);

    expect(payrollDao.updatePayrollById).not.toHaveBeenCalled();
  });

  it('a missing payroll is rejected with 404', async () => {
    vi.mocked(payrollDao.getPayrollById).mockResolvedValue(null);

    await expect(transitionPayrollStatus(99, 'PAID', 9)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
