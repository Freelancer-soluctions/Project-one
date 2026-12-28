import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { triggerGetAllEvents, registerMock, cancelMock, eventDataHolder } =
  vi.hoisted(() => ({
    triggerGetAllEvents: vi.fn(() => ({ abort: vi.fn() })),
    registerMock: vi.fn(),
    cancelMock: vi.fn(),
    eventDataHolder: { current: null },
  }));

// Breaks the config/axios <-> redux/store import cycle under Vitest.
vi.mock('@/config/axios', () => ({
  axiosPrivateBaseQuery: () => async () => ({ data: {} }),
}));

vi.mock('../api/eventsAPI', () => ({
  useCreateEventMutation: () => [vi.fn(), { isLoading: false }],
  useGetAllEventTypesQuery: () => ({
    data: { data: [{ id: 2, code: 'C02', description: 'Conference' }] },
    isLoading: false,
    isFetching: false,
  }),
  useLazyGetAllEventsQuery: () => [
    triggerGetAllEvents,
    {
      data: eventDataHolder.current,
      isLoading: false,
      isFetching: false,
    },
  ],
  useUpdateEventByIdMutation: () => [vi.fn(), { isLoading: false }],
  useDeleteEventByIdMutation: () => [vi.fn(), { isLoading: false }],
  useRegisterForEventMutation: () => [registerMock, { isLoading: false }],
  useCancelRegistrationMutation: () => [cancelMock, { isLoading: false }],
}));

vi.mock('@/hooks/useIsAdminOrManager', () => ({
  useIsAdminOrManager: () => false,
}));

import Events from './Events';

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

const renderEvents = () =>
  render(
    <MemoryRouter>
      <Events />
    </MemoryRouter>
  );

describe('Events page – AttendButton per event (UI)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    eventDataHolder.current = {
      data: {
        data: [
          {
            id: 7,
            eventDate: '2026-01-15T12:00:00',
            startTime: '09:00',
            endTime: '10:00',
            title: 'Evento RSVP',
            speaker: 'Speaker A',
            description: 'Descripción',
            eventTypes: { code: 'C02', description: 'Conference' },
            modality: 'IN_PERSON',
            location: 'Sala 1',
            capacity: 10,
            attendeeCount: 2,
            userStatus: null,
          },
        ],
        total: 1,
      },
    };
    registerMock.mockReturnValue({
      unwrap: () => Promise.resolve({ id: 1, status: 'CONFIRMED' }),
    });
    cancelMock.mockReturnValue({
      unwrap: () => Promise.resolve({ id: 1, status: 'CANCELLED' }),
    });
  });

  it('renders the event with its AttendButton and register refetches the list', async () => {
    const user = userEvent.setup();
    renderEvents();

    expect(screen.getByText('Evento RSVP')).toBeInTheDocument();
    triggerGetAllEvents.mockClear();

    await user.click(screen.getByRole('button', { name: /register/i }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(7));
    await waitFor(() => expect(triggerGetAllEvents).toHaveBeenCalledTimes(1));
  });
});
