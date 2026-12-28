import { describe, it, expect, vi, beforeEach } from 'vitest';
import bus, { BUS_EVENTS } from '../../common/notificationBus.js';

const { softDeleteEventById, getAttendeeUserIdsForEvent } = vi.hoisted(() => ({
  softDeleteEventById: vi.fn(),
  getAttendeeUserIdsForEvent: vi.fn(),
}));

vi.mock('../../config/db.js', () => ({
  prisma: {},
  Prisma: {},
}));

vi.mock('./dao.js', () => ({
  softDeleteEventById,
  getAttendeeUserIdsForEvent,
  restoreEventById: vi.fn(),
  updateEventById: vi.fn(),
  getEventById: vi.fn(),
}));

import { deleteEventById } from './service.js';

describe('Events Service – cancellation notification (task 5.4, Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('emits event:cancelled for each active attendee when an event is soft-deleted', async () => {
    softDeleteEventById.mockResolvedValue({
      status: 'deleted',
      event: { id: 7, title: 'Conferencia' },
    });
    getAttendeeUserIdsForEvent.mockResolvedValue([2, 3]);

    const received: unknown[] = [];
    const listener = (payload: unknown) => received.push(payload);
    bus.on(BUS_EVENTS.EVENT_CANCELLED, listener);
    try {
      const result = await deleteEventById(7, 1);

      expect(result).toEqual({
        status: 200,
        event: { id: 7, title: 'Conferencia' },
      });
      expect(getAttendeeUserIdsForEvent).toHaveBeenCalledWith(7);
      expect(received).toHaveLength(2);
      expect(received).toEqual([
        expect.objectContaining({
          userId: 2,
          eventId: 7,
          eventTitle: 'Conferencia',
        }),
        expect.objectContaining({ userId: 3, eventId: 7 }),
      ]);
    } finally {
      bus.off(BUS_EVENTS.EVENT_CANCELLED, listener);
    }
  });

  it('does not emit notifications when the event is not found or already deleted', async () => {
    const received: unknown[] = [];
    const listener = (payload: unknown) => received.push(payload);
    bus.on(BUS_EVENTS.EVENT_CANCELLED, listener);
    try {
      softDeleteEventById.mockResolvedValueOnce({ status: 'not-found' });
      await expect(deleteEventById(99, 1)).resolves.toEqual({
        status: 404,
        message: 'Event not found',
      });

      softDeleteEventById.mockResolvedValueOnce({ status: 'already-deleted' });
      await expect(deleteEventById(7, 1)).resolves.toEqual({
        status: 409,
        message: 'Event already deleted',
      });

      expect(getAttendeeUserIdsForEvent).not.toHaveBeenCalled();
      expect(received).toHaveLength(0);
    } finally {
      bus.off(BUS_EVENTS.EVENT_CANCELLED, listener);
    }
  });
});
