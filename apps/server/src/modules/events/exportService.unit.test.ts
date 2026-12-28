import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getEventById, getEventsForExport } = vi.hoisted(() => ({
  getEventById: vi.fn(),
  getEventsForExport: vi.fn(),
}));

vi.mock('./dao.js', () => ({
  getEventById,
  getEventsForExport,
}));

import {
  exportEventIcal,
  exportEventsIcal,
  generateIcalCalendar,
} from './exportService.js';

interface TestEvent {
  id: number;
  title: string;
  description: string;
  speaker: string | null;
  eventDate: Date;
  startTime: Date;
  endTime: Date;
  location: string | null;
  meetingUrl: string | null;
  modality: 'IN_PERSON' | 'ONLINE' | 'HYBRID';
  deletedAt?: Date | null;
}

const baseEvent = (overrides: Partial<TestEvent> = {}): TestEvent => ({
  id: 5,
  title: 'Conferencia, anual',
  description: 'Descripción con; punto y coma',
  speaker: 'Ana Pérez',
  eventDate: new Date('2025-06-11T00:00:00.000Z'),
  startTime: new Date('1970-01-01T09:00:00.000Z'),
  endTime: new Date('1970-01-01T10:30:00.000Z'),
  location: 'Sala Principal',
  meetingUrl: null,
  modality: 'IN_PERSON',
  ...overrides,
});

describe('Events iCal export service (Unit)', () => {
  const originalTz = process.env['BUSINESS_TIMEZONE'];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['BUSINESS_TIMEZONE'] = 'America/Bogota';
  });

  afterEach(() => {
    if (originalTz === undefined) delete process.env['BUSINESS_TIMEZONE'];
    else process.env['BUSINESS_TIMEZONE'] = originalTz;
  });

  it('generates an RFC 5545 calendar with VTIMEZONE and VEVENT mapping', () => {
    const ics = generateIcalCalendar([baseEvent()], 'America/Bogota');

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:-//Project One//Events//ES');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('TZID:America/Bogota');
    expect(ics).toContain('UID:event-5@project-one');
    expect(ics).toContain('SUMMARY:Conferencia\\, anual');
    expect(ics).toContain('DESCRIPTION:Descripción con\\; punto y coma');
    expect(ics).toContain('DTSTART;TZID=America/Bogota:20250611T090000');
    expect(ics).toContain('DTEND;TZID=America/Bogota:20250611T103000');
    expect(ics).toContain('ORGANIZER;CN="Ana Pérez"');
    expect(ics).toContain('/events/5');
    expect(ics).not.toContain('BEGIN:VALARM');
  });

  it('uses UTC values without TZID when timezone is UTC', () => {
    const ics = generateIcalCalendar([baseEvent()], 'UTC');

    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('DTSTART:20250611T090000Z');
    expect(ics).toContain('DTEND:20250611T103000Z');
    expect(ics).not.toContain('TZID:America/Bogota');
  });

  it('uses meetingUrl as location for ONLINE events without location', () => {
    const ics = generateIcalCalendar(
      [
        baseEvent({
          modality: 'ONLINE',
          location: null,
          meetingUrl: 'https://meet.example.com/room',
        }),
      ],
      'UTC'
    );
    expect(ics).toContain('LOCATION:https://meet.example.com/room');
  });

  it('exportEventIcal returns file info for an active event', async () => {
    getEventById.mockResolvedValue(baseEvent());

    const result = await exportEventIcal(5);

    expect(getEventById).toHaveBeenCalledWith(5);
    expect(result).not.toBeNull();
    expect(result!.filename).toBe('event-5.ics');
    expect(result!.content).toContain('UID:event-5@project-one');
  });

  it('exportEventIcal returns null for missing or soft-deleted events', async () => {
    getEventById.mockResolvedValueOnce(null);
    await expect(exportEventIcal(99)).resolves.toBeNull();

    getEventById.mockResolvedValueOnce(baseEvent({ deletedAt: new Date() }));
    await expect(exportEventIcal(5)).resolves.toBeNull();
  });

  it('exportEventsIcal filters by dates/type and caps results', async () => {
    getEventsForExport.mockResolvedValue([
      baseEvent({ id: 1 }),
      baseEvent({ id: 2 }),
    ]);

    const result = await exportEventsIcal({
      startDate: '2025-01-01',
      endDate: '2025-12-31',
      eventType: 'C01',
    });

    expect(getEventsForExport).toHaveBeenCalledWith({
      startDate: new Date('2025-01-01'),
      // Inclusive end of day UTC: time-bearing eventDate values on the end
      // date must not be excluded.
      endDate: new Date('2025-12-31T23:59:59.999Z'),
      eventType: 'C01',
      take: 1000,
    });
    expect(result.filename).toBe('events.ics');
    expect(result.content).toContain('UID:event-1@project-one');
    expect(result.content).toContain('UID:event-2@project-one');
  });
});
