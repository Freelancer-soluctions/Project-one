import { describe, it, expect, vi, beforeEach } from 'vitest';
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
  reminder24hSentAt: new Date('2026-01-01T00:00:00.000Z'),
  reminder1hSentAt: new Date('2026-01-01T00:00:00.000Z'),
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

describe('Events Service – reminder flags on reschedule (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEventDao.getEventById.mockResolvedValue(eventRow());
    mockedEventDao.updateEventById.mockResolvedValue(eventRow());
  });

  it('resets both reminder flags when startTime changes', async () => {
    await eventService.updateEventById(1, { startTime: '09:00' });

    const [data] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(data.reminder24hSentAt).toBeNull();
    expect(data.reminder1hSentAt).toBeNull();
  });

  it('resets both reminder flags when eventDate changes', async () => {
    await eventService.updateEventById(1, {
      eventDate: new Date('2099-02-01T00:00:00.000Z'),
    });

    const [data] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(data.reminder24hSentAt).toBeNull();
    expect(data.reminder1hSentAt).toBeNull();
  });

  it('preserves reminder flags when unrelated fields are updated', async () => {
    await eventService.updateEventById(1, { title: 'Nuevo título' });

    const [data] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(data).not.toHaveProperty('reminder24hSentAt');
    expect(data).not.toHaveProperty('reminder1hSentAt');
  });

  it('accepts remindersEnabled on PATCH without resetting sent flags', async () => {
    await eventService.updateEventById(1, { remindersEnabled: false });

    const [data] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(data.remindersEnabled).toBe(false);
    expect(data).not.toHaveProperty('reminder24hSentAt');
  });
});
