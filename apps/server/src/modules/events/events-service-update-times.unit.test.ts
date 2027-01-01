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
  updateEventById: vi.fn(),
  getEventById: vi.fn(),
  restoreEventById: vi.fn(),
}));

import * as eventService from './service.js';
import * as eventDao from './dao.js';
const mockedEventDao = vi.mocked(eventDao);

describe('Events Service – partial PATCH time cross-validation (Unit, 6.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEventDao.getEventById.mockResolvedValue(eventRow());
    mockedEventDao.updateEventById.mockResolvedValue(eventRow());
  });

  it('rejects PATCH startTime later than or equal to the persisted endTime', async () => {
    await expect(
      eventService.updateEventById(1, { startTime: '12:00' })
    ).rejects.toThrow('startTime must be earlier than endTime');

    expect(mockedEventDao.updateEventById).not.toHaveBeenCalled();
  });

  it('rejects PATCH endTime earlier than or equal to the persisted startTime', async () => {
    await expect(
      eventService.updateEventById(1, { endTime: '09:00' })
    ).rejects.toThrow('startTime must be earlier than endTime');

    expect(mockedEventDao.updateEventById).not.toHaveBeenCalled();
  });

  it('rejects PATCH startTime equal to the persisted endTime', async () => {
    await expect(
      eventService.updateEventById(1, { startTime: '11:00' })
    ).rejects.toThrow('startTime must be earlier than endTime');
  });

  it('accepts PATCH startTime earlier than the persisted endTime', async () => {
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({
        startTime: new Date(Date.UTC(1970, 0, 1, 9, 0)),
      })
    );

    const result = await eventService.updateEventById(1, {
      startTime: '09:00',
    });

    const [data] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(data.startTime).toEqual(new Date(Date.UTC(1970, 0, 1, 9, 0)));
    expect(result?.startTime).toBe('09:00');
  });

  it('accepts PATCH endTime later than the persisted startTime', async () => {
    mockedEventDao.updateEventById.mockResolvedValue(
      eventRow({
        endTime: new Date(Date.UTC(1970, 0, 1, 12, 0)),
      })
    );

    const result = await eventService.updateEventById(1, { endTime: '12:00' });

    expect(result?.endTime).toBe('12:00');
  });

  it('returns null when the event does not exist', async () => {
    mockedEventDao.getEventById.mockResolvedValue(null);

    const result = await eventService.updateEventById(1, {
      startTime: '09:00',
    });

    expect(result).toBeNull();
    expect(mockedEventDao.updateEventById).not.toHaveBeenCalled();
  });
});
