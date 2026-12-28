import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  findUniqueEvent,
  updateEvent,
  findManyAttendees,
  findManySettings,
  emitMock,
} = vi.hoisted(() => ({
  findUniqueEvent: vi.fn(),
  updateEvent: vi.fn(),
  findManyAttendees: vi.fn(),
  findManySettings: vi.fn(),
  emitMock: vi.fn(),
}));

vi.mock('../config/db.js', () => ({
  prisma: {
    events: {
      findUnique: findUniqueEvent,
      update: updateEvent,
    },
    attendees: { findMany: findManyAttendees },
    settings: { findMany: findManySettings },
  },
  Prisma: {},
}));

vi.mock('../common/notificationBus.js', () => ({
  default: { emit: emitMock },
  BUS_EVENTS: { EVENT_REMINDER: 'event:reminder' },
}));

import { processReminderJob } from './reminderWorker.js';

const futureEvent = () => ({
  id: 5,
  title: 'Reunión',
  eventDate: new Date('2099-01-01T00:00:00.000Z'),
  startTime: new Date('1970-01-01T10:00:00.000Z'),
  remindersEnabled: true,
  reminder24hSentAt: null,
  reminder1hSentAt: null,
  deletedAt: null,
});

describe('Reminder worker – processReminderJob (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('emits event:reminder to CONFIRMED attendees excluding opted-out users and marks the flag', async () => {
    findUniqueEvent.mockResolvedValue(futureEvent());
    findManyAttendees.mockResolvedValue([
      { userId: 1 },
      { userId: 2 },
      { userId: 3 },
    ]);
    findManySettings.mockResolvedValue([{ userId: 2 }]);
    updateEvent.mockResolvedValue({});

    const result = await processReminderJob({ eventId: 5, type: '24h' });

    expect(result).toEqual({ notified: 2, skipped: false });
    expect(emitMock).toHaveBeenCalledTimes(2);
    expect(emitMock).toHaveBeenCalledWith(
      'event:reminder',
      expect.objectContaining({
        userId: 1,
        eventId: 5,
        eventTitle: 'Reunión',
        type: '24h',
      })
    );
    expect(emitMock).toHaveBeenCalledWith(
      'event:reminder',
      expect.objectContaining({ userId: 3 })
    );
    expect(emitMock).not.toHaveBeenCalledWith(
      'event:reminder',
      expect.objectContaining({ userId: 2 })
    );
    expect(updateEvent).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { reminder24hSentAt: expect.any(Date) },
    });
  });

  it('updates reminder1hSentAt for 1h reminders', async () => {
    findUniqueEvent.mockResolvedValue(futureEvent());
    findManyAttendees.mockResolvedValue([{ userId: 7 }]);
    findManySettings.mockResolvedValue([]);
    updateEvent.mockResolvedValue({});

    await processReminderJob({ eventId: 5, type: '1h' });

    expect(updateEvent).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { reminder1hSentAt: expect.any(Date) },
    });
  });

  it('skips missing, soft-deleted or disabled events', async () => {
    findUniqueEvent.mockResolvedValueOnce(null);
    expect(await processReminderJob({ eventId: 1, type: '24h' })).toEqual({
      notified: 0,
      skipped: true,
    });

    findUniqueEvent.mockResolvedValueOnce({
      ...futureEvent(),
      deletedAt: new Date(),
    });
    expect(await processReminderJob({ eventId: 5, type: '24h' })).toEqual({
      notified: 0,
      skipped: true,
    });

    findUniqueEvent.mockResolvedValueOnce({
      ...futureEvent(),
      remindersEnabled: false,
    });
    expect(await processReminderJob({ eventId: 5, type: '24h' })).toEqual({
      notified: 0,
      skipped: true,
    });
    expect(emitMock).not.toHaveBeenCalled();
    expect(updateEvent).not.toHaveBeenCalled();
  });

  it('skips events without CONFIRMED attendees without setting the flag (RM-12b)', async () => {
    findUniqueEvent.mockResolvedValue(futureEvent());
    findManyAttendees.mockResolvedValue([]);
    updateEvent.mockResolvedValue({});

    const result = await processReminderJob({ eventId: 5, type: '24h' });

    expect(result).toEqual({ notified: 0, skipped: true });
    expect(emitMock).not.toHaveBeenCalled();
    expect(updateEvent).not.toHaveBeenCalled();
  });

  it('keeps going and still marks the flag when a listener throws (RM-15a)', async () => {
    findUniqueEvent.mockResolvedValue(futureEvent());
    findManyAttendees.mockResolvedValue([{ userId: 1 }, { userId: 2 }]);
    findManySettings.mockResolvedValue([]);
    updateEvent.mockResolvedValue({});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    emitMock.mockImplementation(() => {
      calls += 1;
      if (calls === 1) throw new Error('listener failure');
    });

    const result = await processReminderJob({ eventId: 5, type: '24h' });

    expect(result).toEqual({ notified: 1, skipped: false });
    expect(emitMock).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalled();
    expect(updateEvent).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { reminder24hSentAt: expect.any(Date) },
    });
    emitMock.mockReset();
    errorSpy.mockRestore();
  });
});
