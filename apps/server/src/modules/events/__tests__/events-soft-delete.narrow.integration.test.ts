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
type EventsDao = typeof import('../dao.js');

const databaseUrl = (inject as unknown as (key: string) => string)(
  'databaseUrl'
);

let prisma: PrismaClient;
let eventsDao: EventsDao;

beforeAll(async () => {
  process.env['DATABASE_URL'] = databaseUrl;
  ({ prisma } = await import('../../../config/db.js'));
  eventsDao = await import('../dao.js');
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

describe('events soft-delete state machine (narrow integration)', () => {
  it('returns not-found for a non-existent event', async () => {
    const result = await eventsDao.softDeleteEventById(999999, 1);
    expect(result).toEqual({ status: 'not-found' });
  });

  it('marks an active event as deleted and sets deletedAt', async () => {
    const event = await createTestEvent(prisma);

    const result = await eventsDao.softDeleteEventById(event.id, 1);
    expect(result.status).toBe('deleted');

    const persisted = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(persisted?.deletedAt).not.toBeNull();
    expect(persisted?.deletedBy).toBe(1);
  });

  it('returns already-deleted when the event is soft-deleted twice', async () => {
    const event = await createTestEvent(prisma);

    const first = await eventsDao.softDeleteEventById(event.id, 1);
    expect(first.status).toBe('deleted');

    const second = await eventsDao.softDeleteEventById(event.id, 1);
    expect(second).toEqual({ status: 'already-deleted' });
  });
});
