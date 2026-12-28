import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { events } from '@prisma/client';

const eventRow = (overrides: Partial<events> = {}): events => ({
  id: 1,
  title: 'Test Event',
  description: 'Test description',
  speaker: null,
  startTime: new Date(Date.UTC(1970, 0, 1, 10, 0)),
  endTime: new Date(Date.UTC(1970, 0, 1, 11, 0)),
  eventDate: new Date('2099-01-01T00:00:00.000Z'),
  modality: 'IN_PERSON',
  meetingUrl: null,
  location: 'Room',
  createdBy: 1,
  createdOn: new Date('2026-01-01T00:00:00.000Z'),
  updatedOn: null,
  updatedBy: null,
  deletedAt: null,
  deletedBy: null,
  eventTypeId: 1,
  capacity: 0,
  attendeeCount: 0,
  remindersEnabled: true,
  reminder24hSentAt: null,
  reminder1hSentAt: null,
  ...overrides,
});

vi.mock('../../config/db.js', () => ({
  prisma: {
    events: {
      update: vi.fn(),
    },
  },
  Prisma: {},
}));

import { prisma } from '../../config/db.js';
const mockedPrisma = vi.mocked(prisma, true);
import * as eventDao from './dao.js';

describe('Events DAO – update type (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPrisma.events.update.mockResolvedValue(eventRow());
  });

  it('connects eventTypes when foreignKeys.type is defined', async () => {
    await eventDao.updateEventById({ title: 'New' }, { type: 5 }, { id: 1 });

    const call = mockedPrisma.events.update.mock.calls[0]![0]!;
    expect(call.data).toMatchObject({
      title: 'New',
      eventTypes: { connect: { id: 5 } },
    });
    expect((call.data as Record<string, unknown>)['type']).toBeUndefined();
  });

  it('does not connect eventTypes when foreignKeys.type is undefined', async () => {
    await eventDao.updateEventById({ title: 'New' }, {}, { id: 1 });

    const call = mockedPrisma.events.update.mock.calls[0]![0]!;
    expect(call.data).not.toHaveProperty('eventTypes');
  });

  it('connects userEventUpdated for updatedBy and strips the raw FK from data', async () => {
    await eventDao.updateEventById(
      { title: 'New', updatedBy: 7 },
      {},
      { id: 1 }
    );

    const call = mockedPrisma.events.update.mock.calls[0]![0]!;
    expect(call.data).toMatchObject({
      title: 'New',
      userEventUpdated: { connect: { id: 7 } },
    });
    expect(call.data).not.toHaveProperty('updatedBy');
  });
});
