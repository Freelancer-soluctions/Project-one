import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const triggerGetAllEvents = vi.fn(() => ({ abort: vi.fn() }));

// Breaks the config/axios <-> redux/store import cycle under Vitest.
vi.mock('@/config/axios', () => ({
  axiosPrivateBaseQuery: () => async () => ({ data: {} }),
}));

vi.mock('../api/eventsAPI', () => ({
  useCreateEventMutation: () => [vi.fn(), { isLoading: false }],
  useGetAllEventTypesQuery: () => ({
    data: {
      data: [
        { id: 2, code: 'C02', description: 'Conference' },
        { id: 3, code: 'C03', description: 'Workshop' },
      ],
    },
    isLoading: false,
    isFetching: false,
  }),
  useLazyGetAllEventsQuery: () => [
    triggerGetAllEvents,
    {
      data: { data: { data: [], total: 0 } },
      isLoading: false,
      isFetching: false,
    },
  ],
  useUpdateEventByIdMutation: () => [vi.fn(), { isLoading: false }],
  useDeleteEventByIdMutation: () => [vi.fn(), { isLoading: false }],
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

const lastRequest = () => triggerGetAllEvents.mock.calls.at(-1)?.[0];

describe('Events page – filters request (UI)', () => {
  beforeEach(() => {
    triggerGetAllEvents.mockClear();
  });

  it('requests events with pagination and no filters initially', async () => {
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    );

    await waitFor(() => expect(triggerGetAllEvents).toHaveBeenCalled());
    expect(lastRequest()).toMatchObject({ page: 1, search: '' });
    expect(lastRequest().modality).toBeUndefined();
    expect(lastRequest().type).toBeUndefined();
  });

  it('includes modality in the request when selected', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('combobox', { name: /modality/i }));
    await user.click(await screen.findByRole('option', { name: /^online$/i }));

    await waitFor(() =>
      expect(lastRequest()).toMatchObject({ modality: 'ONLINE' })
    );
  });

  it('includes type and speaker in the request', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/speaker/i), 'Ana');
    await user.click(screen.getByRole('combobox', { name: /type/i }));
    await user.click(
      await screen.findByRole('option', { name: /conference/i })
    );

    await waitFor(() =>
      expect(lastRequest()).toMatchObject({ speaker: 'Ana', type: 2 })
    );
  });

  it('clears filters and search on clear', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Events />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('combobox', { name: /modality/i }));
    await user.click(await screen.findByRole('option', { name: /^online$/i }));
    await waitFor(() =>
      expect(lastRequest()).toMatchObject({ modality: 'ONLINE' })
    );

    await user.click(screen.getByRole('button', { name: /clear/i }));

    await waitFor(() => expect(lastRequest().modality).toBeUndefined());
  });
});
