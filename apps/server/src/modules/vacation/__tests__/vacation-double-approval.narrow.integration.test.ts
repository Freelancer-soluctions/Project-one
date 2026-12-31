import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from 'vitest';
import { resetTables } from '../../../../tests/narrow/resetTables.js';
import { createTestVacation } from '../../../../tests/narrow/factories.js';

type PrismaClient = (typeof import('../../../config/db.js'))['prisma'];
type VacationDao = typeof import('../dao.js');

const databaseUrl = (inject as unknown as (key: string) => string)(
  'databaseUrl'
);

let prisma: PrismaClient;
let vacationDao: VacationDao;

beforeAll(async () => {
  process.env['DATABASE_URL'] = databaseUrl;
  ({ prisma } = await import('../../../config/db.js'));
  vacationDao = await import('../dao.js');
});

beforeEach(async () => {
  await resetTables(prisma);
});

afterAll(async () => {
  if (prisma) {
    await resetTables(prisma);
    await prisma.$disconnect();
  }
});

describe('vacation double-approval prevention (narrow integration)', () => {
  it('2 concurrent approvals: exactly 1 succeeds and the other fails', async () => {
    const vacation = await createTestVacation(prisma, {
      status: 'PENDING',
      startDate: new Date('2026-03-02T00:00:00.000Z'),
      endDate: new Date('2026-03-04T00:00:00.000Z'),
    });

    await prisma.vacationBalance.create({
      data: {
        employeeId: vacation.employeeId,
        year: 2026,
        accrued: 10,
        used: 0,
        remaining: 10,
        createdOn: new Date(),
      },
    });

    const approve = () =>
      vacationDao.updateVacationWithBalance(vacation.id, {
        status: 'APPROVED',
        approvedBy: 1,
        approvedAt: new Date(),
        updatedBy: 1,
        updatedOn: new Date(),
      } as never);

    const results = await Promise.allSettled([approve(), approve()]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const final = await prisma.vacation.findUnique({
      where: { id: vacation.id },
    });
    expect(final?.status).toBe('APPROVED');

    const balance = await prisma.vacationBalance.findUnique({
      where: {
        employeeId_year: { employeeId: vacation.employeeId, year: 2026 },
      },
    });
    // 3 días (2, 3 y 4 de marzo) descontados exactamente una vez.
    expect(Number(balance?.used)).toBe(3);
    expect(Number(balance?.remaining)).toBe(7);
  });
});
