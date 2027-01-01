import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/db.js';
const mockedPrisma = vi.mocked(prisma, true);
import * as eventDao from './dao.js';

vi.mock('../../config/db.js', () => ({
  prisma: {
    events: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
  Prisma: {},
}));

const andOf = (where: Prisma.eventsWhereInput) =>
  Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];

describe('Events DAO – status filter respects BUSINESS_TIMEZONE (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPrisma.events.findMany.mockResolvedValue([]);
    mockedPrisma.events.count.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('derives today boundaries from the business timezone, not server UTC', async () => {
    vi.useFakeTimers();
    // 2026-06-15T02:00Z is 2026-06-14 21:00 in America/Bogota (UTC-5).
    vi.setSystemTime(new Date('2026-06-15T02:00:00.000Z'));
    vi.stubEnv('BUSINESS_TIMEZONE', 'America/Bogota');

    await eventDao.getAllEvents({ status: 'upcoming' });

    const whereArg = mockedPrisma.events.findMany.mock.calls[0]![0]!
      .where as Prisma.eventsWhereInput;
    const statusCondition = andOf(whereArg).find((c) => c.OR) as {
      OR: Array<Record<string, unknown>>;
    };

    // 'today' is 2026-06-14 in Bogota → end-of-day calendar date is 2026-06-14.
    expect(statusCondition.OR[0]).toEqual({
      eventDate: { gt: new Date('2026-06-14T23:59:59.999Z') },
    });
    // Current time-of-day in Bogota is 21:00.
    expect(statusCondition.OR[1]).toEqual({
      AND: [
        {
          eventDate: {
            gte: new Date('2026-06-14T00:00:00.000Z'),
            lte: new Date('2026-06-14T23:59:59.999Z'),
          },
        },
        { endTime: { gt: new Date('1970-01-01T21:00:00.000Z') } },
      ],
    });
  });
});
