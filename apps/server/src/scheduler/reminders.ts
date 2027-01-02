import {
  buildEventStartInstant,
  getBusinessTimeZone,
} from '../modules/events/businessTimeZone.js';

export type ReminderType = '24h' | '1h';

export interface ReminderCandidate {
  id: number;
  eventDate: Date;
  startTime: Date;
  remindersEnabled: boolean;
  reminder24hSentAt: Date | null;
  reminder1hSentAt: Date | null;
}

export interface DueReminder {
  eventId: number;
  type: ReminderType;
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Computes which reminder windows are due for the given event rows.
 * Only future events (start instant in BUSINESS_TIMEZONE after `now`) can be
 * due; events already started are handled by `selectExpiredReminderEventIds`.
 *
 * @param events - Candidate event rows.
 * @param now - Current instant (defaults to new Date()).
 * @param timeZone - IANA business timezone.
 * @returns Due `{ eventId, type }` pairs (`24h`, `1h`).
 */
export const selectDueReminders = (
  events: ReminderCandidate[],
  now: Date = new Date(),
  timeZone: string = getBusinessTimeZone()
): DueReminder[] => {
  const due: DueReminder[] = [];
  for (const event of events) {
    if (!event.remindersEnabled) continue;
    const start = buildEventStartInstant(
      event.eventDate,
      event.startTime,
      timeZone
    );
    const msUntilStart = start.getTime() - now.getTime();
    if (msUntilStart <= 0) continue;
    // Narrow windows (RM-03b): fire each reminder only inside a ±5 min band
    // around the target lead time, so events starting sooner/later do not
    // receive out-of-window reminders.
    const FIVE_MIN_MS = 5 * 60 * 1000;
    if (
      !event.reminder24hSentAt &&
      msUntilStart >= 24 * HOUR_MS - FIVE_MIN_MS &&
      msUntilStart <= 24 * HOUR_MS + FIVE_MIN_MS
    ) {
      due.push({ eventId: event.id, type: '24h' });
    }
    if (
      !event.reminder1hSentAt &&
      msUntilStart >= -FIVE_MIN_MS &&
      msUntilStart <= HOUR_MS
    ) {
      due.push({ eventId: event.id, type: '1h' });
    }
  }
  return due;
};

/**
 * Returns event ids whose start instant already passed while some reminder
 * flag is still pending. The scheduler marks both flags so polling stops
 * (RM-12b edge: past events never send reminders).
 */
export const selectExpiredReminderEventIds = (
  events: ReminderCandidate[],
  now: Date = new Date(),
  timeZone: string = getBusinessTimeZone()
): number[] =>
  events
    .filter((event) => {
      if (!event.remindersEnabled) return false;
      if (event.reminder24hSentAt && event.reminder1hSentAt) return false;
      const start = buildEventStartInstant(
        event.eventDate,
        event.startTime,
        timeZone
      );
      return start.getTime() <= now.getTime();
    })
    .map((event) => event.id);
