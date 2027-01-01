import { describe, expect, it } from 'vitest';

import {
  getEventTypeColor,
  getModalityColor,
  getModalityIcon,
  sortedEvents,
} from '@/utils/eventsHelpers';

const event = (overrides = {}) => ({
  id: 1,
  eventDate: '2099-01-15',
  startTime: '09:00',
  endTime: '10:00',
  ...overrides,
});

describe('events helpers (Unit)', () => {
  it('maps known event type codes to a color and unknown codes to gray', () => {
    expect(getEventTypeColor('C01')).toContain('bg-purple');
    expect(getEventTypeColor('C02')).toContain('bg-emerald');
    expect(getEventTypeColor('C03')).toContain('bg-blue');
    expect(getEventTypeColor('C99')).toBe('bg-gray-100 text-gray-800');
    expect(getEventTypeColor(undefined)).toBe('bg-gray-100 text-gray-800');
  });

  it('maps modality colors, including the unknown fallback', () => {
    expect(getModalityColor('ONLINE')).toContain('bg-blue');
    expect(getModalityColor('IN_PERSON')).toContain('bg-amber');
    expect(getModalityColor('HYBRID')).toContain('bg-violet');
    expect(getModalityColor('OTHER')).toBe('bg-gray-100 text-gray-800');
  });

  it('returns an icon for known modalities and null for unknown ones', () => {
    expect(getModalityIcon('ONLINE')).toBeTruthy();
    expect(getModalityIcon('IN_PERSON')).toBeTruthy();
    expect(getModalityIcon('HYBRID')).toBeTruthy();
    expect(getModalityIcon('OTHER')).toBeNull();
  });

  it('sorts events chronologically without filtering when requested', () => {
    const late = event({ id: 2, eventDate: '2099-02-01' });
    const early = event({ id: 1, eventDate: '2099-01-01' });

    const result = sortedEvents([late, early], false);

    expect(result.map((e) => e.id)).toEqual([1, 2]);
  });

  it('filters out past events when needFilterFutureEvents is true', () => {
    const past = event({ id: 1, eventDate: '2020-01-01' });
    const future = event({ id: 2, eventDate: '2099-01-01' });

    const result = sortedEvents([past, future], true);

    expect(result.map((e) => e.id)).toEqual([2]);
  });
});
