import { describe, it, expect, vi, beforeEach } from 'vitest';

const { findManyEvents, findUniqueEvent, updateManyEvents, countAttendees } =
  vi.hoisted(() => ({
    findManyEvents: vi.fn(),
    findUniqueEvent: vi.fn(),
    updateManyEvents: vi.fn(),
    countAttendees: vi.fn(),
  }));

vi.mock('../config/db.js', () => ({
  prisma: {
    events: {
      findMany: findManyEvents,
      findUnique: findUniqueEvent,
      updateMany: updateManyEvents,
    },
    attendees: { count: countAttendees },
  },
  Prisma: {},
}));

import { reminderBackoffStrategy, runReminderScan } from './index.js';

const NOW = new Date(Date.UTC(2026, 5, 15, 12, 0, 0));
const utcEvent = (id: number, day: number, hour: number) => ({
  id,
  eventDate: new Date(Date.UTC(2026, 5, day, 0, 0, 0)),
  startTime: new Date(Date.UTC(1970, 0, 1, hour, 0, 0)),
  remindersEnabled: true,
  reminder24hSentAt: null,
  reminder1hSentAt: null,
});

describe('Reminder scheduler scan (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('BUSINESS_TIMEZONE', 'UTC');
    updateManyEvents.mockResolvedValue({ count: 0 });
    findUniqueEvent.mockResolvedValue({
      reminder24hSentAt: null,
      reminder1hSentAt: null,
    });
    countAttendees.mockResolvedValue(1);
  });

  it('enqueues due reminders and marks expired past events', async () => {
    // Event 1 starts at 14:00 (2h ahead → 24h due); event 2 started at 11:00 (past)
    findManyEvents.mockResolvedValue([
      utcEvent(1, 16, 12),
      utcEvent(2, 15, 11),
    ]);
    const queue = { add: vi.fn().mockResolvedValue({}) };

    const enqueued = await runReminderScan(queue, NOW);

    expect(updateManyEvents).toHaveBeenCalledWith({
      where: { id: { in: [2] } },
      data: { reminder24hSentAt: NOW, reminder1hSentAt: NOW },
    });
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      'send-reminder',
      { eventId: 1, type: '24h' },
      expect.objectContaining({
        jobId: 'reminder-1-24h',
        attempts: 5,
        backoff: { type: 'custom' },
      })
    );
    expect(enqueued).toEqual([{ eventId: 1, type: '24h' }]);
  });

  it('does not enqueue future events with zero CONFIRMED attendees (RM-12b)', async () => {
    findManyEvents.mockResolvedValue([utcEvent(1, 16, 12)]);
    countAttendees.mockResolvedValue(0);
    const queue = { add: vi.fn().mockResolvedValue({}) };

    const enqueued = await runReminderScan(queue, NOW);

    expect(queue.add).not.toHaveBeenCalled();
    expect(enqueued).toEqual([]);
  });

  it('re-reads the flag before enqueueing and skips already-sent windows (RM-14a)', async () => {
    findManyEvents.mockResolvedValue([utcEvent(1, 16, 12)]);
    findUniqueEvent.mockResolvedValue({
      reminder24hSentAt: NOW,
      reminder1hSentAt: null,
    });
    const queue = { add: vi.fn().mockResolvedValue({}) };

    const enqueued = await runReminderScan(queue, NOW);

    expect(queue.add).not.toHaveBeenCalled();
    expect(enqueued).toEqual([]);
  });

  it('uses exponential backoff 10s/30s/90s/270s (RM-11a)', () => {
    expect(
      [1, 2, 3, 4, 5].map((attempt) => reminderBackoffStrategy(attempt))
    ).toEqual([10_000, 30_000, 90_000, 270_000, 270_000]);
  });

  it('skips queued jobs entirely when the event vanished', async () => {
    findManyEvents.mockResolvedValue([utcEvent(1, 16, 12)]);
    findUniqueEvent.mockResolvedValue(null);
    const queue = { add: vi.fn().mockResolvedValue({}) };

    await runReminderScan(queue, NOW);

    expect(queue.add).not.toHaveBeenCalled();
  });
});
