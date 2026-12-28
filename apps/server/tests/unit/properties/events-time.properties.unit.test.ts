import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/modules/events/dao.js', () => ({}));

import {
  timeStrToDate,
  formatTime,
  validateEventModality,
} from '../../../src/modules/events/service.js';

describe('events time helpers properties', () => {
  it('round-trips HH:mm through timeStrToDate and formatTime', () => {
    const timeArb = fc
      .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
      .map(
        ([h, m]) =>
          `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      );
    fc.assert(
      fc.property(timeArb, (t) => {
        expect(formatTime(timeStrToDate(t))).toBe(t);
      })
    );
  });

  it('formatTime returns HH:mm or null', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constant(null), fc.constant(undefined)), (d) => {
        expect(formatTime(d)).toBeNull();
      })
    );
  });

  it('validateEventModality clears opposing field for ONLINE', () => {
    fc.assert(
      fc.property(fc.webUrl(), (url) => {
        const res = validateEventModality({
          modality: 'ONLINE',
          meetingUrl: url,
        } as unknown as Parameters<typeof validateEventModality>[0]);
        const out = res as Record<string, unknown>;
        expect(out.location).toBeNull();
        expect(out.meetingUrl).toBe(url);
      })
    );
  });
});
