/**
 * Business timezone helpers for the events module.
 *
 * Events are stored as a calendar date (`eventDate`, UTC midnight) plus a
 * wall-clock time of day (`startTime`/`endTime`, Time(0) on the epoch date).
 * Interpreting those wall-clock values requires a business timezone, configured
 * via `BUSINESS_TIMEZONE` (IANA name). Defaults to `UTC` when unset or invalid.
 */

/** Wall-clock date-time parts in a given timezone. */
export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const DEFAULT_TIME_ZONE = 'UTC';

/**
 * Resolves the business timezone from `BUSINESS_TIMEZONE`.
 *
 * @returns {string} A valid IANA timezone name, or `UTC` as fallback.
 */
export const getBusinessTimeZone = (): string => {
  const raw = process.env['BUSINESS_TIMEZONE'];
  if (!raw) {
    return DEFAULT_TIME_ZONE;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw });
    return raw;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
};

/**
 * Returns the wall-clock parts of an instant in the given timezone.
 *
 * @param {Date} instant - Reference instant.
 * @param {string} timeZone - IANA timezone name.
 * @returns {ZonedDateParts} Wall-clock parts in `timeZone`.
 */
export const getZonedParts = (
  instant: Date,
  timeZone: string
): ZonedDateParts => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const parts: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }

  return {
    year: parts['year'] ?? 1970,
    month: parts['month'] ?? 1,
    day: parts['day'] ?? 1,
    hour: parts['hour'] ?? 0,
    minute: parts['minute'] ?? 0,
    second: parts['second'] ?? 0,
  };
};

/**
 * Offset (in milliseconds) between the timezone wall clock and UTC at `instant`.
 *
 * @param {Date} instant - Reference instant.
 * @param {string} timeZone - IANA timezone name.
 * @returns {number} `wallClockAsUtc - instant` in milliseconds.
 */
const getTimeZoneOffsetMs = (instant: Date, timeZone: string): number => {
  const parts = getZonedParts(instant, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const instantMs = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtc - instantMs;
};

/**
 * Converts a wall-clock datetime in a timezone to its UTC instant.
 *
 * @param {ZonedDateParts} wall - Wall-clock datetime.
 * @param {string} timeZone - IANA timezone name.
 * @returns {Date} UTC instant for that wall clock.
 */
export const zonedDateTimeToUtc = (
  wall: ZonedDateParts,
  timeZone: string
): Date => {
  const utcGuess = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second
  );
  const firstOffset = getTimeZoneOffsetMs(new Date(utcGuess), timeZone);
  let candidate = utcGuess - firstOffset;
  // Second pass settles DST edges where the offset differs at the candidate instant.
  const secondOffset = getTimeZoneOffsetMs(new Date(candidate), timeZone);
  if (secondOffset !== firstOffset) {
    candidate = utcGuess - secondOffset;
  }
  return new Date(candidate);
};

/**
 * Builds the UTC instant of an event start from its stored `eventDate`
 * (calendar date at UTC midnight) and `startTime` (Time(0) wall-clock time).
 *
 * @param {Date} eventDate - Stored eventDate.
 * @param {Date} startTime - Stored startTime (epoch-date time-of-day).
 * @param {string} timeZone - Business timezone (IANA).
 * @returns {Date} UTC instant of the event start.
 */
export const buildEventStartInstant = (
  eventDate: Date,
  startTime: Date,
  timeZone: string
): Date =>
  zonedDateTimeToUtc(
    {
      year: eventDate.getUTCFullYear(),
      month: eventDate.getUTCMonth() + 1,
      day: eventDate.getUTCDate(),
      hour: startTime.getUTCHours(),
      minute: startTime.getUTCMinutes(),
      second: startTime.getUTCSeconds(),
    },
    timeZone
  );
