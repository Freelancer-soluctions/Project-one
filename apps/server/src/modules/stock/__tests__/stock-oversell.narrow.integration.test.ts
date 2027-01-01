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
import { createTestStock } from '../../../../tests/narrow/factories.js';

type PrismaClient = (typeof import('../../../config/db.js'))['prisma'];
type StockDao = typeof import('../dao.js');

const databaseUrl = (inject as unknown as (key: string) => string)(
  'databaseUrl'
);

let prisma: PrismaClient;
let stockDao: StockDao;

beforeAll(async () => {
  process.env['DATABASE_URL'] = databaseUrl;
  ({ prisma } = await import('../../../config/db.js'));
  stockDao = await import('../dao.js');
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

describe('stock oversell prevention (narrow integration)', () => {
  it('20 concurrent exits for 5 units: exactly 5 succeed and final quantity is 0', async () => {
    const stock = await createTestStock(prisma, { quantity: 5, minimum: 0 });

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => stockDao.registerExit(stock.id, 1))
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(5);
    expect(rejected).toHaveLength(15);

    const final = await prisma.stock.findUnique({ where: { id: stock.id } });
    expect(final?.quantity).toBe(0);
    expect(final?.quantity).toBeGreaterThanOrEqual(0);
  });
});
