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
  capacity: 10,
  attendeeCount: 5,
  remindersEnabled: true,
  reminder24hSentAt: null,
  reminder1hSentAt: null,
  ...overrides,
});

const { transactionMock } = vi.hoisted(() => ({
  transactionMock: vi.fn((cb: (tx: unknown) => unknown) => cb({})),
}));

vi.mock('../../config/db.js', () => ({
  prisma: {
    $transaction: transactionMock,
  },
  Prisma: {},
}));

vi.mock('./dao.js', () => ({
  updateEventById: vi.fn(),
  getEventById: vi.fn(),
  restoreEventById: vi.fn(),
}));

vi.mock('./attendee/service.js', () => ({
  promoteFromWaitlist: vi.fn(),
  lockEventForUpdate: vi.fn(),
}));

vi.mock('./attendee/dao.js', () => ({
  countConfirmedAttendees: vi.fn().mockResolvedValue(5),
  findEventById: vi.fn(),
  findEarliestWaitlist: vi.fn(),
  lockEventForUpdate: vi.fn(),
}));

import * as eventService from './service.js';
import * as eventDao from './dao.js';
import * as attendeeService from './attendee/service.js';
import * as attendeeDao from './attendee/dao.js';
const mockedEventDao = vi.mocked(eventDao);
const mockedAttendeeService = vi.mocked(attendeeService);
const mockedAttendeeDao = vi.mocked(attendeeDao);

describe('Events Service – capacity edit validation and promotion (Unit, 6.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEventDao.getEventById.mockResolvedValue(eventRow());
    mockedEventDao.updateEventById.mockResolvedValue(eventRow());
    mockedAttendeeService.promoteFromWaitlist.mockResolvedValue(null);
    mockedAttendeeDao.countConfirmedAttendees.mockResolvedValue(5);
  });

  it('rejects capacity below current attendeeCount (400) without persisting', async () => {
    await expect(
      eventService.updateEventById(1, { capacity: 3 })
    ).rejects.toThrow('capacity cannot be lower than current attendeeCount');

    expect(mockedEventDao.updateEventById).not.toHaveBeenCalled();
    expect(mockedAttendeeService.promoteFromWaitlist).not.toHaveBeenCalled();
  });

  it('allows capacity equal to attendeeCount', async () => {
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({ capacity: 5, attendeeCount: 5 })
    );

    const result = await eventService.updateEventById(1, { capacity: 5 });

    expect(result?.capacity).toBe(5);
    expect(mockedEventDao.updateEventById).toHaveBeenCalledTimes(1);
  });

  it('does not promote when capacity decreases but stays above attendeeCount', async () => {
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({ capacity: 7, attendeeCount: 5 })
    );

    await eventService.updateEventById(1, { capacity: 7 });

    expect(mockedAttendeeService.promoteFromWaitlist).not.toHaveBeenCalled();
  });

  it('promotes waitlisted attendees FIFO until capacity is filled', async () => {
    // capacity 6 → 8 with attendeeCount 5: two seats freed, only two waitlisted.
    mockedEventDao.getEventById.mockResolvedValue(
      eventRow({ capacity: 6, attendeeCount: 5 })
    );
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({ capacity: 8, attendeeCount: 5 })
    );
    mockedAttendeeService.promoteFromWaitlist
      .mockResolvedValueOnce(eventRow() as never)
      .mockResolvedValueOnce(eventRow() as never)
      .mockResolvedValueOnce(null);

    await eventService.updateEventById(1, { capacity: 8 });

    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(mockedAttendeeService.promoteFromWaitlist).toHaveBeenCalledTimes(3);
  });

  it('stops promoting as soon as the new capacity is reached', async () => {
    mockedEventDao.getEventById.mockResolvedValue(
      eventRow({ capacity: 6, attendeeCount: 5 })
    );
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({ capacity: 7, attendeeCount: 5 })
    );
    mockedAttendeeService.promoteFromWaitlist.mockResolvedValue(
      eventRow() as never
    );

    await eventService.updateEventById(1, { capacity: 7 });

    expect(mockedAttendeeService.promoteFromWaitlist).toHaveBeenCalledTimes(2);
  });

  it('promotes the whole waitlist when capacity becomes unlimited (0)', async () => {
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({ capacity: 0, attendeeCount: 5 })
    );
    mockedAttendeeService.promoteFromWaitlist
      .mockResolvedValueOnce(eventRow() as never)
      .mockResolvedValueOnce(eventRow() as never)
      .mockResolvedValueOnce(null);

    await eventService.updateEventById(1, { capacity: 0 });

    expect(mockedAttendeeService.promoteFromWaitlist).toHaveBeenCalledTimes(3);
  });

  it('returns null when the event does not exist', async () => {
    mockedEventDao.getEventById.mockResolvedValue(null);

    const result = await eventService.updateEventById(1, { capacity: 8 });

    expect(result).toBeNull();
    expect(mockedEventDao.updateEventById).not.toHaveBeenCalled();
  });
});
