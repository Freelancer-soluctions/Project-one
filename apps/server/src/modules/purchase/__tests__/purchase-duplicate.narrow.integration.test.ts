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
import {
  createTestProduct,
  createTestProvider,
} from '../../../../tests/narrow/factories.js';

type PrismaClient = (typeof import('../../../config/db.js'))['prisma'];
type PurchaseDao = typeof import('../dao.js');

const databaseUrl = (inject as unknown as (key: string) => string)(
  'databaseUrl'
);

let prisma: PrismaClient;
let purchaseDao: PurchaseDao;

beforeAll(async () => {
  process.env['DATABASE_URL'] = databaseUrl;
  ({ prisma } = await import('../../../config/db.js'));
  purchaseDao = await import('../dao.js');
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

describe('purchase uniqueness under concurrency (narrow integration)', () => {
  it('2 concurrent creates with the same providerId + invoiceNumber: 1 success and 1 P2002', async () => {
    const provider = await createTestProvider(prisma);
    const product = await createTestProduct(prisma);

    const payload = {
      providerId: provider.id,
      total: 10,
      createdBy: 1,
      createdOn: new Date(),
      invoiceNumber: 'INV-RACE-001',
      details: [{ productId: product.id, quantity: 1, price: 10 }],
    };

    const results = await Promise.allSettled([
      purchaseDao.createPurchase(payload),
      purchaseDao.createPurchase(payload),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const reason = (rejected[0] as PromiseRejectedResult).reason as {
      code?: string;
    };
    expect(reason.code).toBe('P2002');

    const count = await prisma.purchase.count({
      where: {
        providerId: provider.id,
        invoiceNumber: 'INV-RACE-001',
      },
    });
    expect(count).toBe(1);
  });
});
