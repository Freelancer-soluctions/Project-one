import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { events } from '@prisma/client';

const eventRow = (overrides: Partial<events> = {}): events => ({
  id: 1,
  title: 'Test Event',
  description: 'Test description',
  speaker: null,
  startTime: new Date('1970-01-01T14:30:00.000Z'),
  endTime: new Date('1970-01-01T16:45:00.000Z'),
  eventDate: new Date('2026-01-01T00:00:00.000Z'),
  modality: 'IN_PERSON',
  meetingUrl: null,
  location: null,
  createdBy: 1,
  createdOn: new Date('2024-01-01T00:00:00.000Z'),
  updatedOn: null,
  updatedBy: null,
  deletedAt: null,
  deletedBy: null,
  eventTypeId: 1,
  capacity: 10,
  attendeeCount: 0,
  remindersEnabled: true,
  reminder24hSentAt: null,
  reminder1hSentAt: null,
  ...overrides,
});

vi.mock('../../config/db.js', () => ({
  prisma: {},
  Prisma: {},
}));

vi.mock('./dao.js', () => ({
  restoreEventById: vi.fn(),
  getAllEvents: vi.fn(),
  updateEventById: vi.fn(),
  softDeleteEventById: vi.fn(),
}));

import * as eventDao from './dao.js';
import * as eventService from './service.js';
const mockedEventDao = vi.mocked(eventDao);

describe('Events Service – restoreEventById (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls dao.restoreEventById with id and userId and formats times', async () => {
    mockedEventDao.restoreEventById.mockResolvedValue(
      eventRow({ id: 5, deletedAt: null, deletedBy: null })
    );

    const result = await eventService.restoreEventById(5, 7);

    expect(mockedEventDao.restoreEventById).toHaveBeenCalledWith(5, 7);
    expect(result).toMatchObject({
      id: 5,
      startTime: '14:30',
      endTime: '16:45',
      deletedAt: null,
      deletedBy: null,
    });
  });

  it('returns null when the event does not exist', async () => {
    mockedEventDao.restoreEventById.mockResolvedValue(null);

    const result = await eventService.restoreEventById(999, 7);

    expect(result).toBeNull();
  });
});
