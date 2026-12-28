import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

// AttendButton renders RTK Query hooks; stub them to avoid Redux/axios setup.
vi.mock('../api/eventsAPI', () => ({
  useRegisterForEventMutation: () => [vi.fn(), { isLoading: false }],
  useCancelRegistrationMutation: () => [vi.fn(), { isLoading: false }],
}));

import { EventList } from './EventList';

const baseEvent = (overrides = {}) => ({
  id: 1,
  eventDate: '2026-01-15T09:00:00',
  startTime: '09:00',
  endTime: '10:00',
  title: 'Evento',
  speaker: 'Speaker A',
  description: 'Descripción',
  eventTypes: { code: 'C02', description: 'Conference' },
  capacity: 10,
  attendeeCount: 1,
  ...overrides,
});

const renderList = (events) =>
  render(
    <EventList
      events={events}
      pageIndex={0}
      pageSize={10}
      total={events.length}
      onPageChange={() => {}}
      onEdit={() => {}}
      onDelete={() => {}}
    />
  );

describe('EventList – modality i18n (UI, 7.1)', () => {
  it('renders translated modality labels in English', () => {
    renderList([
      baseEvent({ id: 1, modality: 'IN_PERSON', location: 'Sala' }),
      baseEvent({ id: 2, modality: 'ONLINE', meetingUrl: 'https://x.test' }),
      baseEvent({ id: 3, modality: 'HYBRID', location: 'Sala' }),
    ]);

    expect(screen.getByText('In person')).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getByText('Hybrid')).toBeInTheDocument();
  });

  it('falls back to the raw modality code when there is no i18n key', () => {
    renderList([baseEvent({ id: 4, modality: 'UNKNOWN_FUTURE' })]);

    expect(screen.getByText('UNKNOWN_FUTURE')).toBeInTheDocument();
  });
});
