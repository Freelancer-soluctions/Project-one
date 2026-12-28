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
  title: 'Evento base',
  speaker: 'Speaker A',
  description: 'Descripción',
  eventTypes: { code: 'C02', description: 'Conference' },
  modality: 'IN_PERSON',
  location: 'Sala 1',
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

describe('EventList – grouping and capacity (UI)', () => {
  it('groups two events on the same calendar day under a single heading', () => {
    renderList([
      baseEvent({
        id: 1,
        title: 'Evento mañana',
        eventDate: '2026-01-15T09:00:00',
      }),
      baseEvent({
        id: 2,
        title: 'Evento tarde',
        eventDate: '2026-01-15T18:30:00',
      }),
    ]);

    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByText('Evento mañana')).toBeInTheDocument();
    expect(screen.getByText('Evento tarde')).toBeInTheDocument();
  });

  it('shows available capacity (capacity - attendeeCount)', () => {
    renderList([baseEvent({ capacity: 10, attendeeCount: 4 })]);

    expect(screen.getByText(/6 slots available/i)).toBeInTheDocument();
  });

  it('shows unlimited when capacity is 0', () => {
    renderList([baseEvent({ capacity: 0, attendeeCount: 12 })]);

    expect(screen.getByText(/unlimited slots/i)).toBeInTheDocument();
  });

  it('shows the user attendance status when provided', () => {
    renderList([
      baseEvent({ capacity: 10, attendeeCount: 4, userStatus: 'CONFIRMED' }),
    ]);

    expect(screen.getByText('Confirmed')).toBeInTheDocument();
  });

  it('shows waitlist attendance status when provided', () => {
    renderList([
      baseEvent({ capacity: 10, attendeeCount: 10, userStatus: 'WAITLIST' }),
    ]);

    expect(screen.getByText('Waitlist')).toBeInTheDocument();
  });
});
