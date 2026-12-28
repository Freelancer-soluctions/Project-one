import { describe, it, expect, vi, afterEach } from 'vitest';
import { Queue, Worker } from 'bullmq';
import { prisma } from '../../../src/config/db.js';
import bus, { BUS_EVENTS } from '../../../src/common/notificationBus.js';
import { processReminderJob } from '../../../src/scheduler/reminderWorker.js';
import { createRedisConnection } from '../../../src/config/redis.js';

const createdEventIds: number[] = [];
const createdSettingsIds: number[] = [];

const createReminderEvent = async (overrides: Record<string, unknown> = {}) => {
  const event = await prisma.events.create({
    data: {
      title: 'Evento recordatorio',
      description: 'Integration test event',
      speaker: 'Tester',
      startTime: new Date('1970-01-01T10:00:00.000Z'),
      endTime: new Date('1970-01-01T11:00:00.000Z'),
      eventDate: new Date('2099-06-15T00:00:00.000Z'),
      modality: 'IN_PERSON',
      location: 'Room A',
      createdBy: 1,
      createdOn: new Date(),
      eventTypeId: 1,
      capacity: 10,
      attendeeCount: 0,
      remindersEnabled: true,
      ...overrides,
    },
  });
  createdEventIds.push(event.id);
  return event;
};

const confirmAttendees = async (eventId: number, userIds: number[]) => {
  for (const userId of userIds) {
    await prisma.attendees.create({
      data: { eventId, userId, status: 'CONFIRMED' },
    });
  }
};

const cleanup = async () => {
  for (const id of createdEventIds.splice(0)) {
    await prisma.registration_log.deleteMany({ where: { eventId: id } });
    await prisma.attendees.deleteMany({ where: { eventId: id } });
    await prisma.events.delete({ where: { id } });
  }
  for (const id of createdSettingsIds.splice(0)) {
    await prisma.settings.delete({ where: { id } });
  }
};

describe('Event reminders – Integration (DB real)', () => {
  afterEach(async () => {
    await cleanup();
  });

  it('worker emits event:reminder through notificationBus and marks the flag (9.4)', async () => {
    const event = await createReminderEvent();
    await confirmAttendees(event.id, [1, 2]);

    const received: unknown[] = [];
    const listener = (payload: unknown) => received.push(payload);
    bus.on(BUS_EVENTS.EVENT_REMINDER, listener);
    try {
      const result = await processReminderJob({
        eventId: event.id,
        type: '24h',
      });

      expect(result).toEqual({ notified: 2, skipped: false });
      expect(received).toHaveLength(2);
      expect(received).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            userId: 1,
            eventId: event.id,
            eventTitle: event.title,
            type: '24h',
          }),
        ])
      );
    } finally {
      bus.off(BUS_EVENTS.EVENT_REMINDER, listener);
    }

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.reminder24hSentAt).not.toBeNull();
    expect(updated?.reminder1hSentAt).toBeNull();
  });

  it('filters opted-out users via settings.remindersEnabled=false (RM-02a)', async () => {
    const event = await createReminderEvent();
    await confirmAttendees(event.id, [1, 2]);
    const optOut = await prisma.settings.create({
      data: { userId: 2, remindersEnabled: false },
    });
    createdSettingsIds.push(optOut.id);

    const received: Array<{ userId: number }> = [];
    const listener = (payload: { userId: number }) => received.push(payload);
    bus.on(BUS_EVENTS.EVENT_REMINDER, listener);
    try {
      const result = await processReminderJob({
        eventId: event.id,
        type: '24h',
      });
      expect(result).toEqual({ notified: 1, skipped: false });
      expect(received.map((p) => p.userId)).toEqual([1]);
    } finally {
      bus.off(BUS_EVENTS.EVENT_REMINDER, listener);
    }
  });

  it('processes a send-reminder job through BullMQ and marks the flag (9.5)', async () => {
    const event = await createReminderEvent();
    await confirmAttendees(event.id, [1]);

    const redisUrl = process.env['REDIS_URL'] || 'redis://localhost:6379';
    const queueName = `event-reminders-it-${Date.now()}`;
    const queueConnection = createRedisConnection(redisUrl)!;
    const workerConnection = createRedisConnection(redisUrl)!;
    const queue = new Queue(queueName, { connection: queueConnection });
    const worker = new Worker(
      queueName,
      async (job) => processReminderJob(job.data),
      { connection: workerConnection }
    );

    try {
      const completed = new Promise<void>((resolve, reject) => {
        worker.on('completed', () => resolve());
        worker.on('failed', (_job, err) => reject(err));
      });
      await queue.add(
        'send-reminder',
        { eventId: event.id, type: '1h' },
        { jobId: `it-${event.id}-1h` }
      );
      await Promise.race([
        completed,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('BullMQ job timeout')), 15000)
        ),
      ]);
      const updated = await prisma.events.findUnique({
        where: { id: event.id },
      });
      expect(updated?.reminder1hSentAt).not.toBeNull();
    } finally {
      await worker.close();
      await queue.close();
      await workerConnection.quit().catch(() => {});
      await queueConnection.quit().catch(() => {});
    }
  });

  it('marks the flag even when a listener throws (best-effort, 9.6)', async () => {
    const event = await createReminderEvent();
    await confirmAttendees(event.id, [1]);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const throwing = () => {
      throw new Error('listener boom');
    };
    bus.on(BUS_EVENTS.EVENT_REMINDER, throwing);
    try {
      const result = await processReminderJob({
        eventId: event.id,
        type: '24h',
      });
      expect(result).toEqual({ notified: 0, skipped: false });
    } finally {
      bus.off(BUS_EVENTS.EVENT_REMINDER, throwing);
      errorSpy.mockRestore();
    }

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.reminder24hSentAt).not.toBeNull();
  });
});
