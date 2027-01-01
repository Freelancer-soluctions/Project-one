import { describe, it, expect } from 'vitest';

import { getEventColor } from './EventCalendar';

describe('EventCalendar – getEventColor (Unit)', () => {
  it('maps event type code C02 (Conference) to emerald', () => {
    expect(getEventColor('C02')).toBe('bg-emerald-500');
  });

  it('maps event type code C03 (Workshop) to blue', () => {
    expect(getEventColor('C03')).toBe('bg-blue-500');
  });

  it('maps event type code C01 (Session) to purple', () => {
    expect(getEventColor('C01')).toBe('bg-purple-500');
  });

  it('falls back to gray for unknown or missing codes', () => {
    expect(getEventColor('XYZ')).toBe('bg-gray-500');
    expect(getEventColor(undefined)).toBe('bg-gray-500');
  });
});
