/**
 * Integración estrecha (Stage 2, change `ci-stage2-narrow-integration`).
 *
 * Un único punto de integración: el DAO de `warehouse` contra un PostgreSQL
 * real (Testcontainers). No compila, no levanta la app ni usa la imagen del
 * Stage 3; opera directamente sobre `src/`.
 */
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

type WarehouseDao = typeof import('../dao.js');
type PrismaClient = (typeof import('../../../config/db.js'))['prisma'];

const databaseUrl = (inject as unknown as (key: string) => string)(
  'databaseUrl'
);

let prisma: PrismaClient;
let warehouseDao: WarehouseDao;

beforeAll(async () => {
  // Asignar ANTES de importar `config/db.ts`: PrismaClient lee DATABASE_URL en
  // el constructor del módulo.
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

describe('warehouse DAO (narrow integration)', () => {
  it('persiste, lista, actualiza y elimina contra PostgreSQL real', async () => {
    const created = await warehouseDao.createWarehouse({
      name: 'Narrow Test Warehouse',
      description: 'Ephemeral container',
      address: 'Test Street 1',
      status: 'ACTIVE',
      createdOn: new Date('2026-01-01T00:00:00.000Z'),
    });

    expect(created.id).toBeGreaterThan(0);
    expect(created.name).toBe('Narrow Test Warehouse');

    const page = await warehouseDao.getAllWarehouses(
      undefined,
      undefined,
      10,
      0
    );
    expect(page.total).toBe(1);
    expect(page.dataList.map((row) => row.id)).toEqual([created.id]);

    const patched = await warehouseDao.patchWarehouseById(created.id, {
      status: 'INACTIVE',
      updatedOn: new Date('2026-01-02T00:00:00.000Z'),
    });
    expect(patched.status).toBe('INACTIVE');

    const deleted = await warehouseDao.deleteWarehouse({ id: created.id });
    expect(deleted.id).toBe(created.id);
    expect(await prisma.warehouse.count()).toBe(0);
  });
});
