import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { triggerGetAllEvents, deleteEventByIdMock } = vi.hoisted(() => ({
  triggerGetAllEvents: vi.fn(() => ({ abort: vi.fn() })),
  deleteEventByIdMock: vi.fn(),
}));

// Breaks the config/axios <-> redux/store import cycle under Vitest.
vi.mock('@/config/axios', () => ({
  axiosPrivateBaseQuery: () => async () => ({ data: {} }),
}));

vi.mock('../api/eventsAPI', () => ({
  useCreateEventMutation: () => [vi.fn(), { isLoading: false }],
  useGetAllEventTypesQuery: () => ({
    data: {
      data: [{ id: 2, code: 'C02', description: 'Conference' }],
    },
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
              title: 'Evento con acciones',
              speaker: 'Speaker A',
              description: 'Descripción',
              eventTypes: { code: 'C02', description: 'Conference' },
              eventTypeId: 2,
              modality: 'IN_PERSON',
              location: 'Sala 1',
              capacity: 10,
              attendeeCount: 2,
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
  useDeleteEventByIdMutation: () => [deleteEventByIdMock, { isLoading: false }],
  useRegisterForEventMutation: () => [vi.fn(), { isLoading: false }],
  useCancelRegistrationMutation: () => [vi.fn(), { isLoading: false }],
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

const getCardButtons = () => {
  const title = screen.getByText('Evento con acciones');
  const card = title.closest('div.grid');
  return within(card).getAllByRole('button');
};

describe('Events page – delete and edit actions (UI)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deleteEventByIdMock.mockReturnValue({
      unwrap: () => Promise.resolve({}),
    });
  });

  it('deletes an event after confirming the alert dialog', async () => {
    const user = userEvent.setup();
    renderEvents();

    expect(screen.getByText('Evento con acciones')).toBeInTheDocument();
    const [, deleteButton] = getCardButtons();
    await user.click(deleteButton);

    const confirmButton = await screen.findByRole('button', {
      name: /^delete$/i,
    });
    await user.click(confirmButton);

    await waitFor(() => expect(deleteEventByIdMock).toHaveBeenCalledWith(7));
    await waitFor(() =>
      expect(screen.getByText(/Deleted successfully/i)).toBeInTheDocument()
    );
  });

  it('opens the dialog in edit mode when clicking the edit button', async () => {
    const user = userEvent.setup();
    renderEvents();

    const [editButton] = getCardButtons();
    await user.click(editButton);

    await waitFor(() =>
      expect(document.querySelector('#events-form')).not.toBeNull()
    );
    expect(document.querySelector('#title').value).toBe('Evento con acciones');
  });
});
