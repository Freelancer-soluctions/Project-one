import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Vacation page
// before refactoring it (refactor-react-modules, task 1 / pilot task 3).

const mocks = vi.hoisted(() => ({
  triggerVacations: vi.fn(),
  updateVacationById: vi.fn(),
  createVacation: vi.fn(),
  deleteVacationById: vi.fn(),
}));

vi.mock('@/api/vacationApi', () => ({
  useLazyGetAllVacationsQuery: () => [
    mocks.triggerVacations,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateVacationByIdMutation: () => [
    mocks.updateVacationById,
    { isLoading: false },
  ],
  useCreateVacationMutation: () => [mocks.createVacation, { isLoading: false }],
  useDeleteVacationByIdMutation: () => [
    mocks.deleteVacationById,
    { isLoading: false },
  ],
  useGetApprovalAccessQuery: () => ({
    data: { canApproveVacation: true },
  }),
  useGetVacationBalanceQuery: () => ({ data: undefined, isFetching: false }),
}));

vi.mock('@/api/employeesApi', () => ({
  useGetAllEmployeesFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Vacation from './Vacation';

const renderPage = () =>
  render(
    <MemoryRouter>
      <Vacation />
    </MemoryRouter>
  );

describe('Vacation page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de vacaciones al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerVacations).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta con el título "Add vacation" al pulsar "Add"', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^add/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Add vacation')).toBeInTheDocument();
  });
});
