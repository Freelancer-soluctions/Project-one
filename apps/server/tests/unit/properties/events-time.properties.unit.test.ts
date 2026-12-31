import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/modules/events/dao.js', () => ({}));
vi.mock('../../../src/config/db.js', () => ({ prisma: {} }));
vi.mock('../../../src/modules/events/attendee/service.js', () => ({
  lockEventForUpdate: vi.fn(),
  promoteFromWaitlist: vi.fn(),
}));
vi.mock('../../../src/common/notificationBus.js', () => ({
  default: { emit: vi.fn() },
  BUS_EVENTS: {},
}));

import {
  timeStrToDate,
  formatTime,
  validateEventModality,
} from '../../../src/modules/events/service.js';

type EventInput = Parameters<typeof validateEventModality>[0];

describe('events time helpers properties', () => {
  it('round-trips HH:mm through timeStrToDate and formatTime', async () => {
    const timeArb = fc
      .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
      .map(
        ([h, m]) =>
          `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      );
    await fc.assert(
      fc.asyncProperty(timeArb, (t) => {
        expect(formatTime(timeStrToDate(t))).toBe(t);
      })
    );
  });

  it('formatTime returns HH:mm or null', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.constant(null), fc.constant(undefined)),
        (d) => {
          expect(formatTime(d)).toBeNull();
        }
      )
    );
  });

  it('formatTime returns HH:mm for arbitrary dates', async () => {
    const timeArb = fc
      .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
      .map(([h, m]) => ({
        date: new Date(Date.UTC(1970, 0, 1, h, m)),
        expected: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      }));
    await fc.assert(
      fc.asyncProperty(timeArb, ({ date, expected }) => {
        expect(formatTime(date)).toBe(expected);
      })
    );
  });
});

describe('validateEventModality properties', () => {
  it('ONLINE clears location and requires meetingUrl', async () => {
    await fc.assert(
      fc.asyncProperty(fc.webUrl(), fc.string(), (url, location) => {
        const res = validateEventModality({
          modality: 'ONLINE',
          meetingUrl: url,
          location,
        } as unknown as EventInput);
        const out = res as Record<string, unknown>;
        expect(out.location).toBeNull();
        expect(out.meetingUrl).toBe(url);
      })
    );
    expect(() =>
      validateEventModality({ modality: 'ONLINE' } as unknown as EventInput)
    ).toThrow('meetingUrl is required for ONLINE events');
  });

  it('IN_PERSON clears meetingUrl and requires location', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.webUrl(),
        fc.string({ minLength: 1 }),
        (url, location) => {
          const res = validateEventModality({
            modality: 'IN_PERSON',
            meetingUrl: url,
            location,
          } as unknown as EventInput);
          const out = res as Record<string, unknown>;
          expect(out.meetingUrl).toBeNull();
          expect(out.location).toBe(location);
        }
      )
    );
    expect(() =>
      validateEventModality({ modality: 'IN_PERSON' } as unknown as EventInput)
    ).toThrow('location is required for IN_PERSON events');
  });

  it('HYBRID requires and keeps both meetingUrl and location', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.webUrl(),
        fc.string({ minLength: 1 }),
        (url, location) => {
          const res = validateEventModality({
            modality: 'HYBRID',
            meetingUrl: url,
            location,
          } as unknown as EventInput);
          const out = res as Record<string, unknown>;
          expect(out.meetingUrl).toBe(url);
          expect(out.location).toBe(location);
        }
      )
    );
    expect(() =>
      validateEventModality({ modality: 'HYBRID' } as unknown as EventInput)
    ).toThrow('both meetingUrl and location are required for HYBRID events');
    expect(() =>
      validateEventModality({
        modality: 'HYBRID',
        meetingUrl: 'https://example.com',
      } as unknown as EventInput)
    ).toThrow('both meetingUrl and location are required for HYBRID events');
  });

  it('unknown modality returns a copy without changes', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom('OTHER', 'UNKNOWN'), (modality) => {
        const input = {
          modality,
          meetingUrl: 'https://example.com',
          location: 'Room 1',
        } as unknown as EventInput;
        const out = validateEventModality(input) as Record<string, unknown>;
        expect(out).toEqual(input);
        expect(out).not.toBe(input);
      })
    );
  });

  it('missing modality returns the input unchanged', () => {
    for (const modality of [undefined, '']) {
      const input = {
        ...(modality === undefined ? {} : { modality }),
        title: 'Event',
      } as unknown as EventInput;
      expect(validateEventModality(input)).toBe(input);
    }
  });

  it('uses the persisted event as fallback for required modality fields', () => {
    const currentEvent = {
      modality: 'ONLINE',
      meetingUrl: 'https://example.com/fallback',
      location: 'Room 1',
    } as unknown as Parameters<typeof validateEventModality>[1];
    const res = validateEventModality(
      { modality: 'ONLINE' } as unknown as EventInput,
      currentEvent
    ) as Record<string, unknown>;
    expect(res.location).toBeNull();
  });
});
