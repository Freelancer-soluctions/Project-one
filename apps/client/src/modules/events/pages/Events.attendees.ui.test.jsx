import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { triggerGetAllEvents, triggerListAttendees } = vi.hoisted(() => ({
  triggerGetAllEvents: vi.fn(() => ({ abort: vi.fn() })),
  triggerListAttendees: vi.fn(),
}));

// Breaks the config/axios <-> redux/store import cycle under Vitest.
vi.mock('@/config/axios', () => ({
  axiosPrivateBaseQuery: () => async () => ({ data: {} }),
}));

vi.mock('@/hooks/useIsAdminOrManager', () => ({
  useIsAdminOrManager: () => true,
}));

vi.mock('@/components/ui/select', async (importOriginal) => {
  const actual = await importOriginal();
  // eslint-disable-next-line react/prop-types
  const SelectItem = ({ value, ...props }) => (
    <actual.SelectItem value={value === '' ? 'all' : value} {...props} />
  );
  return { ...actual, SelectItem };
});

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
      data: {
        data: {
          data: [
            {
              id: 7,
              eventDate: '2099-01-15T12:00:00',
              startTime: '09:00',
              endTime: '10:00',
              title: 'Evento con asistentes',
              speaker: 'Speaker A',
              description: 'Descripción',
              eventTypes: { code: 'C02', description: 'Conference' },
              modality: 'IN_PERSON',
              location: 'Sala 1',
              capacity: 10,
              attendeeCount: 1,
              userStatus: null,
            },
          ],
          total: 1,
        },
      },
      isLoading: false,
      isFetching: false,
    },
  ],
  useUpdateEventByIdMutation: () => [vi.fn(), { isLoading: false }],
  useDeleteEventByIdMutation: () => [vi.fn(), { isLoading: false }],
  useRegisterForEventMutation: () => [vi.fn(), { isLoading: false }],
  useCancelRegistrationMutation: () => [vi.fn(), { isLoading: false }],
  useLazyListAttendeesQuery: () => [
    triggerListAttendees,
    {
      data: {
        data: {
          data: [
            {
              id: 1,
              status: 'CONFIRMED',
              createdAt: '2026-01-10T12:00:00.000Z',
              user: { name: 'Ana Ruiz', email: 'ana@example.com' },
            },
          ],
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      },
      isLoading: false,
    },
  ],
  useUpdateAttendeeStatusMutation: () => [vi.fn(), { isLoading: false }],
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

describe('Events page – attendee admin dialog (UI, 9.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens the attendee list dialog for admins/managers and shows attendees', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    );

    const title = screen.getByText('Evento con asistentes');
    const card = title.closest('div.grid');
    const attendeesButton = within(card).getByRole('button', {
      name: /attendees/i,
    });
    await user.click(attendeesButton);

    await waitFor(() =>
      expect(screen.getByText(/Ana Ruiz/i)).toBeInTheDocument()
    );
    expect(triggerListAttendees).toHaveBeenCalledWith({
      eventId: 7,
      page: 1,
      limit: 20,
    });
  });
});
