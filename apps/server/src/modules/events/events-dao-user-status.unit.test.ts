import { describe, it, expect, beforeEach, vi } from 'vitest';
import { prisma } from '../../config/db.js';
const mockedPrisma = vi.mocked(prisma, true);
import * as eventDao from './dao.js';
const mockedEventDao = vi.mocked(eventDao);

vi.mock('../../config/db.js', () => ({
  prisma: {
    events: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
  Prisma: {},
}));

describe('Events DAO – current user attendance status (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPrisma.events.findMany.mockResolvedValue([]);
    mockedPrisma.events.count.mockResolvedValue(0);
  });

  it('includes the authenticated user attendee row filtered by userId', async () => {
    await mockedEventDao.getAllEvents({ userId: 7 });

    const args = mockedPrisma.events.findMany.mock.calls[0]![0]!;
    expect(args.include).toMatchObject({
      eventTypes: true,
      userEventCreated: true,
      attendees: {
        where: { userId: 7 },
        select: { status: true },
        take: 1,
      },
    });
  });

  it('scopes the include to an impossible user id when no userId is provided', async () => {
    await mockedEventDao.getAllEvents({});

    const args = mockedPrisma.events.findMany.mock.calls[0]![0]!;
    expect(args.include).toMatchObject({
      attendees: {
        where: { userId: 0 },
        select: { status: true },
        take: 1,
      },
    });
  });
});
