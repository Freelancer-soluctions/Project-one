import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  queueCtor,
  workerCtor,
  upsertJobScheduler,
  queueClose,
  workerClose,
  getRedisUrl,
  createRedisConnection,
} = vi.hoisted(() => {
  const upsertJobScheduler = vi.fn(() => Promise.resolve());
  const queueClose = vi.fn(() => Promise.resolve());
  const workerClose = vi.fn(() => Promise.resolve());
  const queueCtor = vi.fn(function QueueMock() {
    return {
      upsertJobScheduler,
      close: queueClose,
      add: vi.fn(),
    };
  });
  const workerCtor = vi.fn(function WorkerMock() {
    return { close: workerClose };
  });
  return {
    queueCtor,
    workerCtor,
    upsertJobScheduler,
    queueClose,
    workerClose,
    getRedisUrl: vi.fn(),
    createRedisConnection: vi.fn(() => ({})),
  };
});

vi.mock('bullmq', () => ({
  Queue: queueCtor,
  Worker: workerCtor,
}));

vi.mock('../config/redis.js', () => ({
  getRedisUrl,
  createRedisConnection,
}));

vi.mock('../config/db.js', () => ({
  prisma: {},
  Prisma: {},
}));

import {
  initializeReminderScheduler,
  shutdownReminderScheduler,
  REMINDER_QUEUE_NAME,
  REMINDER_SCAN_INTERVAL_MS,
  reminderBackoffStrategy,
} from './index.js';

describe('Reminder scheduler initialization (Unit)', () => {
  beforeEach(async () => {
    await shutdownReminderScheduler();
    vi.clearAllMocks();
  });

  it('returns null when REDIS_URL is not configured', async () => {
    getRedisUrl.mockReturnValue(undefined);
    await expect(initializeReminderScheduler()).resolves.toBeNull();
    expect(queueCtor).not.toHaveBeenCalled();
  });

  it('creates queue + worker with retry/backoff defaults and registers the 5-minute scan scheduler', async () => {
    getRedisUrl.mockReturnValue('redis://localhost:6379');
    const result = await initializeReminderScheduler();
    expect(result).not.toBeNull();

    expect(queueCtor).toHaveBeenCalledWith(
      REMINDER_QUEUE_NAME,
      expect.objectContaining({
        defaultJobOptions: expect.objectContaining({
          attempts: 5,
          backoff: { type: 'custom' },
          removeOnComplete: true,
          removeOnFail: 100,
        }),
      })
    );
    expect(workerCtor).toHaveBeenCalledWith(
      REMINDER_QUEUE_NAME,
      expect.any(Function),
      expect.objectContaining({
        settings: { backoffStrategy: reminderBackoffStrategy },
      })
    );
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'scan-reminders',
      { every: REMINDER_SCAN_INTERVAL_MS },
      { name: 'scan-reminders', data: {} }
    );
    expect(REMINDER_SCAN_INTERVAL_MS).toBe(5 * 60 * 1000);

    await shutdownReminderScheduler();
    expect(workerClose).toHaveBeenCalledTimes(1);
    expect(queueClose).toHaveBeenCalledTimes(1);
  });
});
