import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  getBusinessTimeZone,
  getZonedParts,
  zonedDateTimeToUtc,
  buildEventStartInstant,
} from './businessTimeZone.js';

describe('Business timezone helpers', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to UTC when BUSINESS_TIMEZONE is not set', () => {
    expect(getBusinessTimeZone()).toBe('UTC');
  });

  it('falls back to UTC when BUSINESS_TIMEZONE is not a valid IANA zone', () => {
    vi.stubEnv('BUSINESS_TIMEZONE', 'Not/AZone');
    expect(getBusinessTimeZone()).toBe('UTC');
  });

  it('returns the configured IANA zone', () => {
    vi.stubEnv('BUSINESS_TIMEZONE', 'America/Bogota');
    expect(getBusinessTimeZone()).toBe('America/Bogota');
  });

  it('derives wall-clock parts for the configured zone', () => {
    const parts = getZonedParts(
      new Date('2026-06-15T02:00:00.000Z'),
      'America/Bogota'
    );
    expect(parts).toEqual({
      year: 2026,
      month: 6,
      day: 14,
      hour: 21,
      minute: 0,
      second: 0,
    });
  });

  it('converts a zoned wall-clock datetime to its UTC instant', () => {
    const instant = zonedDateTimeToUtc(
      { year: 2026, month: 6, day: 15, hour: 19, minute: 0, second: 0 },
      'America/Bogota'
    );
    expect(instant.toISOString()).toBe('2026-06-16T00:00:00.000Z');
  });

  it('converts a zoned wall-clock datetime in UTC without shifting', () => {
    const instant = zonedDateTimeToUtc(
      { year: 2026, month: 6, day: 15, hour: 19, minute: 0, second: 0 },
      'UTC'
    );
    expect(instant.toISOString()).toBe('2026-06-15T19:00:00.000Z');
  });

  it('builds the event start instant from eventDate + startTime in the business zone', () => {
    const instant = buildEventStartInstant(
      new Date('2026-06-14T00:00:00.000Z'),
      new Date('1970-01-01T22:00:00.000Z'),
      'America/Bogota'
    );
    expect(instant.toISOString()).toBe('2026-06-15T03:00:00.000Z');
  });

  it('builds the event start instant in UTC by default', () => {
    const instant = buildEventStartInstant(
      new Date('2026-06-14T00:00:00.000Z'),
      new Date('1970-01-01T22:00:00.000Z'),
      'UTC'
    );
    expect(instant.toISOString()).toBe('2026-06-14T22:00:00.000Z');
  });
});
