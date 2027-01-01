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
import { createTestEvent } from '../../../../tests/narrow/factories.js';

type PrismaClient = (typeof import('../../../config/db.js'))['prisma'];
type WarehouseDao = typeof import('../dao.js');

const databaseUrl = (inject as unknown as (key: string) => string)(
  'databaseUrl'
);

let prisma: PrismaClient;
let warehouseDao: WarehouseDao;

beforeAll(async () => {
  process.env['DATABASE_URL'] = databaseUrl;
  ({ prisma } = await import('../../../config/db.js'));
  warehouseDao = await import('../dao.js');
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

describe('audit trail and FK enforcement (narrow integration)', () => {
  it('persists createdOn/updatedOn audit timestamps for warehouse', async () => {
    const createdOn = new Date('2026-01-01T00:00:00.000Z');
    const created = await warehouseDao.createWarehouse({
      name: 'Audit Warehouse',
      description: 'audit test',
      address: 'Test Street 1',
      status: 'ACTIVE',
      createdOn,
    });

    expect(created.id).toBeGreaterThan(0);
    expect(created.createdOn.toISOString()).toBe(createdOn.toISOString());

    const updatedOn = new Date('2026-01-02T00:00:00.000Z');
    const patched = await warehouseDao.patchWarehouseById(created.id, {
      status: 'INACTIVE',
      updatedOn,
    });

    expect(patched.status).toBe('INACTIVE');
    expect(patched.updatedOn?.toISOString()).toBe(updatedOn.toISOString());
  });

  it('rejects a non-existent createdBy FK with P2003 and persists nothing', async () => {
    const before = await prisma.events.count();

    await expect(
      createTestEvent(prisma, { createdBy: 999999 })
    ).rejects.toMatchObject({ code: 'P2003' });

    expect(await prisma.events.count()).toBe(before);
  });
});
