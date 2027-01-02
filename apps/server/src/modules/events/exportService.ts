import ical from 'ical-generator';
import { getVtimezoneComponent } from '@touch4it/ical-timezones';
import * as eventDao from './dao.js';
import { getBusinessTimeZone } from './businessTimeZone.js';
import type { Event } from './types.js';
import ClientError from '../../utils/responses&Errors/errors.js';

export interface ExportEventFilters {
  startDate?: string | Date | undefined;
  endDate?: string | Date | undefined;
  eventType?: string | undefined;
}

export interface ExportIcalResult {
  filename: string;
  content: string;
}

const CALENDAR_NAME = 'Project One Events';

/**
 * Neutralizes CRLF injection in iCal text fields.
 */
const sanitizeIcalText = (
  value: string | null | undefined
): string | null | undefined => {
  if (value == null) return value;
  const idx = value.search(/\r|\n/);
  const base = idx === -1 ? value : value.slice(0, idx);
  return String(base).replace(/\r|\n/g, '');
};
const MAX_EXPORT_EVENTS = 1000;
const MAX_EXPORT_RANGE_DAYS = 365;

/**
 * Normalizes an inclusive `endDate` filter to the end of that UTC day so
 * events whose `eventDate` carries a non-midnight time are included (same
 * inclusiveness as `getAllEvents`' `dateTo` normalization).
 */
const normalizeEndDate = (value: string | Date): Date => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ClientError('Invalid endDate', 400);
  }
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );
};

const normalizeStartDate = (value: string | Date): Date => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ClientError('Invalid startDate', 400);
  }
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      0,
      0,
      0,
      0
    )
  );
};

type IcalEventShape = Pick<
  Event,
  | 'id'
  | 'title'
  | 'description'
  | 'speaker'
  | 'eventDate'
  | 'startTime'
  | 'endTime'
  | 'location'
  | 'meetingUrl'
  | 'modality'
>;

/**
 * Composes a wall-clock Date from stored `eventDate` (UTC date at midnight)
 * and `startTime`/`endTime` (Time(0) on the epoch date). Using local Date
 * setters keeps the emitted wall-clock independent from the server timezone
 * (ical-generator reads local getters when `timezone` is set).
 */
const composeWallClockDate = (
  eventDate: Date,
  time: Date,
  asUtc: boolean
): Date => {
  const parts = [
    eventDate.getUTCFullYear(),
    eventDate.getUTCMonth(),
    eventDate.getUTCDate(),
    time.getUTCHours(),
    time.getUTCMinutes(),
    time.getUTCSeconds(),
  ] as const;
  return asUtc ? new Date(Date.UTC(...parts)) : new Date(...parts);
};

/**
 * Builds an RFC 5545 calendar string for the provided events.
 *
 * @param events - Event rows to export.
 * @param timeZone - IANA business timezone (defaults to BUSINESS_TIMEZONE).
 * @returns iCalendar string (VCALENDAR).
 */
export const generateIcalCalendar = (
  events: IcalEventShape[],
  timeZone: string = getBusinessTimeZone()
  // eslint-disable-next-line complexity -- iCal export aggregates conditional field mapping; refactor tracked separately
): string => {
  const calendar = ical({
    name: CALENDAR_NAME,
    prodId: {
      company: 'Project One',
      product: 'Events',
      language: 'ES',
    },
  });

  const useZone = Boolean(timeZone && timeZone !== 'UTC');
  if (useZone) {
    calendar.timezone({
      name: timeZone,
      generator: getVtimezoneComponent,
    });
  }

  for (const event of events) {
    const start = event.startTime
      ? composeWallClockDate(event.eventDate, event.startTime, !useZone)
      : new Date(event.eventDate);
    const end = event.endTime
      ? composeWallClockDate(event.eventDate, event.endTime, !useZone)
      : new Date(start.getTime() + 60 * 60 * 1000);
    const location =
      sanitizeIcalText(event.location) ??
      (event.modality === 'ONLINE'
        ? sanitizeIcalText(event.meetingUrl)
        : null) ??
      undefined;

    calendar.createEvent({
      id: `event-${event.id}@project-one`,
      start,
      end,
      ...(useZone ? { timezone: timeZone } : {}),
      summary: sanitizeIcalText(event.title) ?? '',
      description: sanitizeIcalText(event.description ?? '') ?? '',
      ...(location ? { location } : {}),
      url: `/events/${event.id}`,
      ...(event.speaker
        ? {
            organizer: {
              name: sanitizeIcalText(event.speaker) ?? event.speaker,
              email: 'no-reply@project-one.local',
            },
          }
        : {}),
    });
  }

  return calendar.toString();
};

/**
 * Generates the .ics file for a single active event.
 *
 * @param eventId - Event ID.
 * @returns File result or null when the event does not exist / is soft-deleted.
 */
export const exportEventIcal = async (
  eventId: number,
  timeZone: string = getBusinessTimeZone()
): Promise<ExportIcalResult | null> => {
  const event = await eventDao.getEventById(Number(eventId));
  if (!event || event.deletedAt) return null;
  return {
    filename: `event-${event.id}.ics`,
    content: generateIcalCalendar([event], timeZone),
  };
};

/**
 * Generates the .ics file for all active events matching optional filters
 * (date range and event type code).
 *
 * @param filters - Optional startDate, endDate and eventType filters.
 * @param timeZone - IANA business timezone.
 * @returns File result with `events.ics` content.
 */
export const exportEventsIcal = async (
  filters: ExportEventFilters = {},
  timeZone: string = getBusinessTimeZone()
): Promise<ExportIcalResult> => {
  const startDate = filters.startDate
    ? normalizeStartDate(filters.startDate)
    : undefined;
  const endDate = filters.endDate
    ? normalizeEndDate(filters.endDate)
    : undefined;

  if (startDate && endDate) {
    const spanMs = endDate.getTime() - startDate.getTime();
    const spanDays = Math.ceil(spanMs / (24 * 60 * 60 * 1000));
    if (spanDays > MAX_EXPORT_RANGE_DAYS) {
      throw new ClientError(
        `Date range exceeds ${MAX_EXPORT_RANGE_DAYS} days`,
        400
      );
    }
  }

  const events = await eventDao.getEventsForExport({
    startDate,
    endDate,
    eventType: filters.eventType,
    take: MAX_EXPORT_EVENTS,
  });
  if (events.length >= MAX_EXPORT_EVENTS) {
    console.warn(
      `[ical-export] Export reached the ${MAX_EXPORT_EVENTS}-event cap; results may be truncated.`
    );
  }
  return {
    filename: 'events.ics',
    content: generateIcalCalendar(events, timeZone),
  };
};
