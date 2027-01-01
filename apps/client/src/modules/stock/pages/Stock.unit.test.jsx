import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Stock page
// before refactoring it (refactor-react-modules, task 26).

const mocks = vi.hoisted(() => ({
  triggerStock: vi.fn(),
  updateStockById: vi.fn(),
  createStock: vi.fn(),
  deleteStockById: vi.fn(),
}));

vi.mock('@/api/stockAPI', () => ({
  useLazyGetAllStockQuery: () => [
    mocks.triggerStock,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useUpdateStockByIdMutation: () => [
    mocks.updateStockById,
    { isLoading: false },
  ],
  useCreateStockMutation: () => [mocks.createStock, { isLoading: false }],
  useDeleteStockByIdMutation: () => [
    mocks.deleteStockById,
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

vi.mock('@/api/warehouseAPI', () => ({
  useGetAllWarehousesFiltersQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
}));

vi.mock('../components/StockDialog', () => ({
  StockDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Stock from './Stock';

describe('Stock page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de stock al montar con página 1 y limit 20', async () => {
    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mocks.triggerStock).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
