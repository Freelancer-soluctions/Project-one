import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('./dao.js', () => ({
  getEmployeeById: vi.fn(),
  getUserIdByEmail: vi.fn(),
  getRoleById: vi.fn(),
  getActiveUserStatus: vi.fn(),
  createEmployeeUserAccountAndLink: vi.fn(),
  getLinkedUserById: vi.fn(),
  getEmployeeByUserId: vi.fn(),
  linkEmployeeUser: vi.fn(),
}));

vi.mock('../../utils/bcrypt/encrypt.js', () => ({
  encryptPassword: vi.fn().mockResolvedValue('hashed-password'),
}));

import * as employeeDao from './dao.js';
import { createEmployeeUserAccount, linkEmployeeUser } from './service.js';

describe('createEmployeeUserAccount — atomicidad (RN-EU-012)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(employeeDao.getEmployeeById).mockResolvedValue({
      id: 1,
      userId: null,
      name: 'Ana',
      lastName: 'Pérez',
      email: 'ana@example.com',
      dni: '12345678',
      phone: null,
      startDate: new Date('2020-01-01'),
    } as never);
    vi.mocked(employeeDao.getUserIdByEmail).mockResolvedValue(null);
    vi.mocked(employeeDao.getRoleById).mockResolvedValue({
      id: 2,
      code: 'C02',
    } as never);
    vi.mocked(employeeDao.getActiveUserStatus).mockResolvedValue({
      id: 1,
    } as never);
  });

  it('traduce una violación de unicidad concurrente a 409', async () => {
    vi.mocked(employeeDao.createEmployeeUserAccountAndLink).mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    );

    await expect(
      createEmployeeUserAccount(
        1,
        { password: 'Str0ngPass!123', roleId: 2 }, // gitleaks:allow
        9,
        'C03'
      )
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(employeeDao.createEmployeeUserAccountAndLink).toHaveBeenCalled();
  });
});

describe('linkEmployeeUser — atomicidad (RN-EU-003)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(employeeDao.getEmployeeById).mockResolvedValue({
      id: 1,
      userId: null,
    } as never);
    vi.mocked(employeeDao.getLinkedUserById).mockResolvedValue({
      id: 2,
      name: 'User',
      email: 'user@example.com',
    } as never);
    vi.mocked(employeeDao.getEmployeeByUserId).mockResolvedValue(null);
  });

  it('traduce una violación de unicidad concurrente a 409', async () => {
    vi.mocked(employeeDao.linkEmployeeUser).mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    );

    await expect(linkEmployeeUser(1, { userId: 2 })).rejects.toMatchObject({
      statusCode: 409,
    });

    expect(employeeDao.linkEmployeeUser).toHaveBeenCalledWith(1, 2);
  });
});
