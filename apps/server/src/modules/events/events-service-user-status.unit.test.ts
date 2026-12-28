import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../config/db.js', () => ({
  prisma: {},
  Prisma: {},
}));

vi.mock('./dao.js', () => ({
  getAllEvents: vi.fn(),
}));

import * as eventDao from './dao.js';
import * as eventService from './service.js';
const mockedEventDao = vi.mocked(eventDao);

const baseEvent = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  title: 'Evento',
  description: 'Desc',
  speaker: null,
  startTime: new Date('1970-01-01T14:30:00.000Z'),
  endTime: new Date('1970-01-01T16:45:00.000Z'),
  eventDate: new Date('2026-01-01T00:00:00.000Z'),
  modality: 'IN_PERSON',
  meetingUrl: null,
  location: 'Sala',
  createdBy: 1,
  createdOn: new Date('2024-01-01T00:00:00.000Z'),
  updatedOn: null,
  updatedBy: null,
  deletedAt: null,
  deletedBy: null,
  eventTypeId: 1,
  capacity: 10,
  attendeeCount: 0,
  eventTypes: { id: 1, code: 'C02', description: 'Conference' },
  userEventCreated: { id: 1, name: 'User' },
  attendees: [],
  ...overrides,
});

describe('Events Service – current user attendance status (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('forwards userId to the dao so the query can scope attendees', async () => {
    mockedEventDao.getAllEvents.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });

    await eventService.getAllEvents({ page: 1, limit: 20 }, 7);

    expect(mockedEventDao.getAllEvents).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7 })
    );
  });

  it('maps the first attendee status to userStatus and strips attendees', async () => {
    mockedEventDao.getAllEvents.mockResolvedValue({
      data: [baseEvent({ attendees: [{ status: 'WAITLIST' }] }) as never],
      total: 1,
      page: 1,
      pageSize: 20,
    });

    const result = await eventService.getAllEvents({ page: 1, limit: 20 }, 7);
    const first = result.data[0] as unknown as Record<string, unknown>;

    expect(first['userStatus']).toBe('WAITLIST');
    expect(first['attendees']).toBeUndefined();
    expect(first['startTime']).toBe('14:30');
  });

  it('sets userStatus to null when the user has no attendee row', async () => {
    mockedEventDao.getAllEvents.mockResolvedValue({
      data: [baseEvent({ attendees: [] }) as never],
      total: 1,
      page: 1,
      pageSize: 20,
    });

    const result = await eventService.getAllEvents({ page: 1, limit: 20 });
    const first = result.data[0] as unknown as Record<string, unknown>;

    expect(first['userStatus']).toBeNull();
  });
});
