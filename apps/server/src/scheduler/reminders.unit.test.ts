import { describe, it, expect } from 'vitest';
import {
  selectDueReminders,
  selectExpiredReminderEventIds,
} from './reminders.js';

const HOUR = 60 * 60 * 1000;

const eventAt = (offsetMs: number, overrides: Record<string, unknown> = {}) => {
  // UTC wall-clock eventDate + startTime = now + offsetMs
  const start = new Date(Date.UTC(2026, 5, 15, 12, 0, 0) + offsetMs);
  return {
    id: 1,
    eventDate: new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
    ),
    startTime: new Date(
      Date.UTC(
        1970,
        0,
        1,
        start.getUTCHours(),
        start.getUTCMinutes(),
        start.getUTCSeconds()
      )
    ),
    remindersEnabled: true,
    reminder24hSentAt: null,
    reminder1hSentAt: null,
    ...overrides,
  };
};

const NOW = new Date(Date.UTC(2026, 5, 15, 12, 0, 0));

describe('Event reminders – due selection (Unit)', () => {
  it('returns 24h and 1h reminders when both windows are due', () => {
    const due = selectDueReminders([eventAt(30 * 60 * 1000)], NOW, 'UTC');
    expect(due).toEqual([
      { eventId: 1, type: '24h' },
      { eventId: 1, type: '1h' },
    ]);
  });

  it('returns only 24h between 1h and 24h before start', () => {
    const due = selectDueReminders([eventAt(5 * HOUR)], NOW, 'UTC');
    expect(due).toEqual([{ eventId: 1, type: '24h' }]);
  });

  it('returns nothing more than 24h before start or after start', () => {
    expect(
      selectDueReminders([eventAt(25 * HOUR), eventAt(-HOUR)], NOW, 'UTC')
    ).toEqual([]);
  });

  it('skips already-sent windows and disabled events', () => {
    const sent24 = eventAt(30 * 60 * 1000, {
      reminder24hSentAt: NOW,
      reminder1hSentAt: null,
    });
    expect(selectDueReminders([sent24], NOW, 'UTC')).toEqual([
      { eventId: 1, type: '1h' },
    ]);

    const disabled = eventAt(30 * 60 * 1000, { remindersEnabled: false });
    expect(selectDueReminders([disabled], NOW, 'UTC')).toEqual([]);
  });

  it('identifies past events with pending flags to stop polling', () => {
    const pastPending = eventAt(-HOUR);
    const pastDone = eventAt(-HOUR, {
      reminder24hSentAt: NOW,
      reminder1hSentAt: NOW,
    });
    expect(
      selectExpiredReminderEventIds(
        [pastPending, pastDone, eventAt(2 * HOUR)],
        NOW,
        'UTC'
      )
    ).toEqual([1]);
  });
});
