import { prisma } from '../config/db.js';
import bus, { BUS_EVENTS } from '../common/notificationBus.js';
import {
  buildEventStartInstant,
  getBusinessTimeZone,
} from '../modules/events/businessTimeZone.js';
import type { ReminderType } from './reminders.js';

export interface ReminderJobData {
  eventId: number;
  type: ReminderType;
}

export interface ReminderProcessResult {
  notified: number;
  skipped: boolean;
}

/**
 * Processes a `send-reminder` job: resolves CONFIRMED attendees of the event,
 * filters out users who opted out (`settings.remindersEnabled === false`),
 * emits `event:reminder` on the bus for SSE delivery and marks the window flag
 * on the event so it is not dispatched twice.
 *
 * Best-effort failure mode: bus listeners are fire-and-forget; flags are
 * updated after dispatch attempt.
 */
export const processReminderJob = async (
  data: ReminderJobData
): Promise<ReminderProcessResult> => {
  const { eventId, type } = data;
  const event = await prisma.events.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      eventDate: true,
      startTime: true,
      remindersEnabled: true,
      reminder24hSentAt: true,
      reminder1hSentAt: true,
      deletedAt: true,
    },
  });
  if (!event || event.deletedAt || !event.remindersEnabled) {
    return { notified: 0, skipped: true };
  }

  const attendees = await prisma.attendees.findMany({
    where: { eventId, status: 'CONFIRMED' },
    select: { userId: true },
  });
  let recipients = [...new Set(attendees.map((a) => a.userId))];
  if (recipients.length === 0) {
    // RM-12b: future events without CONFIRMED attendees are skipped and the
    // flag is NOT set (scheduler marks past events separately to stop polling).
    return { notified: 0, skipped: true };
  }

  const optedOut = await prisma.settings.findMany({
    where: { userId: { in: recipients }, remindersEnabled: false },
    select: { userId: true },
  });
  const optedOutIds = new Set(optedOut.map((s) => s.userId));
  recipients = recipients.filter((userId) => !optedOutIds.has(userId));

  const now = new Date();
  const startInstant = buildEventStartInstant(
    event.eventDate,
    event.startTime,
    getBusinessTimeZone()
  );

  let notified = 0;
  for (const userId of recipients) {
    try {
      bus.emit(BUS_EVENTS.EVENT_REMINDER, {
        userId,
        eventId: event.id,
        eventTitle: event.title,
        type,
        eventStart: startInstant.toISOString(),
        timestamp: now.toISOString(),
      });
      notified += 1;
    } catch (error) {
      // RM-15a: best-effort delivery — log partial failures, keep going and
      // still mark the reminder flag below.
      console.error(
        `❌ Error emitiendo recordatorio para usuario ${userId}:`,
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  if (type === '24h') {
    await prisma.events.update({
      where: { id: eventId },
      data: { reminder24hSentAt: now },
    });
  } else {
    await prisma.events.update({
      where: { id: eventId },
      data: { reminder1hSentAt: now },
    });
  }

  return { notified, skipped: false };
};
