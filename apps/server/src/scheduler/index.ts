import { Queue, Worker } from 'bullmq';
import type { RequestHandler } from 'express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { createRedisConnection, getRedisUrl } from '../config/redis.js';
import { prisma } from '../config/db.js';
import {
  selectDueReminders,
  selectExpiredReminderEventIds,
  type ReminderCandidate,
} from './reminders.js';
import { processReminderJob, type ReminderJobData } from './reminderWorker.js';

export const REMINDER_QUEUE_NAME = 'event-reminders';
export const REMINDER_SCAN_JOB = 'scan-reminders';
export const REMINDER_SEND_JOB = 'send-reminder';
export const REMINDER_SCAN_INTERVAL_MS = 5 * 60 * 1000;

export type ReminderQueueJob = ReminderJobData | Record<string, never>;

/** Retry backoff delays for reminder jobs: 10s, 30s, 90s, 270s. */
export const reminderBackoffStrategy = (attemptsMade: number): number =>
  [10_000, 30_000, 90_000, 270_000][attemptsMade - 1] ?? 270_000;

let reminderQueue: Queue<ReminderQueueJob> | null = null;
let reminderWorker: Worker | null = null;

/** Queries active events with any pending reminder flag. */
export const findReminderCandidates = async (): Promise<ReminderCandidate[]> =>
  prisma.events.findMany({
    where: {
      deletedAt: null,
      remindersEnabled: true,
      eventDate: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      OR: [{ reminder24hSentAt: null }, { reminder1hSentAt: null }],
    },
    select: {
      id: true,
      eventDate: true,
      startTime: true,
      remindersEnabled: true,
      reminder24hSentAt: true,
      reminder1hSentAt: true,
    },
  });

/**
 * One scheduler pass: marks flags on already-started events (stop polling)
 * and enqueues `send-reminder` jobs for the due 24h/1h windows.
 */
export const runReminderScan = async (
  queue: Pick<Queue<ReminderQueueJob>, 'add'>,
  now: Date = new Date()
): Promise<ReturnType<typeof selectDueReminders>> => {
  const events = await findReminderCandidates();
  const expiredIds = selectExpiredReminderEventIds(events, now);
  if (expiredIds.length > 0) {
    await prisma.events.updateMany({
      where: { id: { in: expiredIds } },
      data: { reminder24hSentAt: now, reminder1hSentAt: now },
    });
  }

  const due = selectDueReminders(events, now);
  const enqueued: typeof due = [];
  for (const reminder of due) {
    // RM-14a: re-read the flag right before enqueueing to avoid double dispatch.
    const current = await prisma.events.findUnique({
      where: { id: reminder.eventId },
      select: { reminder24hSentAt: true, reminder1hSentAt: true },
    });
    const alreadySent =
      reminder.type === '24h'
        ? current?.reminder24hSentAt
        : current?.reminder1hSentAt;
    if (!current || alreadySent) continue;

    // RM-12b: future events with zero CONFIRMED attendees are skipped (flag
    // stays null; past events are handled above by marking expired flags).
    const confirmedCount = await prisma.attendees.count({
      where: { eventId: reminder.eventId, status: 'CONFIRMED' },
    });
    if (confirmedCount === 0) continue;

    await queue.add(REMINDER_SEND_JOB, reminder, {
      // Stable jobId deduplicates re-enqueues while the job is still pending
      jobId: `reminder-${reminder.eventId}-${reminder.type}`,
      attempts: 5,
      backoff: { type: 'custom' },
      removeOnComplete: true,
      removeOnFail: 100,
    });
    enqueued.push(reminder);
  }
  return enqueued;
};

/**
 * Starts BullMQ repeatable scan + worker when REDIS_URL is configured.
 * No-op (returns null) when Redis is absent, keeping local/test setups simple.
 */
export const initializeReminderScheduler = async (): Promise<{
  queue: Queue<ReminderQueueJob>;
  worker: Worker;
} | null> => {
  const url = getRedisUrl();
  if (!url) {
    console.log('⚠️ Reminders scheduler disabled (REDIS_URL not configured)');
    return null;
  }
  if (reminderQueue && reminderWorker) {
    return { queue: reminderQueue, worker: reminderWorker };
  }
  const queueConnection = createRedisConnection(url)!;
  const workerConnection = createRedisConnection(url)!;
  const queue = new Queue<ReminderQueueJob>(REMINDER_QUEUE_NAME, {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'custom' },
      removeOnComplete: true,
      removeOnFail: 100,
    },
  });
  const worker = new Worker<ReminderQueueJob>(
    REMINDER_QUEUE_NAME,
    async (job) => {
      if (job.name === REMINDER_SCAN_JOB) {
        return runReminderScan(queue);
      }
      return processReminderJob(job.data as ReminderJobData);
    },
    {
      connection: workerConnection,
      settings: { backoffStrategy: reminderBackoffStrategy },
      concurrency: 1,
    }
  );

  await queue.upsertJobScheduler(
    REMINDER_SCAN_JOB,
    { every: REMINDER_SCAN_INTERVAL_MS },
    { name: REMINDER_SCAN_JOB, data: {} }
  );

  reminderQueue = queue;
  reminderWorker = worker;
  return { queue, worker };
};

/** Stops the worker and closes queue connections (graceful shutdown). */
export const shutdownReminderScheduler = async (): Promise<void> => {
  await reminderWorker?.close();
  await reminderQueue?.close();
  reminderWorker = null;
  reminderQueue = null;
};

/**
 * Bull Board router for `/admin/queues` (mount behind verifyToken +
 * ADMIN role guard in the bootstrap).
 */
export const createBullBoardRouter = (
  queue: Queue<ReminderQueueJob>
): RequestHandler => {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/admin/queues');
  createBullBoard({
    queues: [new BullMQAdapter(queue)],
    serverAdapter,
  });
  return serverAdapter.getRouter();
};
