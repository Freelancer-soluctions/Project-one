import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Sales page
// before refactoring it (refactor-react-modules, task 23).

const mocks = vi.hoisted(() => ({
  triggerSales: vi.fn(),
  updateSaleById: vi.fn(),
  updateSaleStatus: vi.fn(),
  createSale: vi.fn(),
  deleteSaleById: vi.fn(),
  deleteSaleDetailById: vi.fn(),
}));

vi.mock('../api/salesAPI', () => ({
  useLazyGetAllSalesQuery: () => [
    mocks.triggerSales,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateSaleByIdMutation: () => [mocks.updateSaleById, { isLoading: false }],
  useUpdateSaleStatusMutation: () => [
    mocks.updateSaleStatus,
    { isLoading: false },
  ],
  useCreateSaleMutation: () => [mocks.createSale, { isLoading: false }],
  useDeleteSaleByIdMutation: () => [mocks.deleteSaleById, { isLoading: false }],
  useDeleteSaleDetailByIdMutation: () => [
    mocks.deleteSaleDetailById,
    { isLoading: false },
  ],
}));

vi.mock('@/api/productsAPI', () => ({
  useGetAllProductsFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock('@/api/clientsApi', () => ({
  useGetAllClientsFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock('../components/SalesDialog', () => ({
  SalesDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Sales from './Sales';

describe('Sales page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de ventas al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <Sales />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.triggerSales).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Sales />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
