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

describe('Events Service – update type (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEventDao.updateEventById.mockResolvedValue(eventRow());
  });

  it('passes type foreign key when PATCH includes type', async () => {
    await eventService.updateEventById(1, { type: 5 });

    const [, foreignKeys] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(foreignKeys).toEqual({ type: 5 });
  });

  it('does not send a NaN/undefined type foreign key when PATCH omits type', async () => {
    await eventService.updateEventById(1, { title: 'New title' });

    const [, foreignKeys] = mockedEventDao.updateEventById.mock.calls[0]!;
    expect(foreignKeys.type).toBeUndefined();
  });
});
