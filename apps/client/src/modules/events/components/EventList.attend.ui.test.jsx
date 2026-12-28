import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { registerMock, cancelMock } = vi.hoisted(() => ({
  registerMock: vi.fn(),
  cancelMock: vi.fn(),
}));

vi.mock('../api/eventsAPI', () => ({
  useRegisterForEventMutation: () => [registerMock, { isLoading: false }],
  useCancelRegistrationMutation: () => [cancelMock, { isLoading: false }],
}));

import { EventList } from './EventList';

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const baseEvent = (overrides = {}) => ({
  id: 7,
  eventDate: '2026-01-15T12:00:00',
  startTime: '09:00',
  endTime: '10:00',
  title: 'Evento con RSVP',
  speaker: 'Speaker A',
  description: 'Descripción',
  eventTypes: { code: 'C02', description: 'Conference' },
  modality: 'IN_PERSON',
  location: 'Sala 1',
  capacity: 10,
  attendeeCount: 2,
  userStatus: null,
  ...overrides,
});

const renderList = (events, overrides = {}) => {
  const onAttendStatusChange = vi.fn();
  render(
    <EventList
      events={events}
      pageIndex={0}
      pageSize={10}
      total={events.length}
      onPageChange={() => {}}
      onEdit={() => {}}
      onDelete={() => {}}
      onAttendStatusChange={onAttendStatusChange}
      {...overrides}
    />
  );
  return { onAttendStatusChange };
};

describe('EventList – AttendButton integration (UI)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registerMock.mockReturnValue({
      unwrap: () => Promise.resolve({ id: 1, status: 'CONFIRMED' }),
    });
    cancelMock.mockReturnValue({
      unwrap: () => Promise.resolve({ id: 1, status: 'CANCELLED' }),
    });
  });

  it('renders an AttendButton for each event (register when not registered)', () => {
    renderList([
      baseEvent({ id: 7, title: 'Evento A' }),
      baseEvent({ id: 8, title: 'Evento B' }),
    ]);

    expect(screen.getAllByRole('button', { name: /register/i })).toHaveLength(
      2
    );
  });

  it('registers from the list and notifies the parent to refresh', async () => {
    const user = userEvent.setup();
    const { onAttendStatusChange } = renderList([baseEvent({ id: 7 })]);

    await user.click(screen.getByRole('button', { name: /register/i }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(7));
    await waitFor(() => expect(onAttendStatusChange).toHaveBeenCalledTimes(1));
  });

  it('shows cancel registration for CONFIRMED events and cancels', async () => {
    const user = userEvent.setup();
    const { onAttendStatusChange } = renderList([
      baseEvent({ id: 9, userStatus: 'CONFIRMED' }),
    ]);

    await user.click(
      screen.getByRole('button', { name: /cancel registration/i })
    );

    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(9));
    await waitFor(() => expect(onAttendStatusChange).toHaveBeenCalled());
  });

  it('shows leave waitlist for WAITLIST events and cancels', async () => {
    const user = userEvent.setup();
    renderList([baseEvent({ id: 10, userStatus: 'WAITLIST' })]);

    await user.click(screen.getByRole('button', { name: /leave waitlist/i }));

    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(10));
  });
});
